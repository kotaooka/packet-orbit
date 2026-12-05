using PacketOrbit.Core.Geo;
using PacketOrbit.Core.Net;
using PacketOrbit.Core.Settings;

namespace PacketOrbit.Core.Bridge;

public sealed class SnapshotBuilder(IGeoLookup geo, DnsCache dns, IAsnLookup? asn = null)
{
    public const int MaxFlows = 120;

    public SnapshotMessage Build(IReadOnlyList<FlowSnapshot> flows, City? origin, DateTimeOffset at)
    {
        var totals = new TotalsDto(flows.Sum(f => f.DownPerSec), flows.Sum(f => f.UpPerSec), flows.Count);
        var dtos = flows.Take(MaxFlows).Select(ToDto).ToList();
        return new SnapshotMessage(at, OriginOf(origin), totals, dtos);
    }

    public IReadOnlyList<FlowDto> Describe(IReadOnlyList<FlowSnapshot> flows) => flows.Select(ToDto).ToList();

    public static SnapshotMessage BuildFrom(IReadOnlyList<FlowDto> all, City? origin, DateTimeOffset at) =>
        new(at, OriginOf(origin), new TotalsDto(all.Sum(f => f.Down), all.Sum(f => f.Up), all.Count), all.Take(MaxFlows).ToList());

    private static OriginDto? OriginOf(City? origin) => origin is null ? null : new OriginDto(origin.Id, origin.Name, origin.Lat, origin.Lon);

    private FlowDto ToDto(FlowSnapshot f)
    {
        var app = AppNames.Resolve(f.ProcessName);
        var exe = f.ProcessName.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) || f.ProcessName == "system" ? f.ProcessName : f.ProcessName + ".exe";
        string kind; GeoInfo g;
        var a = f.Kind == IpKind.Public ? asn?.Lookup(f.Remote) : null;
        if (f.Kind == IpKind.Public)
        {
            g = geo.Lookup(f.Remote);
            kind = g.HasLocation ? "public" : "unknown";
        }
        else
        {
            g = new GeoInfo(null, "同じネットワーク", null, null, null, null);
            kind = "private";
        }
        return new FlowDto(
            f.Id, app.Id, app.Name, exe, f.Remote.ToString(), dns.Lookup(f.Remote),
            f.Ports, f.Protos.Select(p => p == Proto.Tcp ? "TCP" : "UDP").ToList(), kind,
            g.Country, g.City, g.Region, g.Lat, g.Lon,
            Math.Round(f.DownPerSec), Math.Round(f.UpPerSec), Math.Round(f.IdleSeconds, 1),
            g.CountryCode, a?.Number, a?.Org, f.TotalDown, f.TotalUp, f.FirstSeen, f.Pid);
    }
}
