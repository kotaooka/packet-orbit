using PacketOrbit.Core.Text;
using System.Globalization;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using PacketOrbit.Core.Bridge;
using PacketOrbit.Core.Export;

namespace PacketOrbit.Core.History;

public static class HistoryFile
{
    public const string Format = "packet-orbit-history";
    public const int Version = 1;

    private static readonly string[] CsvKeys = ["csv.time", "csv.app", "csv.exe", "csv.host", "csv.ip", "csv.country", "csv.city", "csv.org", "csv.proto", "csv.port", "csv.down", "csv.up"];

    public static string[] CsvHeader(string lang = "ja") => CsvKeys.Select(k => Texts.Get(lang, k)).ToArray();

    public static string ToJson(IEnumerable<HistoryRow> rows, DateTimeOffset exportedAt)
    {
        using var ms = new MemoryStream();
        using (var w = new Utf8JsonWriter(ms, new JsonWriterOptions { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping }))
        {
            w.WriteStartObject();
            w.WriteString("format", Format);
            w.WriteNumber("version", Version);
            w.WriteString("exportedAt", exportedAt);
            w.WriteNumber("bucketSeconds", HistoryStore.BucketSeconds);
            w.WriteStartArray("rows");
            foreach (var r in rows)
            {
                w.WriteStartObject();
                w.WriteString("t", r.At);
                w.WriteString("app", r.App); w.WriteString("appName", r.AppName); w.WriteString("exe", r.Exe); w.WriteString("ip", r.Ip);
                w.WriteString("host", r.Host); w.WriteString("kind", r.Kind); w.WriteString("country", r.Country); w.WriteString("cc", r.Cc);
                w.WriteString("city", r.City); w.WriteString("region", r.Region);
                if (r.Lat is { } lat) w.WriteNumber("lat", lat); else w.WriteNull("lat");
                if (r.Lon is { } lon) w.WriteNumber("lon", lon); else w.WriteNull("lon");
                if (r.Asn is { } asn) w.WriteNumber("asn", asn); else w.WriteNull("asn");
                w.WriteString("asOrg", r.AsOrg); w.WriteString("protos", r.Protos); w.WriteString("ports", r.Ports);
                w.WriteNumber("down", r.Down); w.WriteNumber("up", r.Up);
                w.WriteEndObject();
            }
            w.WriteEndArray();
            w.WriteEndObject();
        }
        return Encoding.UTF8.GetString(ms.ToArray());
    }

    public static IReadOnlyList<HistoryRow> Read(Stream stream)
    {
        JsonDocument doc;
        try { doc = JsonDocument.Parse(stream); }
        catch (JsonException) { throw new TextException("history.notJson"); }
        using (doc)
        {
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object || Str(root, "format") != Format) throw new TextException("history.notFile");
            if (!root.TryGetProperty("version", out var v) || !v.TryGetInt32(out var version) || version < 1) throw new TextException("history.badVersion");
            if (version > Version) throw new TextException("history.newer", version);
            if (!root.TryGetProperty("rows", out var rows) || rows.ValueKind != JsonValueKind.Array) throw new TextException("history.empty");
            var list = new List<HistoryRow>();
            foreach (var r in rows.EnumerateArray())
            {
                if (r.ValueKind != JsonValueKind.Object) continue;
                if (!r.TryGetProperty("t", out var t) || !t.TryGetDateTimeOffset(out var at) || at.Year is < 1971 or > 2999) continue;
                var exe = Str(r, "exe"); var ip = Str(r, "ip");
                if (exe is null || ip is null) continue;
                list.Add(new HistoryRow(at.ToUniversalTime(), Str(r, "app") ?? exe, Str(r, "appName") ?? exe, exe, ip, Str(r, "host"), Str(r, "kind") ?? "public",
                    Str(r, "country") ?? "場所不明", Str(r, "cc"), Str(r, "city"), Str(r, "region"), Dbl(r, "lat"), Dbl(r, "lon"),
                    Lng(r, "asn"), Str(r, "asOrg"), Str(r, "protos") ?? "", Str(r, "ports") ?? "", Lng(r, "down") ?? 0, Lng(r, "up") ?? 0));
            }
            return list;
        }
    }

    public static string ToCsv(IEnumerable<HistoryRow> rows, TimeZoneInfo zone, string lang = "ja")
    {
        var sb = new StringBuilder();
        var sep = Texts.Get(lang, "list.sep");
        CsvExport.Line(sb, CsvHeader(lang));
        foreach (var r in rows)
        {
            CsvExport.Line(sb,
            [
                CsvExport.Time(r.At, zone), Names.App(r.App, r.AppName, lang), r.Exe, r.Host, r.Ip, Names.Country(r.Cc, r.Kind, r.Country, lang), r.City, CsvExport.Org(r.Asn, r.AsOrg),
                r.Protos.Replace(",", sep), r.Ports.Replace(",", sep),
                r.Down.ToString(CultureInfo.InvariantCulture), r.Up.ToString(CultureInfo.InvariantCulture),
            ]);
        }
        return sb.ToString();
    }

    public static IReadOnlyList<FlowDto> ToFlows(IEnumerable<HistoryRow> rows) =>
        rows.Select(r => new FlowDto(
            r.Id, r.App, r.AppName, r.Exe, r.Ip, r.Host,
            r.Ports.Split(',', StringSplitOptions.RemoveEmptyEntries).Select(p => int.TryParse(p, CultureInfo.InvariantCulture, out var n) ? n : 0).Where(n => n > 0).ToList(),
            r.Protos.Split(',', StringSplitOptions.RemoveEmptyEntries).ToList(), r.Kind,
            r.Country, r.City, r.Region, r.Lat, r.Lon,
            Math.Round(r.Down / (double)HistoryStore.BucketSeconds), Math.Round(r.Up / (double)HistoryStore.BucketSeconds), 0,
            r.Cc, r.Asn, r.AsOrg)).OrderByDescending(f => f.Down + f.Up).ToList();

    private static string? Str(JsonElement e, string n) => e.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    private static double? Dbl(JsonElement e, string n) => e.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetDouble(out var d) && double.IsFinite(d) ? d : null;

    private static long? Lng(JsonElement e, string n) => e.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt64(out var l) ? l : null;
}
