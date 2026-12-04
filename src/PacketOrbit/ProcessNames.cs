using System.Collections.Concurrent;
using System.Diagnostics;

namespace PacketOrbit;

public sealed class ProcessNames
{
    private readonly ConcurrentDictionary<int, (string Name, long At)> _cache = new();

    public string Get(int pid, string? hint)
    {
        if (pid is 0 or 4) return "System";
        var now = Environment.TickCount64;
        if (_cache.TryGetValue(pid, out var c) && now - c.At < 60_000) return c.Name;
        var name = hint ?? "";
        if (string.IsNullOrEmpty(name))
        {
            try { using var p = Process.GetProcessById(pid); name = p.ProcessName; }
            catch (ArgumentException) { name = ""; }
            catch (InvalidOperationException) { name = ""; }
        }
        _cache[pid] = (name, now);
        return name;
    }
}
