using System.Globalization;
using System.Text;
using PacketOrbit.Core.Bridge;

namespace PacketOrbit.Core.Export;

public static class CsvExport
{
    public static readonly string[] Header =
        ["時刻", "アプリ", "実行ファイル", "ホスト名", "IP アドレス", "国", "都市", "運営元", "方式", "ポート", "受信（B/s）", "送信（B/s）", "通算の受信（B）", "通算の送信（B）", "最初に確認した時刻"];

    public static string Snapshot(IEnumerable<FlowDto> flows, DateTimeOffset at, TimeZoneInfo zone)
    {
        var sb = new StringBuilder();
        Line(sb, Header);
        foreach (var f in flows)
        {
            Line(sb,
            [
                Time(at, zone), f.AppName, f.Exe, f.Host, f.Ip, f.Country, f.City, Org(f.Asn, f.AsOrg),
                string.Join("・", f.Protos), string.Join("・", f.Ports.Select(p => p.ToString(CultureInfo.InvariantCulture))),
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
