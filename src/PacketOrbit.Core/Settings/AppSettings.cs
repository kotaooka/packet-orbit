namespace PacketOrbit.Core.Settings;

public sealed record WindowPlacement(double Left, double Top, double Width, double Height, bool Maximized)
{
    public const double MinWidth = 960;
    public const double MinHeight = 600;
}

public sealed class AppSettings
{
    public const int CurrentSchema = 2;
    public static readonly string[] Themes = ["system", "light", "dark"];
    public static readonly int[] HistoryChoices = [0, 1, 7, 30];
    public static readonly string[] Views = ["globe", "map", "flow"];
    public static readonly string[] AppSorts = ["rate", "name", "count"];
    public static readonly string[] Earths = ["real", "art"];
    public static readonly string[] CloudModes = ["bundled", "live", "off"];
    public static readonly string[] Languages = ["auto", "en", "ja"];

    public int SchemaVersion { get; set; } = CurrentSchema;
    public string? OriginId { get; set; }
    public string Theme { get; set; } = "system";
    public WindowPlacement? Window { get; set; }
    public DateOnly? GeoUpdated { get; set; }
    public bool GeoDeclined { get; set; }
    public int HistoryDays { get; set; } = 7;
    public string View { get; set; } = "globe";
    public string AppSort { get; set; } = "rate";
    public string Earth { get; set; } = "real";
    public string Clouds { get; set; } = "bundled";
    public string Language { get; set; } = "auto";
    public bool CheckUpdates { get; set; } = true;
    public string? SkippedVersion { get; set; }
}
