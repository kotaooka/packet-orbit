namespace PacketOrbit.Core.Settings;

public sealed record WindowPlacement(double Left, double Top, double Width, double Height, bool Maximized)
{
    public const double MinWidth = 960;
    public const double MinHeight = 600;
}

public sealed class AppSettings
{
    public const int CurrentSchema = 1;
    public static readonly string[] Themes = ["system", "light", "dark"];

    public int SchemaVersion { get; set; } = CurrentSchema;
    public string? OriginId { get; set; }
    public string Theme { get; set; } = "system";
    public WindowPlacement? Window { get; set; }
    public DateOnly? GeoUpdated { get; set; }
    public bool GeoDeclined { get; set; }
}
