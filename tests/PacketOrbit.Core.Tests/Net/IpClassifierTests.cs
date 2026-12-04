using System.Net;
using PacketOrbit.Core.Net;

namespace PacketOrbit.Core.Tests.Net;

public class IpClassifierTests
{
    [Theory]
    [InlineData("8.8.8.8", IpKind.Public)]
    [InlineData("142.250.196.110", IpKind.Public)]
    [InlineData("10.0.0.1", IpKind.Private)]
    [InlineData("10.255.255.255", IpKind.Private)]
    [InlineData("172.15.255.255", IpKind.Public)]
    [InlineData("172.16.0.0", IpKind.Private)]
    [InlineData("172.31.255.255", IpKind.Private)]
    [InlineData("172.32.0.0", IpKind.Public)]
    [InlineData("192.168.1.1", IpKind.Private)]
    [InlineData("192.169.0.1", IpKind.Public)]
    [InlineData("100.64.0.1", IpKind.Private)]
    [InlineData("169.254.1.1", IpKind.LinkLocal)]
    [InlineData("127.0.0.1", IpKind.Loopback)]
    [InlineData("0.0.0.0", IpKind.Unspecified)]
    [InlineData("224.0.0.251", IpKind.Multicast)]
    [InlineData("255.255.255.255", IpKind.Multicast)]
    [InlineData("::1", IpKind.Loopback)]
    [InlineData("::", IpKind.Unspecified)]
    [InlineData("fe80::1", IpKind.LinkLocal)]
    [InlineData("fd00::1", IpKind.Private)]
    [InlineData("fc00::1", IpKind.Private)]
    [InlineData("ff02::fb", IpKind.Multicast)]
    [InlineData("2001:4860:4860::8888", IpKind.Public)]
    [InlineData("::ffff:192.168.0.1", IpKind.Private)]
    [InlineData("::ffff:8.8.8.8", IpKind.Public)]
    public void RFC_に定められた範囲どおりに種類を見分ける(string address, IpKind expected)
    {
        Assert.Equal(expected, IpClassifier.Classify(IPAddress.Parse(address)));
    }

    [Theory]
    [InlineData(IpKind.Public, true)]
    [InlineData(IpKind.Private, true)]
    [InlineData(IpKind.LinkLocal, true)]
    [InlineData(IpKind.Loopback, false)]
    [InlineData(IpKind.Multicast, false)]
    [InlineData(IpKind.Unspecified, false)]
    public void 地球儀に描く対象は公開と同じネットワークの相手だけ(IpKind kind, bool shown)
    {
        Assert.Equal(shown, IpClassifier.IsShown(kind));
    }
}
