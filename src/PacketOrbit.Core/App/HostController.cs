using System.Globalization;
using System.Text;
using System.Text.Json;
using PacketOrbit.Core.Bridge;
using PacketOrbit.Core.Export;
using PacketOrbit.Core.History;
using PacketOrbit.Core.Settings;
using PacketOrbit.Core.Text;
using PacketOrbit.Core.Update;
using PacketOrbit.Core.Win;

namespace PacketOrbit.Core.App;

public sealed class HostController(
    AppSettings settings, string version, Func<GeoStatusDto> geo, Action startDownload,
    Action<string> openUrl, Action<string> send, Action<AppSettings> save, HostServices? services = null)
{
    private static readonly IReadOnlyList<CityDto> CityList = Cities.All.Select(c => new CityDto(c.Id, c.Name, c.Country, c.Region, c.Lat, c.Lon, c.NameEn, c.CountryEn, c.RegionEn)).ToList();
    private readonly HostServices _s = services ?? new HostServices();
    private readonly Lock _lock = new();
    private readonly SemaphoreSlim _work = new(1, 1);
    private HistoryStore? _imported;
    private string? _importedName;
    private bool _autoChecked;
    private bool _checking;
    private UpdateResult? _update;

    public string Language => Lang.Resolve(settings.Language, _s.UiCulture);

    public Task UpdateCheck { get; private set; } = Task.CompletedTask;

    public event Action<string>? LanguageChanged;

    public City? Origin => Cities.Find(settings.OriginId);

    public event Action? Ready;

    public event Action<string>? ThemeChanged;

    public event Action? HistoryChanged;
    public event Action? CloudsChanged;

    public void Handle(string json) => _ = HandleAsync(json);

    public async Task HandleAsync(string json)
    {
        JsonElement msg;
        try
        {
            using var doc = JsonDocument.Parse(json);
            msg = doc.RootElement.Clone();
        }
        catch (JsonException) { return; }
        if (msg.ValueKind != JsonValueKind.Object) return;
        try
        {
            await Dispatch(msg).ConfigureAwait(false);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidOperationException or ObjectDisposedException or OutOfMemoryException or Microsoft.Data.Sqlite.SqliteException)
        {
            Notice(Texts.Format(Language, "notice.failed", ex.Message));
        }
    }

    private async Task Dispatch(JsonElement msg)
    {
        switch (Str(msg, "type"))
        {
            case "ready":
                if (!_autoChecked && settings.CheckUpdates && _s.CheckUpdate is not null)
                {
                    _autoChecked = true;
                    UpdateCheck = RunUpdateCheck(manual: false);
                }
                SendState();
                Ready?.Invoke();
                break;
            case "setLanguage":
                if (Str(msg, "language") is { } language && AppSettings.Languages.Contains(language) && language != settings.Language)
                {
                    settings.Language = language;
                    save(settings);
                    LanguageChanged?.Invoke(Language);
                    SendState();
                }
                break;
            case "setCheckUpdates":
                if (msg.TryGetProperty("on", out var on) && on.ValueKind is JsonValueKind.True or JsonValueKind.False && on.GetBoolean() != settings.CheckUpdates)
                {
                    settings.CheckUpdates = on.GetBoolean();
                    save(settings);
                    SendState();
                }
                break;
            case "skipUpdate":
                if (Str(msg, "version") is { } skip && System.Version.TryParse(skip, out _))
                {
                    settings.SkippedVersion = skip;
                    save(settings);
                    SendState();
                }
                break;
            case "checkUpdate":
                if (_s.CheckUpdate is null) { SendState(); break; }
                if (_checking) break;
                UpdateCheck = RunUpdateCheck(manual: true);
                break;
            case "setOrigin":
                if (Cities.Find(Str(msg, "id")) is { } city)
                {
                    settings.OriginId = city.Id;
                    save(settings);
                    SendState();
                }
                break;
            case "setTheme":
                if (Str(msg, "theme") is { } theme && AppSettings.Themes.Contains(theme))
                {
                    settings.Theme = theme;
                    save(settings);
                    ThemeChanged?.Invoke(theme);
                    SendState();
                }
                break;
            case "setView":
                if (Str(msg, "view") is { } view && AppSettings.Views.Contains(view) && view != settings.View)
                {
                    settings.View = view;
                    save(settings);
                    SendState();
                }
                break;
            case "setAppSort":
                if (Str(msg, "sort") is { } sort && AppSettings.AppSorts.Contains(sort) && sort != settings.AppSort)
                {
                    settings.AppSort = sort;
                    save(settings);
                    SendState();
                }
                break;
            case "setEarth":
                if (Str(msg, "earth") is { } earth && AppSettings.Earths.Contains(earth) && earth != settings.Earth)
                {
                    settings.Earth = earth;
                    save(settings);
                    SendState();
                }
                break;
            case "setClouds":
                if (Str(msg, "clouds") is { } clouds && AppSettings.CloudModes.Contains(clouds) && clouds != settings.Clouds)
                {
                    settings.Clouds = clouds;
                    save(settings);
                    CloudsChanged?.Invoke();
                    SendState();
                }
                break;
            case "setHistory":
                if (Int(msg, "days") is { } days && AppSettings.HistoryChoices.Contains(days))
                {
                    settings.HistoryDays = days;
                    save(settings);
                    HistoryChanged?.Invoke();
                    SendState();
                }
                break;
            case "geo":
                var action = Str(msg, "action");
                if (action == "download") startDownload();
                else if (action == "decline")
                {
                    settings.GeoDeclined = true;
                    save(settings);
                    SendState();
                }
                break;
            case "openUrl":
                if (AllowedUrl(Str(msg, "url")) is { } url) openUrl(url);
                break;
            case "procInfo":
                var pid = Str(msg, "id");
                await Task.Run(() => ProcInfo(pid)).ConfigureAwait(false);
                break;
            case "reveal":
                if (FlowById(Str(msg, "id")) is { } rf && _s.Describe?.Invoke(rf.Pid) is { Path: { } path }) _s.Reveal?.Invoke(path);
                break;
            case "exportNow":
                await ExportNow(Str(msg, "format")).ConfigureAwait(false);
                break;
            case "history":
                await _work.WaitAsync().ConfigureAwait(false);
                try { await Task.Run(() => History(msg)).ConfigureAwait(false); }
                finally { _work.Release(); }
                break;
        }
    }

    public void SendState() =>
        send(Messages.ToJson(new StateMessage(version, settings.Theme, settings.OriginId, Origin is null, geo(), CityList, settings.View, HistoryState(), settings.AppSort, settings.Earth, settings.Clouds, _s.CloudNote(),
            settings.Language, Language, settings.CheckUpdates, settings.SkippedVersion, UpdateState())));

    private UpdateDto? UpdateState()
    {
        lock (_lock)
        {
            if (_checking) return new UpdateDto("checking", null, null, null);
            if (_update is not { } u) return null;
            var reason = u.Error switch
            {
                null => null,
                "http" => Texts.Format(Language, "update.http", u.Code),
                "offline" or "timeout" or "invalid" => Texts.Get(Language, "update." + u.Error),
                _ => u.Error,
            };
            return new UpdateDto(u.Status, u.Version, u.Url, reason);
        }
    }

    private async Task RunUpdateCheck(bool manual)
    {
        if (manual)
        {
            lock (_lock) _checking = true;
            SendState();
        }
        UpdateResult r;
        try { r = await _s.CheckUpdate!(CancellationToken.None).ConfigureAwait(false); }
        catch (Exception) { r = new UpdateResult("error", Error: "offline"); }
        lock (_lock)
        {
            _checking = false;
            if (manual || r.Status == "available") _update = r;
        }
        SendState();
    }

    private HistoryStateDto HistoryState()
    {
        var store = Source();
        var extent = store?.Extent();
        lock (_lock)
        {
            return new HistoryStateDto(settings.HistoryDays, _imported is null ? "local" : "file", _importedName,
                _s.History?.SizeBytes() ?? 0, extent?.First.ToUnixTimeMilliseconds(), extent?.Last.ToUnixTimeMilliseconds());
        }
    }

    private HistoryStore? Source()
    {
        lock (_lock) return _imported ?? _s.History;
    }

    private FlowDto? FlowById(string? id) => id is null ? null : _s.CurrentFlows().FirstOrDefault(f => f.Id == id);

    private void ProcInfo(string? id)
    {
        if (FlowById(id) is not { } f || _s.Describe is null) return;
        var d = _s.Describe(f.Pid);
        send(Messages.ToJson(new
        {
            type = "procInfo", id = f.Id, pid = f.Pid, path = d.Path, signer = d.Signature?.Signer,
            signature = d.Signature?.Status switch { SignatureStatus.Signed => "signed", SignatureStatus.Unsigned => "unsigned", SignatureStatus.Untrusted => "untrusted", _ => null },
        }));
    }

    private string Stamp(string format) => TimeZoneInfo.ConvertTime(_s.Now(), _s.Zone).ToString(format, CultureInfo.InvariantCulture);

    private async Task ExportNow(string? format)
    {
        if (_s.SaveFile is null) return;
        byte[]? bytes;
        if (format == "csv") bytes = CsvExport.ToFileBytes(CsvExport.Snapshot(_s.CurrentFlows(), _s.Now(), _s.Zone, Language));
        else if (format == "png") bytes = _s.CapturePng is null ? null : await _s.CapturePng().ConfigureAwait(false);
        else return;
        if (bytes is null) { Notice(Texts.Get(Language, "notice.pngFailed")); return; }
        Saved(_s.SaveFile($"packet-orbit-{Stamp("yyyyMMdd-HHmmss")}.{format}", format, bytes));
    }

    private void Saved(string? path) =>
        send(Messages.ToJson(new { type = "saved", ok = path is not null, cancelled = path is null, path }));

    private void Notice(string message) => send(Messages.ToJson(new { type = "notice", message }));

    private void History(JsonElement msg)
    {
        var store = Source();
        switch (Str(msg, "action"))
        {
            case "timeline":
                if (store is null || Ms(msg, "from") is not { } from || Ms(msg, "to") is not { } to || Int(msg, "bins") is not { } bins || to <= from) return;
                var extent = store.Extent();
                var tl = store.Timeline(from, to, Math.Clamp(bins, 1, 2000));
                send(Messages.ToJson(new
                {
                    type = "timeline", source = HistoryState().Source, first = extent?.First.ToUnixTimeMilliseconds(), last = extent?.Last.ToUnixTimeMilliseconds(),
                    from = from.ToUnixTimeMilliseconds(), to = to.ToUnixTimeMilliseconds(),
                    bins = tl.Select(b => new { t = b.Start.ToUnixTimeMilliseconds(), down = b.Down, up = b.Up }),
                }));
                break;
            case "at":
                if (store is null || Ms(msg, "t") is not { } t) return;
                var flows = HistoryFile.ToFlows(store.At(t));
                send(Messages.ToJson(new
                {
                    type = "historyAt", at = HistoryStore.Bucket(t) * 1000, t = t.ToUnixTimeMilliseconds(),
                    totals = new TotalsDto(flows.Sum(f => f.Down), flows.Sum(f => f.Up), flows.Count),
                    flows = flows.Take(SnapshotBuilder.MaxFlows),
                }));
                break;
            case "totals":
                if (store is null || Ms(msg, "from") is not { } tf || Ms(msg, "to") is not { } tt || tt <= tf) return;
                var sums = store.Totals(tf, tt);
                var byId = sums.ToDictionary(r => r.Id);
                send(Messages.ToJson(new
                {
                    type = "totals", key = Str(msg, "key"), from = tf.ToUnixTimeMilliseconds(), to = tt.ToUnixTimeMilliseconds(),
                    flows = HistoryFile.ToFlows(sums).Select(f => f with { Down = 0, Up = 0, TotalDown = byId[f.Id].Down, TotalUp = byId[f.Id].Up }),
                }));
                break;
            case "series":
                if (store is null || Str(msg, "id") is not { } id || Ms(msg, "from") is not { } sf || Ms(msg, "to") is not { } st) return;
                send(Messages.ToJson(new
                {
                    type = "series", id,
                    points = store.Series(id, sf, st).Select(r => new { t = r.At.ToUnixTimeMilliseconds(), down = r.Down / (double)HistoryStore.BucketSeconds, up = r.Up / (double)HistoryStore.BucketSeconds }),
                }));
                break;
            case "export":
                if (store is null || _s.SaveFile is null || Ms(msg, "from") is not { } ef || Ms(msg, "to") is not { } et) return;
                var format = Str(msg, "format");
                if (format is not ("json" or "csv")) return;
                if (store.Count(ef, et) > _s.MaxExportRows) { Notice(Texts.Get(Language, "notice.tooMany")); return; }
                var rows = store.Range(ef, et);
                var bytes = format == "json"
                    ? Encoding.UTF8.GetBytes(HistoryFile.ToJson(rows, _s.Now()))
                    : CsvExport.ToFileBytes(HistoryFile.ToCsv(rows, _s.Zone, Language));
                Saved(_s.SaveFile($"packet-orbit-history-{Stamp("yyyyMMdd-HHmm")}.{format}", format, bytes));
                break;
            case "import":
                Import();
                break;
            case "close":
                CloseImported();
                SendState();
                break;
            case "clear":
                _s.History?.Clear();
                SendState();
                break;
        }
    }

    private void Import()
    {
        if (_s.PickHistoryFile?.Invoke() is not { } path) return;
        try
        {
            var info = new FileInfo(path);
            if (info.Length > _s.MaxImportBytes) throw new TextException("import.tooLarge");
            IReadOnlyList<HistoryRow> rows;
            using (var fs = info.OpenRead()) rows = HistoryFile.Read(fs);
            var store = HistoryStore.InMemory(rows);
            HistoryStore? old;
            lock (_lock)
            {
                old = _imported;
                _imported = store;
                _importedName = info.Name;
            }
            old?.Dispose();
            SendState();
        }
        catch (TextException ex) { Notice(ex.Localize(Language)); }
        catch (IOException ex) { Notice(Texts.Format(Language, "import.readFailed", ex.Message)); }
        catch (UnauthorizedAccessException) { Notice(Texts.Get(Language, "import.noPermission")); }
    }

    private void CloseImported()
    {
        HistoryStore? old;
        lock (_lock)
        {
            old = _imported;
            _imported = null;
            _importedName = null;
        }
        old?.Dispose();
    }

    public static bool IsAllowedUrl(string? url) => AllowedUrl(url) is not null;

    public static string? AllowedUrl(string? url)
    {
        if (url is null || url.Any(c => c == '"' || char.IsWhiteSpace(c) || char.IsControl(c))) return null;
        if (!Uri.TryCreate(url, UriKind.Absolute, out var u) || u.Scheme != Uri.UriSchemeHttps || !u.IsDefaultPort) return null;
        var host = u.IdnHost.ToLowerInvariant();
        if (host is "db-ip.com" or "www.db-ip.com") return u.AbsoluteUri;
        if (host != "github.com") return null;
        var path = u.AbsolutePath.TrimEnd('/');
        return path.Equals("/kotaooka/packet-orbit", StringComparison.OrdinalIgnoreCase)
            || path.StartsWith("/kotaooka/packet-orbit/", StringComparison.OrdinalIgnoreCase) ? u.AbsoluteUri : null;
    }

    private static string? Str(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    private static int? Int(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var i) ? i : null;

    private static DateTimeOffset? Ms(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt64(out var l) && l is > 0 and < 32503680000000
            ? DateTimeOffset.FromUnixTimeMilliseconds(l) : null;
}
