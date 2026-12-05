using System.Globalization;
using System.Text.Json;
using PacketOrbit.Core.App;
using PacketOrbit.Core.Bridge;
using PacketOrbit.Core.Settings;
using PacketOrbit.Core.Update;

namespace PacketOrbit.Core.Tests;

public class HostControllerLanguageTests
{
    private sealed class Fixture
    {
        public AppSettings Settings { get; } = new();
        public List<string> Sent { get; } = [];
        public int Saves { get; private set; }
        public int Checks { get; private set; }
        public Func<UpdateResult> Result { get; set; } = () => new UpdateResult("latest", "1.3.0");
        public List<string> LanguageEvents { get; } = [];
        public string? Pick { get; set; }
        public HostController Controller { get; }

        public Fixture(string culture = "ja-JP", bool withChecker = true)
        {
            var services = new HostServices
            {
                UiCulture = new CultureInfo(culture),
                CheckUpdate = withChecker ? _ => { Checks++; return Task.FromResult(Result()); } : null,
                PickHistoryFile = () => Pick,
            };
            Controller = new HostController(Settings, "1.3.0", () => new GeoStatusDto("ready", null, null, null), () => { }, _ => { }, s => Sent.Add(s), _ => Saves++, services);
            Controller.LanguageChanged += LanguageEvents.Add;
        }

        public Task Send(string json) => Controller.HandleAsync(json);

        public JsonElement Last(string type) => Sent.Select(s => JsonDocument.Parse(s).RootElement).Last(e => e.GetProperty("type").GetString() == type);
    }

    [Theory]
    [InlineData("ja-JP", "ja")]
    [InlineData("en-US", "en")]
    [InlineData("fr-FR", "en")]
    public async Task 状態に言語の設定と実際に使う言語を出す(string culture, string lang)
    {
        var f = new Fixture(culture);
        await f.Send("""{"type":"ready"}""");
        var s = f.Last("state");
        Assert.Equal("auto", s.GetProperty("language").GetString());
        Assert.Equal(lang, s.GetProperty("lang").GetString());
        Assert.Equal(lang, f.Controller.Language);
    }

    [Fact]
    public async Task 言語を切り替えると保存して状態を送り直す()
    {
        var f = new Fixture("ja-JP");
        await f.Send("""{"type":"setLanguage","language":"en"}""");
        Assert.Equal("en", f.Settings.Language);
        Assert.Equal(1, f.Saves);
        Assert.Equal("en", f.Last("state").GetProperty("lang").GetString());
        Assert.Equal(["en"], f.LanguageEvents);
        await f.Send("""{"type":"setLanguage","language":"auto"}""");
        Assert.Equal("ja", f.Last("state").GetProperty("lang").GetString());
    }

    [Theory]
    [InlineData("""{"type":"setLanguage","language":"fr"}""")]
    [InlineData("""{"type":"setLanguage","language":1}""")]
    [InlineData("""{"type":"setLanguage"}""")]
    public async Task 決まった値以外の言語は無視する(string json)
    {
        var f = new Fixture();
        await f.Send(json);
        Assert.Equal(("auto", 0), (f.Settings.Language, f.Saves));
    }

    [Fact]
    public async Task 英語のときは通知も英語にする()
    {
        var file = Path.Combine(Path.GetTempPath(), $"po-lang-{Guid.NewGuid():N}.json");
        File.WriteAllText(file, """{"format":"nope"}""");
        try
        {
            var f = new Fixture("ja-JP") { Pick = file };
            f.Settings.Language = "en";
            await f.Send("""{"type":"history","action":"import"}""");
            Assert.Equal("This is not a packet-orbit record file.", f.Last("notice").GetProperty("message").GetString());
        }
        finally { File.Delete(file); }
    }

