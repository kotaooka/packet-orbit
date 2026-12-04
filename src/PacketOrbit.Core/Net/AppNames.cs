namespace PacketOrbit.Core.Net;

public sealed record AppInfo(string Id, string Name);

public static class AppNames
{
    private static readonly Dictionary<string, AppInfo> Known = new(StringComparer.OrdinalIgnoreCase)
    {
        ["chrome"] = new("chrome", "Chrome"),
        ["msedge"] = new("msedge", "Edge"),
        ["msedgewebview2"] = new("msedgewebview2", "Edge WebView2"),
        ["firefox"] = new("firefox", "Firefox"),
        ["brave"] = new("brave", "Brave"),
        ["opera"] = new("opera", "Opera"),
        ["vivaldi"] = new("vivaldi", "Vivaldi"),
        ["discord"] = new("discord", "Discord"),
        ["steam"] = new("steam", "Steam"),
        ["steamwebhelper"] = new("steam", "Steam"),
        ["steamservice"] = new("steam", "Steam"),
        ["spotify"] = new("spotify", "Spotify"),
        ["onedrive"] = new("onedrive", "OneDrive"),
        ["ms-teams"] = new("teams", "Teams"),
        ["teams"] = new("teams", "Teams"),
        ["slack"] = new("slack", "Slack"),
        ["zoom"] = new("zoom", "Zoom"),
        ["code"] = new("code", "VS Code"),
        ["outlook"] = new("outlook", "Outlook"),
        ["olk"] = new("outlook", "Outlook"),
        ["dropbox"] = new("dropbox", "Dropbox"),
        ["line"] = new("line", "LINE"),
        ["claude"] = new("claude", "Claude"),
        ["explorer"] = new("explorer", "エクスプローラー"),
        ["svchost"] = new("svchost", "Windows のサービス"),
        ["system"] = new("system", "Windows（System）"),
        ["msmpeng"] = new("defender", "Microsoft Defender"),
        ["mpdefendercoreservice"] = new("defender", "Microsoft Defender"),
        ["searchhost"] = new("search", "Windows の検索"),
        ["epicgameslauncher"] = new("epic", "Epic Games"),
        ["battle.net"] = new("battlenet", "Battle.net"),
        ["packet-orbit"] = new("packet-orbit", "packet-orbit"),
        ["packetorbit"] = new("packet-orbit", "packet-orbit"),
    };

    public static AppInfo Resolve(string exe)
    {
        var name = exe.Trim();
        if (name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) name = name[..^4];
        if (name.Length == 0) return new AppInfo("unknown", "不明なアプリ");
        return Known.TryGetValue(name, out var app) ? app : new AppInfo(name.ToLowerInvariant(), name);
    }
}
