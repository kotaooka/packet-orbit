using System.Text;
using System.Text.Json;
using PacketOrbit.Core.App;
using PacketOrbit.Core.Bridge;
using PacketOrbit.Core.History;
using PacketOrbit.Core.Settings;
using PacketOrbit.Core.Win;

namespace PacketOrbit.Core.Tests;

public sealed class HostServicesTests : IDisposable
{
    private static readonly DateTimeOffset T0 = new(2026, 12, 5, 3, 0, 0, TimeSpan.Zero);
    private readonly string _dir = Directory.CreateTempSubdirectory("po-host-").FullName;

    public void Dispose()
    {
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        try { Directory.Delete(_dir, true); } catch (IOException) { }
    }

    private static FlowDto Flow(string ip = "20.27.177.113", int pid = 4242) =>
        new($"chrome.exe|{ip}", "chrome", "Chrome", "chrome.exe", ip, "github.com", [443], ["TCP"], "public",
            "日本", "Tokyo", "Tokyo", 35.6, 139.6, 2100, 300, 0, "JP", 8075, "Microsoft Corporation", 5000, 600, T0, pid);

    private static HistoryRow Row(DateTimeOffset t, long down, string ip = "1.1.1.1") =>
        new(t, "chrome", "Chrome", "chrome.exe", ip, "one.one.one.one", "public", "オーストラリア", "AU", "Sydney", null, -33.8, 151.2, 13335, "Cloudflare, Inc.", "UDP", "443", down, 0);

    private sealed class Fixture : IDisposable
    {
        public AppSettings Settings { get; } = new();
        public List<string> Sent { get; } = [];
        public int Saves { get; private set; }
        public List<(string Name, string Kind, byte[] Bytes)> Files { get; } = [];
        public List<string> Revealed { get; } = [];
        public string? SaveResult { get; set; } = @"C:\out\file";
        public string? Pick { get; set; }
        public HistoryStore History { get; }
        public HostController Controller { get; }

        public Fixture(string dir, IReadOnlyList<FlowDto> flows, long maxExportRows = 1_000_000)
        {
            History = new HistoryStore(Path.Combine(dir, "history.db"));
            var services = new HostServices
            {
                CurrentFlows = () => flows,
                Now = () => T0.AddMinutes(1),
                Zone = TimeZoneInfo.CreateCustomTimeZone("JST", TimeSpan.FromHours(9), "JST", "JST"),
                Describe = pid => new ProcessDescription(pid, pid == 4242 ? @"C:\Program Files\Google\Chrome\chrome.exe" : null, pid == 4242 ? new SignatureInfo(SignatureStatus.Signed, "Google LLC") : null),
                Reveal = Revealed.Add,
                SaveFile = (name, kind, bytes) => { Files.Add((name, kind, bytes)); return SaveResult; },
                CapturePng = () => Task.FromResult<byte[]?>([0x89, 0x50, 0x4E, 0x47]),
                PickHistoryFile = () => Pick,
                History = History,
                CloudNote = () => "雲の説明",
                UiCulture = new System.Globalization.CultureInfo("ja-JP"),
                MaxExportRows = maxExportRows,
            };
            Controller = new HostController(Settings, "1.1.0", () => new GeoStatusDto("ready", null, null, null), () => { }, _ => { }, s => Sent.Add(s), _ => Saves++, services);
        }

        public JsonElement Last(string type) => Sent.Select(s => JsonDocument.Parse(s).RootElement).Last(e => e.GetProperty("type").GetString() == type);

        public Task Send(string json) => Controller.HandleAsync(json);

        public void Dispose() => History.Dispose();
    }

    [Fact]
    public async Task 表示を切り替えると保存して状態に載る()
    {
        using var f = new Fixture(_dir, []);
        await f.Send("""{"type":"setView","view":"map"}""");
        await f.Send("""{"type":"setView","view":"radar"}""");
        Assert.Equal("map", f.Settings.View);
        Assert.Equal(1, f.Saves);
        Assert.Equal("map", f.Last("state").GetProperty("view").GetString());
    }

