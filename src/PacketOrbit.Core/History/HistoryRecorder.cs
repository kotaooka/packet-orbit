using PacketOrbit.Core.Bridge;

namespace PacketOrbit.Core.History;

public sealed class HistoryRecorder(HistoryStore store, Func<int> days)
{
    private readonly Dictionary<string, Acc> _acc = new(StringComparer.Ordinal);
    private readonly Lock _lock = new();
    private long _bucket = long.MinValue;

    public void Add(IEnumerable<FlowDto> flows, DateTimeOffset at)
    {
        if (days() <= 0)
        {
            lock (_lock) { _acc.Clear(); _bucket = long.MinValue; }
            return;
        }
        var bucket = HistoryStore.Bucket(at);
        List<HistoryRow>? done = null;
        lock (_lock)
        {
            if (bucket != _bucket)
            {
                done = Drain();
                _bucket = bucket;
            }
            foreach (var f in flows)
            {
                if (f.Down <= 0 && f.Up <= 0) continue;
                if (!_acc.TryGetValue(f.Id, out var a)) _acc[f.Id] = a = new Acc();
                a.Flow = f;
                a.Down += f.Down;
                a.Up += f.Up;
            }
        }
        if (done is { Count: > 0 }) store.Insert(done);
    }

    public void Flush()
    {
        List<HistoryRow> done;
        lock (_lock) done = Drain();
        if (done.Count > 0) store.Insert(done);
    }

    private List<HistoryRow> Drain()
    {
        var at = _bucket == long.MinValue ? default : DateTimeOffset.FromUnixTimeSeconds(_bucket);
        var rows = _acc.Values.Select(a => ToRow(a.Flow!, at, (long)Math.Round(a.Down), (long)Math.Round(a.Up))).ToList();
        _acc.Clear();
        return rows;
    }

    public static HistoryRow ToRow(FlowDto f, DateTimeOffset at, long down, long up) =>
        new(at, f.App, f.AppName, f.Exe, f.Ip, f.Host, f.Kind, f.Country, f.Cc, f.City, f.Region, f.Lat, f.Lon, f.Asn, f.AsOrg,
            string.Join(",", f.Protos), string.Join(",", f.Ports), down, up);

    private sealed class Acc
    {
        public FlowDto? Flow { get; set; }
        public double Down { get; set; }
        public double Up { get; set; }
    }
}
