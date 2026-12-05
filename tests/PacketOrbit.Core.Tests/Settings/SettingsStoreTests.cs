using System.Text;
using PacketOrbit.Core.Settings;

namespace PacketOrbit.Core.Tests.Settings;

public sealed class SettingsStoreTests : IDisposable
{
    private readonly string _dir = Directory.CreateTempSubdirectory("po-settings-").FullName;
    private string PathOf => System.IO.Path.Combine(_dir, "settings.json");

    public void Dispose() => Directory.Delete(_dir, true);

    [Fact]
    public void 保存して読み込むと同じ値に戻る()
    {
        var store = new SettingsStore(PathOf);
        var s = new AppSettings
        {
            OriginId = "osaka",
            Theme = "light",
            Window = new WindowPlacement(10, 20, 1200, 800, true),
            GeoUpdated = new DateOnly(2026, 12, 1),
            GeoDeclined = true,
        };
        store.Save(s);
        var loaded = store.Load();
        Assert.Equal("osaka", loaded.OriginId);
        Assert.Equal("light", loaded.Theme);
        Assert.Equal(new WindowPlacement(10, 20, 1200, 800, true), loaded.Window);
        Assert.Equal(new DateOnly(2026, 12, 1), loaded.GeoUpdated);
        Assert.True(loaded.GeoDeclined);
        Assert.Equal(2, loaded.SchemaVersion);
    }

    [Fact]
    public void ファイルが無ければ既定値()
    {
        var s = new SettingsStore(PathOf).Load();
        Assert.Null(s.OriginId);
        Assert.Equal("system", s.Theme);
        Assert.Null(s.Window);
    }

    [Theory]
    [InlineData("")]
    [InlineData("{ broken")]
    [InlineData("[1,2,3]")]
    [InlineData("null")]
    public void 空や壊れたファイルでも既定値で動く(string content)
    {
        File.WriteAllText(PathOf, content);
        Assert.Equal("system", new SettingsStore(PathOf).Load().Theme);
    }

    [Fact]
    public void BOMつきのファイルも読める()
    {
        File.WriteAllText(PathOf, "{\"schemaVersion\":1,\"originId\":\"tokyo\"}", new UTF8Encoding(true));
        Assert.Equal("tokyo", new SettingsStore(PathOf).Load().OriginId);
    }

    [Fact]
    public void 範囲外や型の違う値は既定値で補う()
    {
        File.WriteAllText(PathOf, "{\"schemaVersion\":1,\"originId\":123,\"theme\":\"purple\",\"window\":{\"left\":0,\"top\":0,\"width\":100,\"height\":50,\"maximized\":false},\"geoUpdated\":\"not-a-date\"}");
        var s = new SettingsStore(PathOf).Load();
        Assert.Null(s.OriginId);
        Assert.Equal("system", s.Theme);
        Assert.Null(s.Window);
        Assert.Null(s.GeoUpdated);
    }

    [Fact]
    public void 保存は一時ファイルを残さずフォルダも作る()
    {
        var nested = System.IO.Path.Combine(_dir, "a", "b", "settings.json");
        new SettingsStore(nested).Save(new AppSettings { OriginId = "tokyo" });
        Assert.True(File.Exists(nested));
        Assert.Single(Directory.GetFiles(System.IO.Path.GetDirectoryName(nested)!));
    }

    [Fact]
    public void 上書き保存しても前の内容は残らない()
    {
        var store = new SettingsStore(PathOf);
        store.Save(new AppSettings { OriginId = "tokyo" });
        store.Save(new AppSettings { OriginId = "naha" });
        Assert.Equal("naha", store.Load().OriginId);
    }

    [Fact]
    public void 記録の期間と表示を保存して読み込める()
    {
        var store = new SettingsStore(PathOf);
        store.Save(new AppSettings { HistoryDays = 30, View = "flow", AppSort = "count" });
        var s = store.Load();
        Assert.Equal((30, "flow", "count"), (s.HistoryDays, s.View, s.AppSort));
        Assert.Equal(2, s.SchemaVersion);
    }

    [Fact]
    public void 地球の見た目と雲を保存して読み込める()
    {
        var store = new SettingsStore(PathOf);
        store.Save(new AppSettings { Earth = "art", Clouds = "live" });
        var s = store.Load();
        Assert.Equal(("art", "live"), (s.Earth, s.Clouds));
    }

    [Theory]
    [InlineData("""{"schemaVersion":2,"theme":"dark"}""")]
    [InlineData("""{"earth":"photo","clouds":"storm"}""")]
    [InlineData("""{"earth":1,"clouds":true}""")]
    public void 地球の見た目と雲が無いか決まった値以外なら写実と同梱の雲にする(string json)
    {
        File.WriteAllText(PathOf, json);
        var s = new SettingsStore(PathOf).Load();
        Assert.Equal(("real", "bundled"), (s.Earth, s.Clouds));
    }

    [Fact]
    public void 版1の設定ファイルは記録7日と地球儀の表示で読む()
    {
        File.WriteAllText(PathOf, """{"schemaVersion":1,"originId":"tokyo","theme":"dark"}""");
        var s = new SettingsStore(PathOf).Load();
        Assert.Equal((7, "globe", "tokyo", "rate"), (s.HistoryDays, s.View, s.OriginId, s.AppSort));
    }

    [Theory]
    [InlineData("""{"historyDays":3,"view":"radar","appSort":"color"}""")]
    [InlineData("""{"historyDays":"7","view":5,"appSort":1}""")]
    public void 決まった値以外の記録の期間と表示は既定値にする(string json)
    {
        File.WriteAllText(PathOf, json);
        var s = new SettingsStore(PathOf).Load();
        Assert.Equal((7, "globe", "rate"), (s.HistoryDays, s.View, s.AppSort));
    }

    [Fact]
    public void 言語と更新の確認と知らせない版を保存して読み込める()
    {
        var store = new SettingsStore(PathOf);
        store.Save(new AppSettings { Language = "en", CheckUpdates = false, SkippedVersion = "1.3.1" });
        var s = store.Load();
        Assert.Equal(("en", false, "1.3.1"), (s.Language, s.CheckUpdates, s.SkippedVersion));
    }

    [Theory]
    [InlineData("""{"schemaVersion":2,"theme":"dark"}""")]
    [InlineData("""{"language":"fr","checkUpdates":"no","skippedVersion":"latest"}""")]
    [InlineData("""{"language":1,"checkUpdates":1,"skippedVersion":13}""")]
    public void 言語と更新の確認が無いか決まった値以外なら自動と確かめるにする(string json)
    {
        File.WriteAllText(PathOf, json);
        var s = new SettingsStore(PathOf).Load();
        Assert.Equal(("auto", true, (string?)null), (s.Language, s.CheckUpdates, s.SkippedVersion));
    }
}