    [Fact]
    public async Task アプリ一覧の並べ方を決まった値のときだけ保存して状態に載る()
    {
        using var f = new Fixture(_dir, []);
        Assert.Equal("rate", f.Settings.AppSort);
        await f.Send("""{"type":"setAppSort","sort":"name"}""");
        await f.Send("""{"type":"setAppSort","sort":"color"}""");
        Assert.Equal("name", f.Settings.AppSort);
        Assert.Equal(1, f.Saves);
        Assert.Equal("name", f.Last("state").GetProperty("appSort").GetString());
    }

    [Fact]
    public async Task 地球の見た目と雲を決まった値のときだけ保存して状態に載る()
    {
        using var f = new Fixture(_dir, []);
        Assert.Equal(("real", "bundled"), (f.Settings.Earth, f.Settings.Clouds));
        await f.Send("""{"type":"setEarth","earth":"art"}""");
        await f.Send("""{"type":"setEarth","earth":"photo"}""");
        await f.Send("""{"type":"setClouds","clouds":"off"}""");
        await f.Send("""{"type":"setClouds","clouds":"storm"}""");
        Assert.Equal(("art", "off"), (f.Settings.Earth, f.Settings.Clouds));
        Assert.Equal(2, f.Saves);
        var state = f.Last("state");
        Assert.Equal(("art", "off"), (state.GetProperty("earth").GetString(), state.GetProperty("clouds").GetString()));
        Assert.Equal("雲の説明", state.GetProperty("cloudNote").GetString());
    }

    [Fact]
    public async Task 記録の期間を決まった値のときだけ変える()
    {
        using var f = new Fixture(_dir, []);
        await f.Send("""{"type":"setHistory","days":30}""");
        await f.Send("""{"type":"setHistory","days":5}""");
        Assert.Equal(30, f.Settings.HistoryDays);
        var h = f.Last("state").GetProperty("history");
        Assert.Equal(30, h.GetProperty("days").GetInt32());
        Assert.Equal("local", h.GetProperty("source").GetString());
    }

    [Fact]
    public async Task プロセスの情報はいまの相手のプロセスIDから調べて返す()
    {
        using var f = new Fixture(_dir, [Flow()]);
        await f.Send("""{"type":"procInfo","id":"chrome.exe|20.27.177.113"}""");
        var p = f.Last("procInfo");
        Assert.Equal("chrome.exe|20.27.177.113", p.GetProperty("id").GetString());
        Assert.Equal(4242, p.GetProperty("pid").GetInt32());
        Assert.Equal(@"C:\Program Files\Google\Chrome\chrome.exe", p.GetProperty("path").GetString());
        Assert.Equal("Google LLC", p.GetProperty("signer").GetString());
        Assert.Equal("signed", p.GetProperty("signature").GetString());
    }

    [Fact]
    public async Task 場所を開くは画面から渡された文字ではなく調べた場所を開く()
    {
        using var f = new Fixture(_dir, [Flow(), Flow("8.8.8.8", pid: 1)]);
        await f.Send("""{"type":"reveal","id":"chrome.exe|20.27.177.113","path":"C:\\evil.exe"}""");
        await f.Send("""{"type":"reveal","id":"chrome.exe|8.8.8.8"}""");
        await f.Send("""{"type":"reveal","id":"nope"}""");
        Assert.Equal([@"C:\Program Files\Google\Chrome\chrome.exe"], f.Revealed);
    }

    [Fact]
    public async Task いまの一覧をCSVで保存する()
    {
        using var f = new Fixture(_dir, [Flow()]);
        await f.Send("""{"type":"exportNow","format":"csv"}""");
        var (name, kind, bytes) = Assert.Single(f.Files);
        Assert.Equal(("packet-orbit-20261205-120100.csv", "csv"), (name, kind));
        Assert.Equal(new byte[] { 0xEF, 0xBB, 0xBF }, bytes[..3]);
        Assert.Contains("github.com", Encoding.UTF8.GetString(bytes));
        var saved = f.Last("saved");
        Assert.True(saved.GetProperty("ok").GetBoolean());
        Assert.Equal(@"C:\out\file", saved.GetProperty("path").GetString());
    }

    [Fact]
    public async Task いまの画面をPNGで保存し取りやめたら取りやめと返す()
    {
        using var f = new Fixture(_dir, []) { SaveResult = null };
        await f.Send("""{"type":"exportNow","format":"png"}""");
        Assert.Equal(("packet-orbit-20261205-120100.png", "png"), (f.Files[0].Name, f.Files[0].Kind));
        Assert.Equal(0x89, f.Files[0].Bytes[0]);
        var saved = f.Last("saved");
        Assert.False(saved.GetProperty("ok").GetBoolean());
        Assert.True(saved.GetProperty("cancelled").GetBoolean());
    }

