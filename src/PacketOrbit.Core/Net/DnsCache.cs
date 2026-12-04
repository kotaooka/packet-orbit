using System.Net;

namespace PacketOrbit.Core.Net;

public sealed class DnsCache(TimeProvider time, int capacity = 20000)
{
    private readonly Dictionary<IPAddress, (string Host, DateTimeOffset At)> _map = new();
    private readonly Lock _lock = new();

    public int Count { get { lock (_lock) return _map.Count; } }

    public void Record(string queryName, string? results)
    {
        if (string.IsNullOrWhiteSpace(queryName) || string.IsNullOrEmpty(results)) return;
        var host = queryName.Trim().TrimEnd('.');
        if (host.Length == 0) return;
        var now = time.GetUtcNow();
        foreach (var raw in results.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            if (raw.StartsWith("type:", StringComparison.OrdinalIgnoreCase)) continue;
            if (!IPAddress.TryParse(raw, out var ip)) continue;
            var key = Normalize(ip);
            lock (_lock)
            {
                _map[key] = (host, now);
                if (_map.Count > capacity)
                {
                    var oldest = _map.MinBy(kv => kv.Value.At).Key;
                    _map.Remove(oldest);
                }
            }
        }
    }

    public string? Lookup(IPAddress ip)
    {
        lock (_lock) return _map.TryGetValue(Normalize(ip), out var v) ? v.Host : null;
    }

    private static IPAddress Normalize(IPAddress ip) => ip.IsIPv4MappedToIPv6 ? ip.MapToIPv4() : ip;
}
