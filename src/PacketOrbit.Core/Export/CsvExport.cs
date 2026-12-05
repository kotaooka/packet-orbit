using System.Globalization;
using System.Text;
using PacketOrbit.Core.Bridge;
using PacketOrbit.Core.Text;

namespace PacketOrbit.Core.Export;

public static class CsvExport
{
    private static readonly string[] HeaderKeys =
        ["csv.time", "csv.app", "csv.exe", "csv.host", "csv.ip", "csv.country", "csv.city", "csv.org", "csv.proto", "csv.port", "csv.downRate", "csv.upRate", "csv.totalDown", "csv.totalUp", "csv.firstSeen"];

    public static string[] Header(string lang = "ja") => HeaderKeys.Select(k => Texts.Get(lang, k)).ToArray();

    public static string Snapshot(IEnumerable<FlowDto> flows, DateTimeOffset at, TimeZoneInfo zone, string lang = "ja")
    {
        var sb = new StringBuilder();
        var sep = Texts.Get(lang, "list.sep");
        Line(sb, Header(lang));
        foreach (var f in flows)
        {
            Line(sb,
            [
                Time(at, zone), Names.App(f.App, f.AppName, lang), f.Exe, f.Host, f.Ip, Names.Country(f.Cc, f.Kind, f.Country, lang), f.City, Org(f.Asn, f.AsOrg),
                string.Join(sep, f.Protos), string.Join(sep, f.Ports.Select(p => p.ToString(CultureInfo.InvariantCulture))),
                Num(f.Down), Num(f.Up), Num(f.TotalDown), Num(f.TotalUp), f.FirstSeen == default ? null : Time(f.FirstSeen, zone),
            ]);
        }
        return sb.ToString();
    }

    public static byte[] ToFileBytes(string csv) => [.. Encoding.UTF8.GetPreamble(), .. Encoding.UTF8.GetBytes(csv)];

    public static string? Org(long? asn, string? org) => org is null ? null : asn is null ? org : $"AS{asn.Value.ToString(CultureInfo.InvariantCulture)} {org}";

    public static string Time(DateTimeOffset t, TimeZoneInfo zone) => TimeZoneInfo.ConvertTime(t, zone).ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture);

    public static string Num(double v) => Math.Round(v).ToString("0", CultureInfo.InvariantCulture);

    public static void Line(StringBuilder sb, IReadOnlyList<string?> cells)
    {
        for (var i = 0; i < cells.Count; i++)
        {
            if (i > 0) sb.Append(',');
            sb.Append(Cell(cells[i]));
        }
        sb.Append("\r\n");
    }

    public static string Cell(string? v)
    {
        if (string.IsNullOrEmpty(v)) return "";
        if (v[0] is '=' or '+' or '-' or '@' or '\t' or '\r') v = "'" + v;
        return v.IndexOfAny([',', '"', '\n', '\r']) >= 0 ? "\"" + v.Replace("\"", "\"\"") + "\"" : v;
    }
}
