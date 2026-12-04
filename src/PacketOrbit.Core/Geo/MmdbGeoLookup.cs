using System.Globalization;
using System.Net;
using System.Text.RegularExpressions;
using MaxMind.Db;

namespace PacketOrbit.Core.Geo;

public sealed partial class MmdbGeoLookup : IGeoLookup, IDisposable
{
    private readonly string _dir;
    private readonly Lock _lock = new();
    private Reader? _reader;

    public MmdbGeoLookup(string dir)
    {
        _dir = dir;
        Reload();
    }

    public bool IsReady { get { lock (_lock) return _reader is not null; } }

    public string? CurrentFile { get; private set; }

    public void Reload()
    {
        Reader? next = null;
        string? file = null;
        try
        {
            if (Directory.Exists(_dir))
            {
                var name = PickNewest(Directory.EnumerateFiles(_dir).Select(Path.GetFileName).OfType<string>());
                if (name is not null)
                {
                    file = Path.Combine(_dir, name);
                    next = new Reader(file);
                }
            }
        }
        catch (Exception)
        {
            next?.Dispose();
            next = null;
            file = null;
        }
        Reader? old;
        lock (_lock)
        {
            old = _reader;
            _reader = next;
            CurrentFile = file;
        }
        old?.Dispose();
    }

    public GeoInfo Lookup(IPAddress ip)
    {
        lock (_lock)
        {
            if (_reader is null) return GeoInfo.Unknown;
            try
            {
                return FromRecord(_reader.Find<Dictionary<string, object>>(ip));
            }
            catch (Exception)
            {
                return GeoInfo.Unknown;
            }
        }
    }

    public static string? PickNewest(IEnumerable<string> names) =>
        names.Where(n => FilePattern().IsMatch(n)).OrderByDescending(n => n, StringComparer.Ordinal).FirstOrDefault();

    public static string FileNameFor(int year, int month) => $"dbip-city-lite-{year:D4}-{month:D2}.mmdb";

    public static GeoInfo FromRecord(IDictionary<string, object>? rec)
    {
        if (rec is null) return GeoInfo.Unknown;
        var country = Sub(rec, "country");
        var code = country is not null && country.TryGetValue("iso_code", out var c) ? c as string : null;
        var countryName = Name(country, "ja") ?? Name(country, "en") ?? GeoInfo.Unknown.Country;
        var city = Name(Sub(rec, "city"), "en");
        string? region = null;
        if (rec.TryGetValue("subdivisions", out var subs) && subs is System.Collections.IEnumerable list)
        {
            foreach (var s in list)
            {
                region = Name(s as IDictionary<string, object>, "en");
                if (region is not null) break;
            }
        }
        var loc = Sub(rec, "location");
        var lat = Number(loc, "latitude");
        var lon = Number(loc, "longitude");
        return new GeoInfo(code, countryName, region, city, lat, lon);
    }

    public void Unload()
    {
        Reader? old;
        lock (_lock)
        {
            old = _reader;
            _reader = null;
            CurrentFile = null;
        }
        old?.Dispose();
    }

    public void Dispose()
    {
        lock (_lock)
        {
            _reader?.Dispose();
            _reader = null;
        }
    }

    private static IDictionary<string, object>? Sub(IDictionary<string, object>? d, string key) =>
        d is not null && d.TryGetValue(key, out var v) ? v as IDictionary<string, object> : null;

    private static string? Name(IDictionary<string, object>? d, string lang)
    {
        var names = Sub(d, "names");
        return names is not null && names.TryGetValue(lang, out var v) && v is string s && s.Length > 0 ? s : null;
    }

    private static double? Number(IDictionary<string, object>? d, string key)
    {
        if (d is null || !d.TryGetValue(key, out var v) || v is null) return null;
        return Convert.ToDouble(v, CultureInfo.InvariantCulture);
    }

    [GeneratedRegex(@"^dbip-city-lite-\d{4}-\d{2}\.mmdb$")]
    private static partial Regex FilePattern();
}
