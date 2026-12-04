using System.Net;

namespace PacketOrbit.Core.Geo;

public sealed record GeoInfo(string? CountryCode, string Country, string? Region, string? City, double? Lat, double? Lon)
{
    public static GeoInfo Unknown { get; } = new(null, "場所不明", null, null, null, null);

    public bool HasLocation => Lat is not null && Lon is not null;
}

public interface IGeoLookup
{
    bool IsReady { get; }
    GeoInfo Lookup(IPAddress ip);
}
