using System.Net;
using System.Net.NetworkInformation;
using Microsoft.Diagnostics.Tracing;
using Microsoft.Diagnostics.Tracing.Parsers;
using Microsoft.Diagnostics.Tracing.Session;
using PacketOrbit.Core.Net;

namespace PacketOrbit;

public sealed class EtwCapture : IDisposable
{
    private const string NetSessionName = "packet-orbit-net";
    private const string DnsSessionName = "packet-orbit-dns";
    private static readonly Guid DnsClientProvider = new("1C95126E-7EEA-49A9-A3FE-A378B03DDB4D");

    private readonly TraceEventSession _net;
    private readonly TraceEventSession? _dns;
    private readonly Action<NetEvent> _onNet;
    private readonly ProcessNames _names = new();
    private HashSet<IPAddress> _local = [];
    private long _localAt;

    private EtwCapture(Action<NetEvent> onNet, Action<string, string?> onDns)
    {
        _onNet = onNet;
        _net = new TraceEventSession(NetSessionName) { StopOnDispose = true };
        _net.EnableKernelProvider(KernelTraceEventParser.Keywords.NetworkTCPIP);
        var k = _net.Source.Kernel;
        k.TcpIpSend += d => Emit(d.ProcessID, d.ProcessName, d.saddr, d.sport, d.daddr, d.dport, d.size, Proto.Tcp, Direction.Send);
        k.TcpIpRecv += d => Emit(d.ProcessID, d.ProcessName, d.saddr, d.sport, d.daddr, d.dport, d.size, Proto.Tcp, Direction.Receive);
        k.TcpIpSendIPV6 += d => Emit(d.ProcessID, d.ProcessName, d.saddr, d.sport, d.daddr, d.dport, d.size, Proto.Tcp, Direction.Send);
        k.TcpIpRecvIPV6 += d => Emit(d.ProcessID, d.ProcessName, d.saddr, d.sport, d.daddr, d.dport, d.size, Proto.Tcp, Direction.Receive);
        k.UdpIpSend += d => Emit(d.ProcessID, d.ProcessName, d.saddr, d.sport, d.daddr, d.dport, d.size, Proto.Udp, Direction.Send);
        k.UdpIpRecv += d => Emit(d.ProcessID, d.ProcessName, d.saddr, d.sport, d.daddr, d.dport, d.size, Proto.Udp, Direction.Receive);
        k.UdpIpSendIPV6 += d => Emit(d.ProcessID, d.ProcessName, d.saddr, d.sport, d.daddr, d.dport, d.size, Proto.Udp, Direction.Send);
        k.UdpIpRecvIPV6 += d => Emit(d.ProcessID, d.ProcessName, d.saddr, d.sport, d.daddr, d.dport, d.size, Proto.Udp, Direction.Receive);
        Task.Factory.StartNew(() => _net.Source.Process(), TaskCreationOptions.LongRunning);

        try
        {
            _dns = new TraceEventSession(DnsSessionName) { StopOnDispose = true };
            _dns.Source.Dynamic.All += e =>
            {
                if ((int)e.ID != 3008) return;
                if (e.PayloadByName("QueryName") is string q && !string.IsNullOrEmpty(q)) onDns(q, e.PayloadByName("QueryResults") as string);
            };
            _dns.EnableProvider(DnsClientProvider, TraceEventLevel.Informational);
            Task.Factory.StartNew(() => _dns.Source.Process(), TaskCreationOptions.LongRunning);
        }
        catch (Exception)
        {
            _dns?.Dispose();
            _dns = null;
        }
    }

    public bool HasDns => _dns is not null;

    public static EtwCapture Start(Action<NetEvent> onNet, Action<string, string?> onDns) => new(onNet, onDns);

    private void Emit(int pid, string? name, IPAddress? saddr, int sport, IPAddress? daddr, int dport, int size, Proto proto, Direction dir)
    {
        if (saddr is null || daddr is null || size <= 0) return;
        var local = LocalAddresses();
        var (remote, port) = local.Contains(daddr) && !local.Contains(saddr) ? (saddr, sport) : (daddr, dport);
        _onNet(new NetEvent(DateTimeOffset.UtcNow, pid, _names.Get(pid, name), remote, port, proto, dir, size));
    }

    private HashSet<IPAddress> LocalAddresses()
    {
        var now = Environment.TickCount64;
        if (now - _localAt < 30_000) return _local;
        try
        {
            _local = NetworkInterface.GetAllNetworkInterfaces()
                .SelectMany(n => n.GetIPProperties().UnicastAddresses)
                .Select(a => a.Address)
                .ToHashSet();
        }
        catch (NetworkInformationException) { }
        _localAt = now;
        return _local;
    }

    public void Dispose()
    {
        _net.Dispose();
        _dns?.Dispose();
    }
}