    [Fact]
    public async Task 起動時に一度だけ更新を確かめ新しい版を状態に出す()
    {
        var f = new Fixture { Result = () => new UpdateResult("available", "1.3.1", "https://github.com/kotaooka/packet-orbit/releases/tag/v1.3.1") };
        await f.Send("""{"type":"ready"}""");
        await f.Controller.UpdateCheck;
        await f.Send("""{"type":"ready"}""");
        await f.Controller.UpdateCheck;
        Assert.Equal(1, f.Checks);
        var u = f.Last("state").GetProperty("update");
        Assert.Equal(("available", "1.3.1", "https://github.com/kotaooka/packet-orbit/releases/tag/v1.3.1"), (u.GetProperty("status").GetString(), u.GetProperty("version").GetString(), u.GetProperty("url").GetString()));
        Assert.True(f.Last("state").GetProperty("checkUpdates").GetBoolean());
    }

    [Fact]
    public async Task 起動時の確認を切っていれば起動時には確かめない()
    {
        var f = new Fixture();
        f.Settings.CheckUpdates = false;
        await f.Send("""{"type":"ready"}""");
        await f.Controller.UpdateCheck;
        Assert.Equal(0, f.Checks);
        Assert.Equal(JsonValueKind.Null, f.Last("state").GetProperty("update").ValueKind);
    }

    [Theory]
    [InlineData("latest")]
    [InlineData("error")]
    public async Task 起動時の確認で新しい版が無いか失敗したときは何も出さない(string status)
    {
        var f = new Fixture { Result = () => new UpdateResult(status, Error: status == "error" ? "offline" : null) };
        await f.Send("""{"type":"ready"}""");
        await f.Controller.UpdateCheck;
        Assert.Equal(1, f.Checks);
        Assert.Equal(JsonValueKind.Null, f.Last("state").GetProperty("update").ValueKind);
    }

    [Fact]
    public async Task 手動の確認は切っていても確かめ結果と理由を出す()
    {
        var f = new Fixture("en-US") { Result = () => new UpdateResult("error", Error: "http", Code: 403) };
        f.Settings.CheckUpdates = false;
        await f.Send("""{"type":"checkUpdate"}""");
        await f.Controller.UpdateCheck;
        var u = f.Last("state").GetProperty("update");
        Assert.Equal(("error", "The server responded with an error (403)."), (u.GetProperty("status").GetString(), u.GetProperty("reason").GetString()));
        Assert.Contains(f.Sent.Select(s => JsonDocument.Parse(s).RootElement).Where(e => e.GetProperty("type").GetString() == "state"),
            e => e.GetProperty("update").ValueKind == JsonValueKind.Object && e.GetProperty("update").GetProperty("status").GetString() == "checking");
        f.Result = () => new UpdateResult("latest", "1.3.0");
        await f.Send("""{"type":"checkUpdate"}""");
        await f.Controller.UpdateCheck;
        Assert.Equal("latest", f.Last("state").GetProperty("update").GetProperty("status").GetString());
    }

    [Fact]
    public async Task 知らせを閉じた版を保存する()
    {
        var f = new Fixture();
        await f.Send("""{"type":"skipUpdate","version":"1.3.1"}""");
        Assert.Equal("1.3.1", f.Settings.SkippedVersion);
        Assert.Equal("1.3.1", f.Last("state").GetProperty("skippedVersion").GetString());
        await f.Send("""{"type":"skipUpdate","version":"latest"}""");
        Assert.Equal("1.3.1", f.Settings.SkippedVersion);
    }

    [Fact]
    public async Task 起動時の確認を切り替えて保存する()
    {
        var f = new Fixture();
        await f.Send("""{"type":"setCheckUpdates","on":false}""");
        Assert.False(f.Settings.CheckUpdates);
        Assert.False(f.Last("state").GetProperty("checkUpdates").GetBoolean());
        await f.Send("""{"type":"setCheckUpdates","on":"yes"}""");
        Assert.False(f.Settings.CheckUpdates);
    }

    [Fact]
    public async Task 確かめる仕組みが無ければ手動の確認は失敗を出す()
    {
        var f = new Fixture(withChecker: false);
        await f.Send("""{"type":"checkUpdate"}""");
        await f.Controller.UpdateCheck;
        Assert.Equal(JsonValueKind.Null, f.Last("state").GetProperty("update").ValueKind);
    }
}
