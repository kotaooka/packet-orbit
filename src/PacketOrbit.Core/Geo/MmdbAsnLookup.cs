using System.Globalization;
using System.Net;
using System.Text.RegularExpressions;
using MaxMind.Db;

namespace PacketOrbit.Core.Geo;

public sealed record AsnInfo(long Number, string Org);

public interface IAsnLookup
{
    bool IsReady { get; }
    AsnInfo? Lookup(IPAddress ip);
}

public sealed partial class MmdbAsnLookup : IAsnLookup, IDisposable
{
    private readonly string _dir;
    private readonly Lock _lock = new();
    private Reader? _reader;

    public MmdbAsnLookup(string dir)
    {
        _dir = dir;
        Reload();
    }

    public bool IsReady { get { lock (_lock) return _reader is not null; } }

    public void Reload()
    {
        Reader? next = null;
        try
        {
            if (Directory.Exists(_dir) && PickNewest(Directory.EnumerateFiles(_dir).Select(Path.GetFileName).OfType<string>()) is { } name)
                next = new Reader(Path.Combine(_dir, name));
        }
        catch (Exception)
        {
            next?.Dispose();
            next = null;
        }
        Reader? old;
        lock (_lock)
        {
            old = _reader;
            _reader = next;
        }
        old?.Dispose();
    }

    public void Unload()
    {
        Reader? old;
        lock (_lock)
        {
            old = _reader;
            _reader = null;
        }
        old?.Dispose();
    }

    public AsnInfo? Lookup(IPAddress ip)
    {
        lock (_lock)
        {
            if (_reader is null) return null;
            try { return FromRecord(_reader.Find<Dictionary<string, object>>(ip)); }
            catch (Exception) { return null; }
        }
    }

    public static AsnInfo? FromRecord(IDictionary<string, object>? rec)
    {
        if (rec is null) return null;
        if (!rec.TryGetValue("autonomous_system_organization", out var o) || o is not string org || org.Length == 0) return null;
        if (!rec.TryGetValue("autonomous_system_number", out var n) || n is null) return null;
        return new AsnInfo(Convert.ToInt64(n, CultureInfo.InvariantCulture), org);
    }

    public static string? PickNewest(IEnumerable<string> names) =>
        names.Where(n => FilePattern().IsMatch(n)).OrderByDescending(n => n, StringComparer.Ordinal).FirstOrDefault();

    public void Dispose() => Unload();

    [GeneratedRegex(@"^dbip-asn-lite-\d{4}-\d{2}\.mmdb$")]
    private static partial Regex FilePattern();
}
