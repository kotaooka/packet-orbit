using System.Net;
using Microsoft.Extensions.Time.Testing;
using PacketOrbit.Core.Net;

namespace PacketOrbit.Core.Tests.Net;

public class FlowAggregatorTests
{
    private static readonly DateTimeOffset T0 = new(2026, 12, 4, 12, 0, 0, TimeSpan.Zero);
    private readonly FakeTimeProvider _time = new(T0);

    private NetEvent Ev(string ip, int port, Proto proto, Direction dir, long bytes, string process = "chrome.exe", int pid = 100) =>
        new(_time.GetUtcNow(), pid, process, IPAddress.Parse(ip), port, proto, dir, bytes);

    [Fact]
    public void 同じアプリと同じ相手の別ポートと別方式は1件にまとまる()
    {
        var agg = new FlowAggregator(_time);
        agg.Add(Ev("142.250.196.110", 443, Proto.Tcp, Direction.Receive, 100));
        agg.Add(Ev("142.250.196.110", 80, Proto.Tcp, Direction.Receive, 100));
        agg.Add(Ev("142.250.196.110", 443, Proto.Udp, Direction.Send, 100));

        var flow = Assert.Single(agg.Snapshot());
        Assert.Equal(new[] { 80, 443 }, flow.Ports);
        Assert.Equal(new[] { Proto.Tcp, Proto.Udp }, flow.Protos);
        Assert.Equal("chrome.exe|142.250.196.110", flow.Id);
    }

    [Fact]
    public void 別のアプリが同じ相手と通信すると別の件になる()
    {
        var agg = new FlowAggregator(_time);
        agg.Add(Ev("1.2.3.4", 443, Proto.Tcp, Direction.Receive, 100, "chrome.exe"));
        agg.Add(Ev("1.2.3.4", 443, Proto.Tcp, Direction.Receive, 100, "msedge.exe"));
        Assert.Equal(2, agg.Snapshot().Count);
    }

    [Fact]
    public void 一秒の間に受信1000バイトを3回なら毎秒3000バイト()
    {
        var agg = new FlowAggregator(_time);
        for (var i = 0; i < 3; i++)
        {
            agg.Add(Ev("8.8.8.8", 443, Proto.Tcp, Direction.Receive, 1000));
            _time.Advance(TimeSpan.FromMilliseconds(300));
        }
        agg.Add(Ev("8.8.8.8", 443, Proto.Tcp, Direction.Send, 500));
        var flow = Assert.Single(agg.Snapshot());
        Assert.Equal(3000, flow.DownPerSec);
        Assert.Equal(500, flow.UpPerSec);
    }

    [Fact]
    public void 一秒より前の通信は今の通信量に数えない()
    {
        var agg = new FlowAggregator(_time);
        agg.Add(Ev("8.8.8.8", 443, Proto.Tcp, Direction.Receive, 1000));
        _time.Advance(TimeSpan.FromMilliseconds(1500));
        agg.Add(Ev("8.8.8.8", 443, Proto.Tcp, Direction.Receive, 200));
        Assert.Equal(200, Assert.Single(agg.Snapshot()).DownPerSec);
    }

    [Fact]
    public void 通信量の多い順に並ぶ()
    {
        var agg = new FlowAggregator(_time);
        agg.Add(Ev("1.1.1.1", 443, Proto.Tcp, Direction.Receive, 3000));
        agg.Add(Ev("2.2.2.2", 443, Proto.Tcp, Direction.Receive, 1000));
        agg.Add(Ev("3.3.3.3", 443, Proto.Tcp, Direction.Send, 2000));
        Assert.Equal(new[] { "1.1.1.1", "3.3.3.3", "2.2.2.2" }, agg.Snapshot().Select(f => f.Remote.ToString()));
    }

    [Fact]
    public void 最後の通信から10秒で消え9秒では残る()
    {
        var agg = new FlowAggregator(_time);
        agg.Add(Ev("8.8.8.8", 443, Proto.Tcp, Direction.Receive, 1000));
        _time.Advance(TimeSpan.FromSeconds(9));
        var flow = Assert.Single(agg.Snapshot());
        Assert.Equal(9, flow.IdleSeconds, 3);
        Assert.Equal(0, flow.DownPerSec);
        _time.Advance(TimeSpan.FromSeconds(1));
        Assert.Empty(agg.Snapshot());
    }

    [Fact]
    public void ループバックとマルチキャストは集計しない()
    {
        var agg = new FlowAggregator(_time);
        agg.Add(Ev("127.0.0.1", 443, Proto.Tcp, Direction.Receive, 1000));
        agg.Add(Ev("::1", 443, Proto.Tcp, Direction.Receive, 1000));
        agg.Add(Ev("224.0.0.251", 5353, Proto.Udp, Direction.Send, 1000));
        Assert.Empty(agg.Snapshot());
    }

