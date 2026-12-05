using PacketOrbit.Core.Text;
using System.Text;
using Microsoft.Extensions.Time.Testing;
using PacketOrbit.Core.Bridge;
using PacketOrbit.Core.History;

namespace PacketOrbit.Core.Tests.History;

public sealed class HistoryTests : IDisposable
{
    private static readonly DateTimeOffset T0 = new(2026, 12, 5, 3, 0, 0, TimeSpan.Zero);
    private readonly string _dir = Directory.CreateTempSubdirectory("po-hist-").FullName;
    private readonly FakeTimeProvider _time = new(T0);

    public void Dispose()
    {
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        try { Directory.Delete(_dir, true); } catch (IOException) { }
    }

    private string DbPath => Path.Combine(_dir, "history.db");

    private static FlowDto Flow(string ip = "20.27.177.113", double down = 1000, double up = 100, string exe = "chrome.exe", string? host = "github.com") =>
        new($"{exe}|{ip}", "chrome", "Chrome", exe, ip, host, [443], ["TCP"], "public", "日本", "Tokyo", "Tokyo", 35.6, 139.6, down, up, 0, "JP", 8075, "Microsoft Corporation");

    private static HistoryRow Row(DateTimeOffset t, long down, long up = 0, string ip = "1.1.1.1") =>
        new(t, "chrome", "Chrome", "chrome.exe", ip, "one.one.one.one", "public", "オーストラリア", "AU", "Sydney", null, -33.8, 151.2, 13335, "Cloudflare, Inc.", "UDP", "443", down, up);

    private void Tick(HistoryRecorder rec, params FlowDto[] flows)
    {
        rec.Add(flows, _time.GetUtcNow());
        _time.Advance(TimeSpan.FromSeconds(1));
    }

    [Fact]
    public void 使うSQLiteはCVE_2025_6965を直した版()
    {
        using var conn = new Microsoft.Data.Sqlite.SqliteConnection("Data Source=:memory:");
        conn.Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = "select sqlite_version()";
        var v = Version.Parse((string)cmd.ExecuteScalar()!);
        Assert.True(v >= new Version(3, 50, 2), v.ToString());
    }

    [Fact]
    public void 期間の通信量を相手ごとに足して多い順に返す()
    {
        using var store = new HistoryStore(DbPath);
        store.Insert([
            Row(T0.AddSeconds(-10), 9999),
            Row(T0, 1000, 10) with { Host = null },
            Row(T0.AddSeconds(10), 500, 0),
            Row(T0.AddSeconds(10), 3000, 5, ip: "8.8.8.8"),
            Row(T0.AddSeconds(20), 100, 0) with { Exe = "Chrome.EXE" },
            Row(T0.AddSeconds(60), 9999),
        ]);
        var rows = store.Totals(T0, T0.AddSeconds(60));
        Assert.Equal(["8.8.8.8", "1.1.1.1"], rows.Select(r => r.Ip));
        var one = rows[1];
        Assert.Equal((1600L, 10L), (one.Down, one.Up));
        Assert.Equal("one.one.one.one", one.Host);
        Assert.Equal("chrome|1.1.1.1", one.Id);
        Assert.Equal(T0.AddSeconds(20), one.At);
        Assert.Single(store.Totals(T0, T0.AddSeconds(60), limit: 1));
        store.Dispose();
        Assert.Empty(store.Totals(T0, T0.AddSeconds(60)));
    }

    [Fact]
    public void 毎秒の量を10秒ごとに相手ごとに足して保存する()
    {
        using var store = new HistoryStore(DbPath);
        var rec = new HistoryRecorder(store, () => 7);
        for (var i = 0; i < 10; i++) Tick(rec, Flow(), Flow(ip: "8.8.8.8", down: 5, up: 5));
        Assert.Empty(store.At(T0));
        Tick(rec, Flow());
        var rows = store.At(T0).OrderBy(r => r.Ip).ToList();
        Assert.Equal(2, rows.Count);
        Assert.Equal((10000L, 1000L), (rows[0].Down, rows[0].Up));
        Assert.Equal(T0, rows[0].At);
        Assert.Equal("github.com", rows[0].Host);
        Assert.Equal(8075, rows[0].Asn);
        Assert.Equal((50L, 50L), (rows[1].Down, rows[1].Up));
    }

    [Fact]
    public void 区切りは10秒の境目にそろえる()
    {
        _time.Advance(TimeSpan.FromSeconds(7));
        using var store = new HistoryStore(DbPath);
        var rec = new HistoryRecorder(store, () => 7);
        for (var i = 0; i < 6; i++) Tick(rec, Flow());
        rec.Flush();
        Assert.Equal(3000, Assert.Single(store.At(T0.AddSeconds(5))).Down);
        Assert.Equal(3000, Assert.Single(store.At(T0.AddSeconds(10))).Down);
    }

