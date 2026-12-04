using System.Net;
using System.Net.Sockets;

namespace PacketOrbit.Core.Net;

public enum IpKind
{
    Public,
    Private,
    LinkLocal,
    Loopback,
    Multicast,
    Unspecified,
}

public static class IpClassifier
{
    public static IpKind Classify(IPAddress address)
    {
        if (address.IsIPv4MappedToIPv6) address = address.MapToIPv4();
        return address.AddressFamily == AddressFamily.InterNetwork ? ClassifyV4(address) : ClassifyV6(address);
    }

    public static bool IsShown(IpKind kind) => kind is IpKind.Public or IpKind.Private or IpKind.LinkLocal;

    private static IpKind ClassifyV4(IPAddress address)
    {
        Span<byte> b = stackalloc byte[4];
        address.TryWriteBytes(b, out _);
        if (b[0] == 0 && b[1] == 0 && b[2] == 0 && b[3] == 0) return IpKind.Unspecified;
        if (b[0] == 127) return IpKind.Loopback;
        if (b[0] >= 224) return IpKind.Multicast;
        if (b[0] == 169 && b[1] == 254) return IpKind.LinkLocal;
        if (b[0] == 10) return IpKind.Private;
        if (b[0] == 172 && b[1] >= 16 && b[1] <= 31) return IpKind.Private;
        if (b[0] == 192 && b[1] == 168) return IpKind.Private;
        if (b[0] == 100 && b[1] >= 64 && b[1] <= 127) return IpKind.Private;
        return IpKind.Public;
    }

    private static IpKind ClassifyV6(IPAddress address)
    {
        if (address.Equals(IPAddress.IPv6None)) return IpKind.Unspecified;
        if (address.Equals(IPAddress.IPv6Loopback)) return IpKind.Loopback;
        if (address.IsIPv6Multicast) return IpKind.Multicast;
        if (address.IsIPv6LinkLocal) return IpKind.LinkLocal;
        Span<byte> b = stackalloc byte[16];
        address.TryWriteBytes(b, out _);
        if ((b[0] & 0xFE) == 0xFC) return IpKind.Private;
        return IpKind.Public;
    }
}
