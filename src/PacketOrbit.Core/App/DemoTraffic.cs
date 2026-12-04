using System.Net;
using PacketOrbit.Core.Geo;
using PacketOrbit.Core.Net;

namespace PacketOrbit.Core.App;

public static class DemoTraffic
{
    private sealed record Peer(string Process, string Ip, int Port, Proto Proto, string? Host, GeoInfo? Geo, double Down, double Up);

    private static readonly Peer[] Peers =
    [
        new("chrome", "142.250.196.110", 443, Proto.Udp, "rr3---sn-oguelnzr.googlevideo.com", new("JP", "日本", "Tokyo", "Tokyo", 35.68, 139.69), 5.8e6, 0.14e6),
        new("chrome", "20.27.177.113", 443, Proto.Tcp, "github.com", new("JP", "日本", "Tokyo", "Shibuya City", 35.676, 139.65), 0.21e6, 0.03e6),
        new("chrome", "104.18.32.47", 443, Proto.Tcp, "api.example-ai.com", new("US", "アメリカ合衆国", "Oregon", "The Dalles", 45.6, -121.2), 0.42e6, 0.09e6),
        new("steam", "23.62.226.17", 443, Proto.Tcp, "cache4-tyo1.steamcontent.com", new("JP", "日本", "Osaka", "Osaka", 34.69, 135.5), 3.1e6, 0.05e6),
        new("steamwebhelper", "23.59.200.146", 443, Proto.Tcp, "api.steampowered.com", new("US", "アメリカ合衆国", "Washington", "Seattle", 47.6, -122.33), 0.06e6, 0.01e6),
        new("Discord", "66.22.231.40", 50004, Proto.Udp, "singapore1234.discord.media", new("SG", "シンガポール", null, "Singapore", 1.35, 103.82), 0.9e6, 0.62e6),
        new("Discord", "162.159.135.232", 443, Proto.Tcp, "gateway.discord.gg", new("DE", "ドイツ", "Hesse", "Frankfurt am Main", 50.11, 8.68), 0.02e6, 0.01e6),
        new("OneDrive", "13.107.136.10", 443, Proto.Tcp, "japaneast1-mediap.svc.ms", new("AU", "オーストラリア", "New South Wales", "Sydney", -33.87, 151.21), 0.08e6, 1.4e6),
        new("Spotify", "35.186.224.25", 443, Proto.Tcp, "audio4-ak.spotifycdn.com", new("BE", "ベルギー", "Wallonia", "Saint-Ghislain", 50.45, 3.82), 0.32e6, 0.01e6),
        new("svchost", "20.42.65.85", 443, Proto.Tcp, "settings-win.data.microsoft.com", new("IE", "アイルランド", "Leinster", "Dublin", 53.35, -6.26), 0.03e6, 0.02e6),
        new("svchost", "23.40.18.66", 80, Proto.Tcp, "ctldl.windowsupdate.com", new("US", "アメリカ合衆国", "Virginia", "Ashburn", 38.9, -77.4), 0.55e6, 0.01e6),
        new("chrome", "192.168.1.20", 8009, Proto.Tcp, null, null, 0.01e6, 0.004e6),
    ];

    public static IGeoLookup Geo { get; } = new DemoGeo();

    public static void SeedDns(DnsCache dns)
    {
        foreach (var p in Peers.Where(p => p.Host is not null)) dns.Record(p.Host!, p.Ip + ";");
    }

    public static IEnumerable<NetEvent> Tick(int tick, DateTimeOffset at)
    {
        for (var i = 0; i < Peers.Length; i++)
        {
            var p = Peers[i];
            if (i == 6 && tick % 24 >= 14) continue;
            var wave = 0.75 + 0.5 * Math.Abs(Math.Sin(tick * 0.7 + i * 1.3));
            var ip = IPAddress.Parse(p.Ip);
            var pid = 1000 + i;
            yield return new NetEvent(at, pid, p.Process, ip, p.Port, p.Proto, Direction.Receive, Math.Max(1, (long)(p.Down * wave)));
            yield return new NetEvent(at, pid, p.Process, ip, p.Port, p.Proto, Direction.Send, Math.Max(1, (long)(p.Up * wave)));
        }
    }

    private sealed class DemoGeo : IGeoLookup
    {
        private readonly Dictionary<IPAddress, GeoInfo> _map = Peers.Where(p => p.Geo is not null).ToDictionary(p => IPAddress.Parse(p.Ip), p => p.Geo!);
        public bool IsReady => true;
        public GeoInfo Lookup(IPAddress ip) => _map.TryGetValue(ip, out var g) ? g : GeoInfo.Unknown;
    }
}
