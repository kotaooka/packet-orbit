using PacketOrbit.Core.Bridge;
using PacketOrbit.Core.Geo;
using PacketOrbit.Core.Settings;

namespace PacketOrbit.Core.App;

public sealed class GeoService(GeoDbUpdater updater, AppSettings settings, Action<AppSettings> save, TimeProvider time, Func<bool> isReady, Action reload, Action? release = null, TimeSpan? timeout = null,
    GeoDbUpdater? asn = null, Action? asnReload = null, Action? asnRelease = null, Func<bool>? asnReady = null)
{
    private readonly object _lock = new();
    private bool _downloading;
    private double _progress;
    private string? _error;

    public event Action? Changed;

    public GeoStatusDto Status
    {
        get
        {
            lock (_lock)
            {
                var updated = settings.GeoUpdated?.ToString("yyyy-MM-dd");
                if (_downloading) return new("downloading", updated, _progress, null);
                if (_error is not null) return new("error", updated, null, _error);
                if (isReady()) return new("ready", updated, null, null);
                return new(settings.GeoDeclined ? "declined" : "missing", null, null, null);
            }
        }
    }

    public bool ShouldAutoUpdate => isReady() && GeoDbUpdater.NeedsUpdate(settings.GeoUpdated, Today);

    public bool ShouldFetchAsn => asn is not null && isReady() && !(asnReady?.Invoke() ?? true);

    public async Task FetchAsnAsync(CancellationToken ct)
    {
        if (asn is null) return;
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(ct);
        limit.CancelAfter(timeout ?? TimeSpan.FromMinutes(15));
        await DownloadAsnAsync(asn, limit.Token).ConfigureAwait(false);
    }

    private DateOnly Today => DateOnly.FromDateTime(time.GetLocalNow().DateTime);

    public async Task DownloadAsync(CancellationToken ct)
    {
        lock (_lock)
        {
            if (_downloading) return;
            _downloading = true;
            _progress = 0;
            _error = null;
        }
        Changed?.Invoke();
        var lastReport = 0.0;
        var progress = new SyncProgress(p =>
        {
            lock (_lock) _progress = p;
            if (p - lastReport >= 0.02 || p >= 1) { lastReport = p; Changed?.Invoke(); }
        });
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(ct);
        limit.CancelAfter(timeout ?? TimeSpan.FromMinutes(15));
        var released = false;
        try
        {
            var path = await updater.DownloadAsync(progress, limit.Token, () => { released = true; release?.Invoke(); }).ConfigureAwait(false);
            reload();
            settings.GeoUpdated = Today;
            settings.GeoDeclined = false;
            save(settings);
            try { GeoDbUpdater.CleanupOld(Path.GetDirectoryName(path)!, path); } catch (IOException) { } catch (UnauthorizedAccessException) { }
            if (asn is not null) await DownloadAsnAsync(asn, limit.Token).ConfigureAwait(false);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
        }
        catch (Exception ex)
        {
            lock (_lock) _error = Describe(ex);
            if (released) reload();
        }
        finally
        {
            lock (_lock) _downloading = false;
            Changed?.Invoke();
        }
    }

    private async Task DownloadAsnAsync(GeoDbUpdater updater, CancellationToken ct)
    {
        var released = false;
        try
        {
            var path = await updater.DownloadAsync(null, ct, () => { released = true; asnRelease?.Invoke(); }).ConfigureAwait(false);
            asnReload?.Invoke();
            try { GeoDbUpdater.CleanupOld(Path.GetDirectoryName(path)!, path, GeoDbKind.Asn); } catch (IOException) { } catch (UnauthorizedAccessException) { }
        }
        catch (Exception)
        {
            if (released) asnReload?.Invoke();
        }
    }

    public static string Describe(Exception ex) => ex switch
    {
        HttpRequestException h when h.StatusCode is { } code => $"配布元がエラーを返しました（{(int)code}）。時間をおいて試してください。",
        HttpRequestException => "インターネットにつながらないか、配布元が応答しません。",
        OperationCanceledException => "時間内に取り込めませんでした。時間をおいて試してください。",
        InvalidDataException d => d.Message,
        IOException or UnauthorizedAccessException => "位置データのファイルを保存できませんでした。空き容量を確かめてください。",
        _ => "原因の分からないエラーで取り込めませんでした。",
    };

    private sealed class SyncProgress(Action<double> report) : IProgress<double>
    {
        public void Report(double value) => report(value);
    }
}
