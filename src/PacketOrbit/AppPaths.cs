using System.IO;

namespace PacketOrbit;

public static class AppPaths
{
    public static string Root { get; } = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "packet-orbit");
    public static string Settings => Path.Combine(Root, App.Demo ? "settings-demo.json" : "settings.json");
    public static string Geo => Path.Combine(Root, "geo");
    public static string Clouds => Path.Combine(Root, "clouds");
    public static string History => Path.Combine(Root, "history", "history.db");
    public static string WebView => Path.Combine(Root, "webview2");
    public static string Web => Path.Combine(AppContext.BaseDirectory, "wwwroot");
}