    [Fact]
    public void 記録しない設定では何も書かない()
    {
        using var store = new HistoryStore(DbPath);
        var rec = new HistoryRecorder(store, () => 0);
        for (var i = 0; i < 25; i++) Tick(rec, Flow());
        rec.Flush();
        Assert.Null(store.Extent());
    }

    [Fact]
    public void 保存期間より古い記録を消す()
    {
        using var store = new HistoryStore(DbPath);
        store.Insert([Row(T0.AddDays(-8), 1), Row(T0.AddDays(-6), 2), Row(T0, 3)]);
        store.Purge(T0.AddDays(-7));
        Assert.Equal((T0.AddDays(-6), T0), store.Extent());
    }

    [Fact]
    public void 古い記録を消すとファイルの大きさも減る()
    {
        using var store = new HistoryStore(DbPath);
        store.Insert(Enumerable.Range(0, 20000).Select(i => Row(T0.AddDays(-10).AddSeconds(i * 10), i, ip: $"10.0.{i % 200}.{i % 250}")));
        var before = store.SizeBytes();
        store.Purge(T0.AddDays(-7));
        Assert.Null(store.Extent());
        Assert.True(store.SizeBytes() < before / 4, $"{before} -> {store.SizeBytes()}");
        Assert.True(new FileInfo(DbPath).Length < before / 4);
    }

    [Fact]
    public void 期間の行の数を数える()
    {
        using var store = new HistoryStore(DbPath);
        store.Insert([Row(T0, 1), Row(T0.AddSeconds(10), 2), Row(T0.AddSeconds(10), 3, ip: "2.2.2.2"), Row(T0.AddSeconds(60), 4)]);
        Assert.Equal(3, store.Count(T0, T0.AddSeconds(30)));
    }

    [Fact]
    public void 閉じたあとの問い合わせは例外にせず空を返す()
    {
        var store = new HistoryStore(DbPath);
        store.Insert([Row(T0, 1)]);
        store.Dispose();
        Assert.Null(store.Extent());
        Assert.Equal(0, store.SizeBytes());
        Assert.Empty(store.At(T0));
        Assert.DoesNotContain(store.Timeline(T0, T0.AddSeconds(30), 3), b => b.Down > 0);
        store.Insert([Row(T0, 1)]);
        store.Purge(T0);
    }

    [Fact]
    public void すべて消すと記録が空になる()
    {
        using var store = new HistoryStore(DbPath);
        store.Insert([Row(T0, 1), Row(T0.AddSeconds(10), 2)]);
        store.Clear();
        Assert.Null(store.Extent());
        Assert.Empty(store.Range(T0.AddDays(-1), T0.AddDays(1)));
    }

    [Fact]
    public void タイムラインは区間ごとの量の合計()
    {
        using var store = new HistoryStore(DbPath);
        store.Insert([Row(T0, 100, 1), Row(T0.AddSeconds(10), 200, 2, "2.2.2.2"), Row(T0.AddSeconds(10), 50, 0), Row(T0.AddSeconds(40), 7, 0)]);
        var bins = store.Timeline(T0, T0.AddSeconds(60), 3);
        Assert.Equal(3, bins.Count);
        Assert.Equal(new TimelineBin(T0, 350, 3), bins[0]);
        Assert.Equal(new TimelineBin(T0.AddSeconds(20), 0, 0), bins[1]);
        Assert.Equal(new TimelineBin(T0.AddSeconds(40), 7, 0), bins[2]);
    }

    [Fact]
    public void ある時刻の一覧はその時刻を含む10秒の記録()
    {
        using var store = new HistoryStore(DbPath);
        store.Insert([Row(T0, 1), Row(T0.AddSeconds(10), 2), Row(T0.AddSeconds(10), 3, ip: "2.2.2.2")]);
        Assert.Equal(2, store.At(T0.AddSeconds(19)).Count);
        Assert.Single(store.At(T0.AddSeconds(9)));
    }

    [Fact]
    public void 相手の量の移り変わりを時刻の順に返す()
    {
        using var store = new HistoryStore(DbPath);
        store.Insert([Row(T0.AddSeconds(20), 3), Row(T0, 1), Row(T0.AddSeconds(10), 2), Row(T0, 9, ip: "2.2.2.2")]);
        var s = store.Series("chrome|1.1.1.1", T0, T0.AddSeconds(30));
        Assert.Equal(new long[] { 1, 2, 3 }, s.Select(r => r.Down).ToArray());
    }

