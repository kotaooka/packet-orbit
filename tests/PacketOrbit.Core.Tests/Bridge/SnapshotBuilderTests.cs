using System.Net;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Time.Testing;
using PacketOrbit.Core.Bridge;
using PacketOrbit.Core.Geo;
using PacketOrbit.Core.Net;
using PacketOrbit.Core.Settings;

namespace PacketOrbit.Core.Tests.Bridge;

public class SnapshotBuilderTests
{
    private static readonly DateTimeOffset T0 = new(2026, 12, 4, 12, 0, 0, TimeSpan.Zero);

    private sealed class FakeGeo(Dictionary<string, GeoInfo> map) : IGeoLookup
    {
        public bool IsReady => true;
        public GeoInfo Lookup(IPAddress ip) => map.TryGetValue(ip.ToString(), out var g) ? g : GeoInfo.Unknown;
    }

    private static FlowSnapshot Flow(string process, string ip, IpKind kind, double down, double up, double idle = 0, Proto proto = Proto.Tcp) =>
        new($"{process}|{ip}", process, IPAddress.Parse(ip), kind, [443], [proto], down, up, idle);

    private sealed class FakeAsn : IAsnLookup
    {
        public bool IsReady => true;
        public AsnInfo? Lookup(IPAddress ip) => ip.ToString() == "8.8.8.8" ? new AsnInfo(15169, "Google LLC") : null;
    }

    private static (SnapshotBuilder Builder, DnsCache Dns) Make()
    {
        var geo = new FakeGeo(new()
        {
            ["8.8.8.8"] = new GeoInfo("US", "アメリカ合衆国", "California", "Mountain View", 37.422, -122.085),
            ["1.2.3.4"] = new GeoInfo("JP", "日本", "Tokyo", null, null, null),
        });
        var dns = new DnsCache(new FakeTimeProvider(T0));
        return (new SnapshotBuilder(geo, dns, new FakeAsn()), dns);
    }

    [Fact]
    public void 公開の相手は国と都市と位置とホスト名を持つ()
    {
        var (b, dns) = Make();
        dns.Record("dns.google", "::ffff:8.8.8.8;");
        var msg = b.Build([Flow("chrome.exe", "8.8.8.8", IpKind.Public, 3000, 500, proto: Proto.Udp)], Cities.Find("tokyo"), T0);
        var f = Assert.Single(msg.Flows);
        Assert.Equal("chrome", f.App);
        Assert.Equal("Chrome", f.AppName);
        Assert.Equal("chrome.exe", f.Exe);
        Assert.Equal("dns.google", f.Host);
        Assert.Equal("public", f.Kind);
        Assert.Equal("アメリカ合衆国", f.Country);
        Assert.Equal("Mountain View", f.City);
        Assert.Equal("California", f.Region);
        Assert.Equal(37.422, f.Lat);
        Assert.Equal(["UDP"], f.Protos);
        Assert.Equal(3000, msg.Totals.Down);
        Assert.Equal(500, msg.Totals.Up);
        Assert.Equal(1, msg.Totals.Count);
        Assert.Equal("東京", msg.Origin!.Name);
    }

    [Fact]
    public void 同じネットワークの相手は位置を持たず種類で分かる()
    {
        var (b, _) = Make();
        var f = Assert.Single(b.Build([Flow("chrome.exe", "192.168.1.20", IpKind.Private, 10, 10)], null, T0).Flows);
        Assert.Equal("private", f.Kind);
        Assert.Equal("同じネットワーク", f.Country);
        Assert.Null(f.Lat);
    }

    [Fact]
    public void 位置の分からない公開の相手は場所不明()
    {
        var (b, _) = Make();
        var f = Assert.Single(b.Build([Flow("chrome.exe", "1.2.3.4", IpKind.Public, 10, 10), Flow("chrome.exe", "9.9.9.9", IpKind.Public, 5, 5)], null, T0).Flows.Take(1));
        Assert.Equal("unknown", f.Kind);
        Assert.Equal("日本", f.Country);
    }

    [Fact]
    public void 件数が多いときは通信量の多い順に上限まで送り合計は全件で数える()
    {
        var (b, _) = Make();
        var flows = Enumerable.Range(1, 150).Select(i => Flow("chrome.exe", $"8.8.{i / 256}.{i % 256}", IpKind.Public, i, 0)).OrderByDescending(f => f.DownPerSec).ToList();
        var msg = b.Build(flows, null, T0);
        Assert.Equal(SnapshotBuilder.MaxFlows, msg.Flows.Count);
        Assert.Equal(150, msg.Totals.Count);
        Assert.Equal(150 * 151 / 2, msg.Totals.Down);
    }

    [Fact]
    public void JSONの形は画面との取り決めどおり()
    {
        var (b, _) = Make();
        var json = Messages.ToJson(b.Build([Flow("svchost.exe", "8.8.8.8", IpKind.Public, 1, 2, idle: 3)], Cities.Find("osaka"), T0));
        var o = JsonNode.Parse(json)!.AsObject();
        Assert.Equal("snapshot", (string?)o["type"]);
        Assert.Equal("osaka", (string?)o["origin"]!["id"]);
        Assert.Equal(1, (int)o["totals"]!["count"]!);
        var f = o["flows"]![0]!.AsObject();
        foreach (var key in new[] { "id", "app", "appName", "exe", "ip", "host", "ports", "protos", "kind", "country", "city", "region", "lat", "lon", "down", "up", "idle", "cc", "asn", "asOrg", "totalDown", "totalUp", "firstSeen", "pid" })
            Assert.True(f.ContainsKey(key), key);
        Assert.Equal("Windows のサービス", (string?)f["appName"]);
        Assert.Equal(3, (double)f["idle"]!);
    }

    [Fact]
    public void 通算と最初に見えた時刻とプロセスIDと国コードと運営元を持つ()
    {
        var (b, _) = Make();
        var snap = Flow("chrome.exe", "8.8.8.8", IpKind.Public, 10, 5) with { TotalDown = 123456, TotalUp = 789, FirstSeen = T0.AddMinutes(-3), Pid = 4242 };
        var f = Assert.Single(b.Build([snap], null, T0).Flows);
        Assert.Equal(123456, f.TotalDown);
        Assert.Equal(789, f.TotalUp);
        Assert.Equal(T0.AddMinutes(-3), f.FirstSeen);
        Assert.Equal(4242, f.Pid);
        Assert.Equal("US", f.Cc);
        Assert.Equal(15169, f.Asn);
        Assert.Equal("Google LLC", f.AsOrg);
    }

    [Fact]
    public void 運営元が引けないか同じネットワークの相手なら運営元は空()
    {
        var (b, _) = Make();
        var flows = b.Build([Flow("chrome.exe", "1.2.3.4", IpKind.Public, 10, 5), Flow("chrome.exe", "192.168.1.2", IpKind.Private, 1, 1)], null, T0).Flows;
        Assert.All(flows, f => { Assert.Null(f.Asn); Assert.Null(f.AsOrg); });
        var noAsn = new SnapshotBuilder(new FakeGeo([]), new DnsCache(new FakeTimeProvider(T0)));
        Assert.Null(Assert.Single(noAsn.Build([Flow("chrome.exe", "8.8.8.8", IpKind.Public, 1, 1)], null, T0).Flows).Asn);
    }
}