    [Fact]
    public async Task タイムラインとある時刻の一覧と移り変わりを返す()
    {
        using var f = new Fixture(_dir, []);
        f.History.Insert([Row(T0, 1000), Row(T0.AddSeconds(10), 2000), Row(T0.AddSeconds(10), 30, "2.2.2.2")]);
        var ms = T0.ToUnixTimeMilliseconds();
        await f.Send($$"""{"type":"history","action":"timeline","from":{{ms}},"to":{{ms + 20000}},"bins":2}""");
        var tl = f.Last("timeline");
        Assert.Equal("local", tl.GetProperty("source").GetString());
        Assert.Equal(ms, tl.GetProperty("first").GetInt64());
        Assert.Equal(ms + 10000, tl.GetProperty("last").GetInt64());
        Assert.Equal(2030, tl.GetProperty("bins")[1].GetProperty("down").GetInt64());

        await f.Send($$"""{"type":"history","action":"at","t":{{ms + 15000}}}""");
        var at = f.Last("historyAt");
        Assert.Equal(ms + 10000, at.GetProperty("at").GetInt64());
        Assert.Equal(2, at.GetProperty("flows").GetArrayLength());
        Assert.Equal(200, at.GetProperty("flows")[0].GetProperty("down").GetDouble());
        Assert.Equal(203, at.GetProperty("totals").GetProperty("down").GetDouble());

        await f.Send($$"""{"type":"history","action":"series","id":"chrome.exe|1.1.1.1","from":{{ms}},"to":{{ms + 20000}}}""");
        var se = f.Last("series");
        Assert.Equal(2, se.GetProperty("points").GetArrayLength());
        Assert.Equal(200, se.GetProperty("points")[1].GetProperty("down").GetDouble());
    }

    [Fact]
    public async Task 期間の合計を相手ごとに返す()
    {
        using var f = new Fixture(_dir, []);
        f.History.Insert([Row(T0, 1000), Row(T0.AddSeconds(10), 2000), Row(T0.AddSeconds(10), 30, "2.2.2.2")]);
        var ms = T0.ToUnixTimeMilliseconds();
        await f.Send($$"""{"type":"history","action":"totals","from":{{ms}},"to":{{ms + 60000}},"key":"k1"}""");
        var m = f.Last("totals");
        Assert.Equal("k1", m.GetProperty("key").GetString());
        var flows = m.GetProperty("flows");
        Assert.Equal(2, flows.GetArrayLength());
        Assert.Equal("chrome|1.1.1.1", flows[0].GetProperty("id").GetString());
        Assert.Equal(3000, flows[0].GetProperty("totalDown").GetInt64());
        Assert.Equal(30, flows[1].GetProperty("totalDown").GetInt64());
    }

    [Fact]
    public async Task 書き出す行が多すぎるときは書き出さずに知らせる()
    {
        using var f = new Fixture(_dir, [], maxExportRows: 1);
        f.History.Insert([Row(T0, 1000), Row(T0.AddSeconds(10), 5)]);
        var ms = T0.ToUnixTimeMilliseconds();
        await f.Send($$"""{"type":"history","action":"export","format":"json","from":{{ms}},"to":{{ms + 60000}}}""");
        Assert.Empty(f.Files);
        Assert.Contains("期間を短く", f.Last("notice").GetProperty("message").GetString());
    }

    [Fact]
    public async Task 閉じた記録への問い合わせは例外にしない()
    {
        using var f = new Fixture(_dir, []);
        f.History.Insert([Row(T0, 1000)]);
        f.History.Dispose();
        f.Controller.SendState();
        var ms = T0.ToUnixTimeMilliseconds();
        await f.Send($$"""{"type":"history","action":"timeline","from":{{ms}},"to":{{ms + 60000}},"bins":6}""");
        Assert.Equal(6, f.Last("timeline").GetProperty("bins").GetArrayLength());
    }

