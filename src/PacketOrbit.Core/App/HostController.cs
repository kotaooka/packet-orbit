using System.Text.Json;
using PacketOrbit.Core.Bridge;
using PacketOrbit.Core.Settings;

namespace PacketOrbit.Core.App;

public sealed class HostController(
    AppSettings settings, string version, Func<GeoStatusDto> geo, Action startDownload,
    Action<string> openUrl, Action<string> send, Action<AppSettings> save)
{
    private static readonly IReadOnlyList<CityDto> CityList = Cities.All.Select(c => new CityDto(c.Id, c.Name, c.Country, c.Region, c.Lat, c.Lon)).ToList();

    public City? Origin => Cities.Find(settings.OriginId);

    public event Action? Ready;

    public event Action<string>? ThemeChanged;

    public void Handle(string json)
    {
        JsonElement msg;
        try
        {
            using var doc = JsonDocument.Parse(json);
            msg = doc.RootElement.Clone();
        }
        catch (JsonException) { return; }
        if (msg.ValueKind != JsonValueKind.Object) return;
        var type = Str(msg, "type");
        switch (type)
        {
            case "ready":
                SendState();
                Ready?.Invoke();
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
                if (Str(msg, "url") is { } url && IsAllowedUrl(url)) openUrl(url);
                break;
        }
    }

    public void SendState() =>
        send(Messages.ToJson(new StateMessage(version, settings.Theme, settings.OriginId, Origin is null, geo(), CityList)));

    public static bool IsAllowedUrl(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var u) || u.Scheme != Uri.UriSchemeHttps || !u.IsDefaultPort) return false;
        var host = u.IdnHost.ToLowerInvariant();
        if (host is "db-ip.com" or "www.db-ip.com") return true;
        if (host != "github.com") return false;
        var path = u.AbsolutePath.TrimEnd('/');
        return path.Equals("/kotaooka/packet-orbit", StringComparison.OrdinalIgnoreCase)
            || path.StartsWith("/kotaooka/packet-orbit/", StringComparison.OrdinalIgnoreCase);
    }

    private static string? Str(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
}
