using PacketOrbit.Core.Bridge;
using PacketOrbit.Core.Export;

namespace PacketOrbit.Core.Tests.Export;

public class CsvExportTests
{
    private static readonly DateTimeOffset At = new(2026, 12, 5, 3, 4, 5, TimeSpan.Zero);
    private static readonly TimeZoneInfo Tokyo = TimeZoneInfo.CreateCustomTimeZone("JST", TimeSpan.FromHours(9), "JST", "JST");

    private static FlowDto Flow(string? host = "github.com", string country = "日本", string? city = "Tokyo") =>
        new("chrome.exe|20.27.177.113", "chrome", "Chrome", "chrome.exe", "20.27.177.113", host, [443, 80], ["TCP", "UDP"], "public",
            country, city, "Tokyo", 35.6, 139.6, 2100, 300, 0, "JP", 8075, "Microsoft Corporation", 123456, 789, At.AddMinutes(-2), 10);

    [Fact]
    public void 見出しと1行目が仕様の列の順に並ぶ()
    {
        var lines = CsvExport.Snapshot([Flow()], At, Tokyo).Split("\r\n");
        Assert.Equal("時刻,アプリ,実行ファイル,ホスト名,IP アドレス,国,都市,運営元,方式,ポート,受信（B/s）,送信（B/s）,通算の受信（B）,通算の送信（B）,最初に確認した時刻", lines[0]);
        Assert.Equal("2026-12-05 12:04:05,Chrome,chrome.exe,github.com,20.27.177.113,日本,Tokyo,AS8075 Microsoft Corporation,TCP・UDP,443・80,2100,300,123456,789,2026-12-05 12:02:05", lines[1]);
        Assert.Equal("", lines[^1]);
    }

    [Fact]
    public void カンマや引用符や改行を含む値は引用符で囲む()
    {
        var line = CsvExport.Snapshot([Flow(country: "Korea, \"South\"", city: "a\nb")], At, Tokyo).Split("\r\n")[1];
        Assert.Contains(",\"Korea, \"\"South\"\"\",\"a\nb\",", line);
    }

    [Theory]
    [InlineData("=cmd|' /C calc'!A0")]
    [InlineData("+1+1")]
    [InlineData("-2+3")]
    [InlineData("@SUM(1)")]
    public void 式として読まれる値は先頭に引用符を付けて文字にする(string host)
    {
        var line = CsvExport.Snapshot([Flow(host: host)], At, Tokyo).Split("\r\n")[1];
        Assert.Contains("'" + host.Split(',')[0], line);
        Assert.DoesNotContain("," + host, line);
    }

    [Fact]
    public void ホスト名や運営元が無ければ空にする()
    {
        var f = Flow(host: null) with { Asn = null, AsOrg = null, City = null };
        var line = CsvExport.Snapshot([f], At, Tokyo).Split("\r\n")[1];
        Assert.StartsWith("2026-12-05 12:04:05,Chrome,chrome.exe,,20.27.177.113,日本,,,", line);
    }

    [Fact]
    public void ファイルに書くとExcelが文字コードを見分けられるようBOMを付ける()
    {
        var bytes = CsvExport.ToFileBytes("a,b\r\n");
        Assert.Equal(new byte[] { 0xEF, 0xBB, 0xBF, (byte)'a' }, bytes[..4]);
    }
}
