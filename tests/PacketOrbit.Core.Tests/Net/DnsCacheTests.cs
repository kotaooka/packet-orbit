using System.Net;
using Microsoft.Extensions.Time.Testing;
using PacketOrbit.Core.Net;

namespace PacketOrbit.Core.Tests.Net;

public class DnsCacheTests
{
    private readonly FakeTimeProvider _time = new(new DateTimeOffset(2026, 12, 4, 12, 0, 0, TimeSpan.Zero));

    [Fact]
    public void 問い合わせの結果のIPv4とIPv6を問い合わせ名に結びつける()
    {
        var dns = new DnsCache(_time);
        dns.Record("www.youtube.com", "type:  5 youtube-ui.l.google.com;::ffff:142.250.196.110;2404:6800:4004:827::200e;");
        Assert.Equal("www.youtube.com", dns.Lookup(IPAddress.Parse("142.250.196.110")));
        Assert.Equal("www.youtube.com", dns.Lookup(IPAddress.Parse("2404:6800:4004:827::200e")));
    }

    [Fact]
    public void IPv4射影の形で引いても見つかる()
    {
        var dns = new DnsCache(_time);
        dns.Record("github.com", "::ffff:20.27.177.113;");
        Assert.Equal("github.com", dns.Lookup(IPAddress.Parse("::ffff:20.27.177.113")));
    }

    [Fact]
    public void 新しい問い合わせで上書きする()
    {
        var dns = new DnsCache(_time);
        dns.Record("a.example.com", "::ffff:1.2.3.4;");
        dns.Record("b.example.com", "::ffff:1.2.3.4;");
        Assert.Equal("b.example.com", dns.Lookup(IPAddress.Parse("1.2.3.4")));
    }

    [Theory]
    [InlineData("")]
    [InlineData(";;;")]
    [InlineData("type:  5 only-cname.example.com;")]
    [InlineData("not an address;::ffff:999.1.1.1;")]
    public void 空や壊れた結果でも例外にならず何も登録しない(string results)
    {
        var dns = new DnsCache(_time);
        dns.Record("x.example.com", results);
        Assert.Equal(0, dns.Count);
    }

    [Fact]
    public void 名前の末尾の点は取り除く()
    {
        var dns = new DnsCache(_time);
        dns.Record("example.com.", "::ffff:1.2.3.4;");
        Assert.Equal("example.com", dns.Lookup(IPAddress.Parse("1.2.3.4")));
    }

    [Fact]
    public void 知らないアドレスはnullを返す()
    {
        Assert.Null(new DnsCache(_time).Lookup(IPAddress.Parse("8.8.8.8")));
    }

    [Fact]
    public void 上限を超えると古いものから消す()
    {
        var dns = new DnsCache(_time, capacity: 3);
        for (var i = 1; i <= 4; i++)
        {
            dns.Record($"h{i}.example.com", $"::ffff:10.0.0.{i};");
            _time.Advance(TimeSpan.FromSeconds(1));
        }
        Assert.Equal(3, dns.Count);
        Assert.Null(dns.Lookup(IPAddress.Parse("10.0.0.1")));
        Assert.Equal("h4.example.com", dns.Lookup(IPAddress.Parse("10.0.0.4")));
    }
}
