using System.Net;
using PacketOrbit.Core.App;
using PacketOrbit.Core.Net;

namespace PacketOrbit.Core.Tests;

public class DemoTrafficTests
{
    [Fact]
    public void Every_demo_ip_has_a_location_and_a_host()
    {
        var dns = new DnsCache(TimeProvider.System);
        DemoTraffic.SeedDns(dns);
        foreach (var e in DemoTraffic.Tick(0, DateTimeOffset.UnixEpoch))
        {
            if (IpClassifier.Classify(e.Remote) != IpKind.Public) continue;
            Assert.True(DemoTraffic.Geo.Lookup(e.Remote).HasLocation, e.Remote.ToString());
            Assert.NotNull(dns.Lookup(e.Remote));
        }
    }

    [Fact]
    public void Ticks_produce_both_directions_and_several_apps()
    {
        var events = DemoTraffic.Tick(3, DateTimeOffset.UnixEpoch).ToList();
        Assert.Contains(events, e => e.Direction == Direction.Send);
        Assert.Contains(events, e => e.Direction == Direction.Receive);
        Assert.True(events.Select(e => e.ProcessName).Distinct().Count() >= 5);
        Assert.All(events, e => Assert.True(e.Bytes > 0));
    }

    [Fact]
    public void Unknown_ip_is_unknown()
    {
        Assert.False(DemoTraffic.Geo.Lookup(IPAddress.Parse("9.9.9.9")).HasLocation);
    }
}
