using System.Net;
using PacketOrbit.Core.App;
using PacketOrbit.Core.History;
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

    [Fact]
    public void デモの記録は2時間分を10秒ごとに持ちSteamの大きな取得がある()
    {
        var now = new DateTimeOffset(2026, 12, 5, 3, 0, 7, TimeSpan.Zero);
        var rows = DemoTraffic.HistoryRows(now, TimeSpan.FromHours(2));
        var times = rows.Select(r => r.At).Distinct().Order().ToList();
        Assert.Equal(720, times.Count);
        Assert.All(times, t => Assert.Equal(0, t.ToUnixTimeSeconds() % 10));
        Assert.True(times[^1] < now);
        Assert.True(rows.Select(r => r.App).Distinct().Count() >= 5);
        var steam = rows.Where(r => r.App == "steam").GroupBy(r => r.At).Select(g => g.Sum(r => r.Down)).ToList();
        Assert.True(steam.Max() > steam.Min() * 5);
        Assert.All(rows.Where(r => r.Kind == "public"), r => Assert.NotNull(r.Lat));
    }

    [Fact]
    public void デモの運営元が引ける()
    {
        Assert.Equal("Google LLC", DemoTraffic.Asn.Lookup(IPAddress.Parse("142.250.196.110"))!.Org);
    }
}