    [Fact]
    public async Task 記録の期間を選んでJSONで書き出すと読み込める形になる()
    {
        using var f = new Fixture(_dir, []);
        f.History.Insert([Row(T0, 1000), Row(T0.AddHours(2), 5)]);
        var ms = T0.ToUnixTimeMilliseconds();
        await f.Send($$"""{"type":"history","action":"export","format":"json","from":{{ms}},"to":{{ms + 60000}}}""");
        var (name, kind, bytes) = Assert.Single(f.Files);
        Assert.Equal(("packet-orbit-history-20261205-1201.json", "json"), (name, kind));
        Assert.Equal(1000, Assert.Single(HistoryFile.Read(new MemoryStream(bytes))).Down);
    }

    [Fact]
    public async Task 記録をCSVで書き出す()
    {
        using var f = new Fixture(_dir, []);
        f.History.Insert([Row(T0, 1000)]);
        var ms = T0.ToUnixTimeMilliseconds();
        await f.Send($$"""{"type":"history","action":"export","format":"csv","from":{{ms}},"to":{{ms + 60000}}}""");
        var text = Encoding.UTF8.GetString(f.Files[0].Bytes);
        Assert.Contains("受信（B）", text);
        Assert.Contains("one.one.one.one", text);
    }

    [Fact]
    public async Task 読み込んだ記録を再生し閉じると手元の記録に戻る()
    {
        var file = Path.Combine(_dir, "other.json");
        File.WriteAllText(file, HistoryFile.ToJson([Row(T0.AddDays(-3), 777, "9.9.9.9")], T0));
        using var f = new Fixture(_dir, []) { Pick = file };
        f.History.Insert([Row(T0, 1)]);
        await f.Send("""{"type":"history","action":"import"}""");
        var h = f.Last("state").GetProperty("history");
        Assert.Equal("file", h.GetProperty("source").GetString());
        Assert.Equal("other.json", h.GetProperty("fileName").GetString());
        await f.Send($$"""{"type":"history","action":"at","t":{{T0.AddDays(-3).ToUnixTimeMilliseconds()}}}""");
        Assert.Equal("9.9.9.9", f.Last("historyAt").GetProperty("flows")[0].GetProperty("ip").GetString());

        await f.Send("""{"type":"history","action":"close"}""");
        Assert.Equal("local", f.Last("state").GetProperty("history").GetProperty("source").GetString());
        await f.Send($$"""{"type":"history","action":"at","t":{{T0.ToUnixTimeMilliseconds()}}}""");
        Assert.Equal("1.1.1.1", f.Last("historyAt").GetProperty("flows")[0].GetProperty("ip").GetString());
    }

    [Fact]
    public async Task 形式の違うファイルを読み込むと理由を知らせて手元の記録のまま()
    {
        var file = Path.Combine(_dir, "bad.json");
        File.WriteAllText(file, """{"format":"nope"}""");
        using var f = new Fixture(_dir, []) { Pick = file };
        await f.Send("""{"type":"history","action":"import"}""");
        Assert.Contains("packet-orbit の記録ファイルではありません", f.Last("notice").GetProperty("message").GetString());
        await f.Send("""{"type":"ready"}""");
        Assert.Equal("local", f.Last("state").GetProperty("history").GetProperty("source").GetString());
    }

    [Fact]
    public async Task 記録をすべて消す()
    {
        using var f = new Fixture(_dir, []);
        f.History.Insert([Row(T0, 1)]);
        await f.Send("""{"type":"history","action":"clear"}""");
        Assert.Null(f.History.Extent());
        Assert.Equal("state", JsonDocument.Parse(f.Sent[^1]).RootElement.GetProperty("type").GetString());
    }

    [Theory]
    [InlineData("""{"type":"history","action":"timeline","from":"x","to":1,"bins":2}""")]
    [InlineData("""{"type":"history","action":"at"}""")]
    [InlineData("""{"type":"history","action":"export","format":"exe","from":0,"to":1}""")]
    [InlineData("""{"type":"procInfo"}""")]
    public async Task おかしな値のメッセージは無視する(string json)
    {
        using var f = new Fixture(_dir, [Flow()]);
        await f.Send(json);
        Assert.Empty(f.Files);
        Assert.DoesNotContain(f.Sent, s => s.Contains("\"timeline\"") || s.Contains("\"historyAt\"") || s.Contains("\"procInfo\""));
    }
}
