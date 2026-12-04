using System.Net;

namespace PacketOrbit.Core.Net;

public sealed record FlowSnapshot(
    string Id,
    string ProcessName,
    IPAddress Remote,
    IpKind Kind,
    IReadOnlyList<int> Ports,
    IReadOnlyList<Proto> Protos,
    double DownPerSec,
    double UpPerSec,
    double IdleSeconds,
    long TotalDown = 0,
    long TotalUp = 0,
    DateTimeOffset FirstSeen = default,
    int Pid = 0)
{
    public double Total => DownPerSec + UpPerSec;
}

public sealed class FlowAggregator(TimeProvider time, TimeSpan? window = null, TimeSpan? expiry = null, int maxKnown = 5000)
{
    private readonly Dictionary<string, Known> _known = new(StringComparer.Ordinal);
    private readonly TimeSpan _window = window ?? TimeSpan.FromSeconds(1);
    private readonly TimeSpan _expiry = expiry ?? TimeSpan.FromSeconds(10);
    private readonly Dictionary<string, Flow> _flows = new(StringComparer.Ordinal);
    private readonly Lock _lock = new();

    public void Add(NetEvent e)
    {
        var remote = e.Remote.IsIPv4MappedToIPv6 ? e.Remote.MapToIPv4() : e.Remote;
        var kind = IpClassifier.Classify(remote);
        if (!IpClassifier.IsShown(kind) || e.Bytes <= 0) return;
        var process = e.ProcessName.ToLowerInvariant();
        var id = $"{process}|{remote}";
        lock (_lock)
        {
            if (!_flows.TryGetValue(id, out var flow))
            {
                flow = new Flow(id, process, remote, kind);
                _flows[id] = flow;
            }
            if (!_known.TryGetValue(id, out var known))
            {
                if (_known.Count >= maxKnown) _known.Remove(_known.MinBy(k => k.Value.LastTouched).Key);
                known = new Known(e.At);
                _known[id] = known;
            }
            if (e.Direction == Direction.Receive) known.Down += e.Bytes; else known.Up += e.Bytes;
            known.LastTouched = e.At > known.LastTouched ? e.At : known.LastTouched;
            flow.Pid = e.Pid;
            flow.Ports.Add(e.RemotePort);
            flow.Protos.Add(e.Proto);
            flow.LastSeen = e.At > flow.LastSeen ? e.At : flow.LastSeen;
            flow.Samples.Enqueue((e.At, e.Direction, e.Bytes));
        }
    }

    public IReadOnlyList<FlowSnapshot> Snapshot()
    {
        var now = time.GetUtcNow();
        var list = new List<FlowSnapshot>();
        lock (_lock)
        {
            foreach (var (id, flow) in _flows.ToArray())
            {
                var idle = now - flow.LastSeen;
                if (idle >= _expiry)
                {
                    _flows.Remove(id);
                    continue;
                }
                while (flow.Samples.Count > 0 && now - flow.Samples.Peek().At >= _window) flow.Samples.Dequeue();
                double down = 0, up = 0;
                foreach (var s in flow.Samples)
                {
                    if (s.Dir == Direction.Receive) down += s.Bytes; else up += s.Bytes;
                }
                var secs = _window.TotalSeconds;
                var k = _known.GetValueOrDefault(id);
                list.Add(new FlowSnapshot(id, flow.Process, flow.Remote, flow.Kind,
                    flow.Ports.Order().ToArray(), flow.Protos.Order().ToArray(),
                    down / secs, up / secs, idle.TotalSeconds,
                    k?.Down ?? 0, k?.Up ?? 0, k?.FirstSeen ?? flow.LastSeen, flow.Pid));
            }
        }
        return list.OrderByDescending(f => f.Total).ThenBy(f => f.IdleSeconds).ThenBy(f => f.Id, StringComparer.Ordinal).ToList();
    }

    private sealed class Flow(string id, string process, IPAddress remote, IpKind kind)
    {
        public string Id { get; } = id;
        public string Process { get; } = process;
        public IPAddress Remote { get; } = remote;
        public IpKind Kind { get; } = kind;
        public HashSet<int> Ports { get; } = [];
        public HashSet<Proto> Protos { get; } = [];
        public DateTimeOffset LastSeen { get; set; } = DateTimeOffset.MinValue;
        public int Pid { get; set; }
        public Queue<(DateTimeOffset At, Direction Dir, long Bytes)> Samples { get; } = new();
    }

    private sealed class Known(DateTimeOffset firstSeen)
    {
        public DateTimeOffset FirstSeen { get; } = firstSeen;
        public DateTimeOffset LastTouched { get; set; } = firstSeen;
        public long Down { get; set; }
        public long Up { get; set; }
    }
}
