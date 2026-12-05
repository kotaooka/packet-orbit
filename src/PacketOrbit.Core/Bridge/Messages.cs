using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace PacketOrbit.Core.Bridge;

public sealed record FlowDto(
    string Id, string App, string AppName, string Exe, string Ip, string? Host,
    IReadOnlyList<int> Ports, IReadOnlyList<string> Protos, string Kind,
    string Country, string? City, string? Region, double? Lat, double? Lon,
    double Down, double Up, double Idle,
    string? Cc = null, long? Asn = null, string? AsOrg = null,
    long TotalDown = 0, long TotalUp = 0, DateTimeOffset FirstSeen = default, int Pid = 0);

public sealed record OriginDto(string Id, string Name, double Lat, double Lon);

public sealed record TotalsDto(double Down, double Up, int Count);

public sealed record SnapshotMessage(DateTimeOffset At, OriginDto? Origin, TotalsDto Totals, IReadOnlyList<FlowDto> Flows)
{
    public string Type => "snapshot";
}

public sealed record CityDto(string Id, string Name, string Country, string? Region, double Lat, double Lon, string? NameEn = null, string? CountryEn = null, string? RegionEn = null);

public sealed record GeoStatusDto(string Status, string? Updated, double? Progress, string? Message);

public sealed record UpdateDto(string Status, string? Version, string? Url, string? Reason);

public sealed record HistoryStateDto(int Days, string Source, string? FileName, long SizeBytes, long? First, long? Last);

public sealed record StateMessage(string Version, string Theme, string? OriginId, bool NeedsOrigin, GeoStatusDto Geo, IReadOnlyList<CityDto> Cities,
    string View = "globe", HistoryStateDto? History = null, string AppSort = "rate", string Earth = "real", string Clouds = "bundled", string? CloudNote = null,
    string Language = "auto", string Lang = "ja", bool CheckUpdates = true, string? SkippedVersion = null, UpdateDto? Update = null)
{
    public string Type => "state";
}

public sealed record CloudsMessage(string? Src, string? Date)
{
    public string Type => "clouds";
}

public sealed record FatalMessage(string Message)
{
    public string Type => "fatal";
}

public static class Messages
{
    private static readonly JsonSerializerOptions Options = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        DefaultIgnoreCondition = JsonIgnoreCondition.Never,
    };

    public static string ToJson<T>(T message) => JsonSerializer.Serialize(message, Options);

    public static JsonElement Parse(string json) => JsonDocument.Parse(json).RootElement;
}