    [Fact]
    public void 書き出したJSONを読み込むと同じ記録になる()
    {
        var rows = new[] { Row(T0, 1000, 10), Row(T0.AddSeconds(10), 2000, 20, "2.2.2.2") };
        var json = HistoryFile.ToJson(rows, T0.AddMinutes(1));
        var back = HistoryFile.Read(new MemoryStream(Encoding.UTF8.GetBytes(json)));
        Assert.Equal(rows, back);
    }

    [Fact]
    public void 版1の形式のファイルを読める()
    {
        const string v1 = """
            {"format":"packet-orbit-history","version":1,"exportedAt":"2026-12-05T03:01:00+00:00","bucketSeconds":10,
             "rows":[{"t":"2026-12-05T03:00:00+00:00","app":"chrome","appName":"Chrome","exe":"chrome.exe","ip":"1.1.1.1","host":null,"kind":"public",
               "country":"オーストラリア","cc":"AU","city":"Sydney","region":null,"lat":-33.8,"lon":151.2,"asn":13335,"asOrg":"Cloudflare, Inc.","protos":"UDP","ports":"443","down":5,"up":6}]}
            """;
        var r = Assert.Single(HistoryFile.Read(new MemoryStream(Encoding.UTF8.GetBytes(v1))));
        Assert.Equal(T0, r.At);
        Assert.Equal(13335, r.Asn);
        Assert.Null(r.Host);
        Assert.Equal((5L, 6L), (r.Down, r.Up));
    }

    [Theory]
    [InlineData("""{"format":"something-else","version":1,"rows":[]}""")]
    [InlineData("""{"format":"packet-orbit-history","version":99,"rows":[]}""")]
    [InlineData("not json")]
    public void 形式の違うファイルは分かる言葉の例外にする(string text)
    {
        var ex = Assert.Throws<TextException>(() => HistoryFile.Read(new MemoryStream(Encoding.UTF8.GetBytes(text))));
        Assert.False(string.IsNullOrWhiteSpace(ex.Message));
    }

    [Fact]
    public void 時刻が範囲の外の行は読み込まない()
    {
        var text = """{"format":"packet-orbit-history","version":1,"rows":[{"t":"1900-01-01T00:00:00Z","exe":"a.exe","ip":"1.1.1.1"},{"t":"3500-01-01T00:00:00Z","exe":"a.exe","ip":"1.1.1.1"},{"t":"2026-12-05T03:00:00Z","exe":"a.exe","ip":"1.1.1.1"}]}""";
        var rows = HistoryFile.Read(new MemoryStream(Encoding.UTF8.GetBytes(text)));
        Assert.Equal(T0, Assert.Single(rows).At);
    }

    [Fact]
    public void 読み込んだ記録は手元の記録とは別に開いて再生できる()
    {
        using var local = new HistoryStore(DbPath);
        local.Insert([Row(T0, 1)]);
        using var imported = HistoryStore.InMemory([Row(T0.AddDays(-3), 42, ip: "9.9.9.9")]);
        Assert.Equal(42, Assert.Single(imported.At(T0.AddDays(-3))).Down);
        Assert.Empty(local.At(T0.AddDays(-3)));
    }

    [Fact]
    public void 記録のCSVは10秒ごとのバイト数を並べる()
    {
        var tz = TimeZoneInfo.CreateCustomTimeZone("JST", TimeSpan.FromHours(9), "JST", "JST");
        var lines = HistoryFile.ToCsv([Row(T0, 1000, 10)], tz).Split("\r\n");
        Assert.Equal("時刻,アプリ,実行ファイル,ホスト名,IP アドレス,国,都市,運営元,方式,ポート,受信（B）,送信（B）", lines[0]);
        Assert.Equal("2026-12-05 12:00:00,Chrome,chrome.exe,one.one.one.one,1.1.1.1,オーストラリア,Sydney,\"AS13335 Cloudflare, Inc.\",UDP,443,1000,10", lines[1]);
    }

    [Theory]
    [InlineData("chrome.exe", "chrome")]
    [InlineData("Chrome.EXE", "chrome")]
    [InlineData("system", "system")]
    public void 記録のIDはいまの接続のIDと同じ形(string exe, string process)
    {
        var row = Row(T0, 1) with { Exe = exe };
        Assert.Equal($"{process}|1.1.1.1", row.Id);
    }

    [Fact]
    public void 記録から再生用の一覧を作ると10秒の量を毎秒に直す()
    {
        var f = Assert.Single(HistoryFile.ToFlows([Row(T0, 1000, 50)]));
        Assert.Equal("chrome|1.1.1.1", f.Id);
        Assert.Equal((100.0, 5.0), (f.Down, f.Up));
        Assert.Equal(["UDP"], f.Protos);
        Assert.Equal([443], f.Ports);
        Assert.Equal("Cloudflare, Inc.", f.AsOrg);
    }
}