    [Fact]
    public void 同じネットワークの相手は種類つきで残る()
    {
        var agg = new FlowAggregator(_time);
        agg.Add(Ev("192.168.1.20", 8009, Proto.Tcp, Direction.Send, 10));
        Assert.Equal(IpKind.Private, Assert.Single(agg.Snapshot()).Kind);
    }

    [Fact]
    public void IPv4射影のIPv6アドレスはIPv4と同じ相手として扱う()
    {
        var agg = new FlowAggregator(_time);
        agg.Add(Ev("8.8.8.8", 443, Proto.Tcp, Direction.Receive, 10));
        agg.Add(Ev("::ffff:8.8.8.8", 443, Proto.Tcp, Direction.Receive, 10));
        Assert.Equal("8.8.8.8", Assert.Single(agg.Snapshot()).Remote.ToString());
    }

    [Fact]
    public void プロセス名の大文字小文字は区別しない()
    {
        var agg = new FlowAggregator(_time);
        agg.Add(Ev("8.8.8.8", 443, Proto.Tcp, Direction.Receive, 10, "Discord.exe"));
        agg.Add(Ev("8.8.8.8", 443, Proto.Tcp, Direction.Receive, 10, "discord.exe"));
        Assert.Single(agg.Snapshot());
    }

    [Fact]
    public void 別のスレッドから同時に足しても数がそろう()
    {
        var agg = new FlowAggregator(_time);
        Parallel.For(0, 4000, _ => agg.Add(Ev("8.8.8.8", 443, Proto.Tcp, Direction.Receive, 1)));
        Assert.Equal(4000, Assert.Single(agg.Snapshot()).DownPerSec);
    }

    [Fact]
    public void 起動してからの受信と送信の合計を秒をまたいで数える()
    {
        var agg = new FlowAggregator(_time);
        for (var i = 0; i < 3; i++)
        {
            agg.Add(Ev("8.8.8.8", 443, Proto.Tcp, Direction.Receive, 1000));
            agg.Add(Ev("8.8.8.8", 443, Proto.Tcp, Direction.Send, 10));
            _time.Advance(TimeSpan.FromSeconds(2));
            agg.Snapshot();
        }
        agg.Add(Ev("8.8.8.8", 443, Proto.Tcp, Direction.Receive, 1));
        var f = Assert.Single(agg.Snapshot());
        Assert.Equal(3001, f.TotalDown);
        Assert.Equal(30, f.TotalUp);
        Assert.Equal(T0, f.FirstSeen);
    }

    [Fact]
    public void 期限切れで消えた相手が戻っても合計と最初に見えた時刻は続く()
    {
        var agg = new FlowAggregator(_time);
        agg.Add(Ev("8.8.8.8", 443, Proto.Tcp, Direction.Receive, 500));
        _time.Advance(TimeSpan.FromSeconds(30));
        Assert.Empty(agg.Snapshot());
        agg.Add(Ev("8.8.8.8", 443, Proto.Tcp, Direction.Receive, 700));
        var f = Assert.Single(agg.Snapshot());
        Assert.Equal(1200, f.TotalDown);
        Assert.Equal(T0, f.FirstSeen);
    }

    [Fact]
    public void 最後に見えたプロセスIDを持つ()
    {
        var agg = new FlowAggregator(_time);
        agg.Add(Ev("8.8.8.8", 443, Proto.Tcp, Direction.Receive, 1, pid: 100));
        agg.Add(Ev("8.8.8.8", 443, Proto.Tcp, Direction.Receive, 1, pid: 200));
        Assert.Equal(200, Assert.Single(agg.Snapshot()).Pid);
    }

    [Fact]
    public void 覚えておく相手の数を超えたら古いものから合計を捨てる()
    {
        var agg = new FlowAggregator(_time, maxKnown: 2);
        agg.Add(Ev("1.1.1.1", 443, Proto.Tcp, Direction.Receive, 100));
        _time.Advance(TimeSpan.FromSeconds(1));
        agg.Add(Ev("2.2.2.2", 443, Proto.Tcp, Direction.Receive, 100));
        _time.Advance(TimeSpan.FromSeconds(1));
        agg.Add(Ev("3.3.3.3", 443, Proto.Tcp, Direction.Receive, 100));
        _time.Advance(TimeSpan.FromSeconds(30));
        agg.Snapshot();
        agg.Add(Ev("1.1.1.1", 443, Proto.Tcp, Direction.Receive, 5));
        agg.Add(Ev("3.3.3.3", 443, Proto.Tcp, Direction.Receive, 5));
        var all = agg.Snapshot().ToDictionary(f => f.Remote.ToString());
        Assert.Equal(5, all["1.1.1.1"].TotalDown);
        Assert.Equal(105, all["3.3.3.3"].TotalDown);
    }
}
