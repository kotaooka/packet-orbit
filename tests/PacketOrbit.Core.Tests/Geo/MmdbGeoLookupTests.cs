using System.Net;
using PacketOrbit.Core.Geo;

namespace PacketOrbit.Core.Tests.Geo;

public class MmdbGeoLookupTests
{
    private static Dictionary<string, object> Names(params (string Lang, string Name)[] names) =>
        new() { ["names"] = names.ToDictionary(n => n.Lang, n => (object)n.Name) };

    private static Dictionary<string, object> Record() => new()
    {
        ["city"] = Names(("en", "Mountain View")),
        ["country"] = new Dictionary<string, object>
        {
            ["iso_code"] = "US",
            ["names"] = new Dictionary<string, object> { ["en"] = "United States", ["ja"] = "アメリカ合衆国" },
        },
        ["location"] = new Dictionary<string, object> { ["latitude"] = 37.422, ["longitude"] = -122.085 },
        ["subdivisions"] = new List<object> { Names(("en", "California")) },
    };

    [Fact]
    public void 国名は日本語を優先し都市と地域は英語で取り出す()
    {
        var geo = MmdbGeoLookup.FromRecord(Record());
        Assert.Equal("US", geo.CountryCode);
        Assert.Equal("アメリカ合衆国", geo.Country);
        Assert.Equal("Mountain View", geo.City);
        Assert.Equal("California", geo.Region);
        Assert.Equal(37.422, geo.Lat);
        Assert.Equal(-122.085, geo.Lon);
        Assert.True(geo.HasLocation);
    }

    [Fact]
    public void 日本語の名前が無ければ英語を使う()
    {
        var rec = Record();
        ((Dictionary<string, object>)((Dictionary<string, object>)rec["country"])["names"]).Remove("ja");
        Assert.Equal("United States", MmdbGeoLookup.FromRecord(rec).Country);
    }

    [Fact]
    public void 位置の無い記録は場所不明になる()
    {
        var rec = Record();
        rec.Remove("location");
        var geo = MmdbGeoLookup.FromRecord(rec);
        Assert.False(geo.HasLocation);
        Assert.Equal("アメリカ合衆国", geo.Country);
    }

    [Fact]
    public void 記録が無ければ場所不明()
    {
        Assert.Same(GeoInfo.Unknown, MmdbGeoLookup.FromRecord(null));
        Assert.Equal("場所不明", GeoInfo.Unknown.Country);
    }

    [Fact]
    public void ファイルが無いフォルダでは例外にならず場所不明を返す()
    {
        var dir = Directory.CreateTempSubdirectory("po-geo-").FullName;
        try
        {
            using var geo = new MmdbGeoLookup(dir);
            Assert.False(geo.IsReady);
            Assert.Same(GeoInfo.Unknown, geo.Lookup(IPAddress.Parse("8.8.8.8")));
        }
        finally { Directory.Delete(dir, true); }
    }

    [Fact]
    public void 壊れたファイルでも例外にならず場所不明を返す()
    {
        var dir = Directory.CreateTempSubdirectory("po-geo-").FullName;
        try
        {
            File.WriteAllText(Path.Combine(dir, "dbip-city-lite-2026-12.mmdb"), "broken");
            using var geo = new MmdbGeoLookup(dir);
            Assert.False(geo.IsReady);
            Assert.Same(GeoInfo.Unknown, geo.Lookup(IPAddress.Parse("8.8.8.8")));
        }
        finally { Directory.Delete(dir, true); }
    }

    [Fact]
    public void 同じフォルダに複数あれば新しい月のファイルを選ぶ()
    {
        var picked = MmdbGeoLookup.PickNewest(["dbip-city-lite-2026-10.mmdb", "dbip-city-lite-2026-12.mmdb", "dbip-city-lite-2026-11.mmdb", "other.txt"]);
        Assert.Equal("dbip-city-lite-2026-12.mmdb", picked);
    }

    [SkippableFact]
    public void 実際のDBIPのファイルで既知のアドレスの国が合う()
    {
        var dir = Environment.GetEnvironmentVariable("PACKET_ORBIT_TEST_GEO_DIR");
        Skip.If(string.IsNullOrEmpty(dir), "PACKET_ORBIT_TEST_GEO_DIR が無いので飛ばす");
        using var geo = new MmdbGeoLookup(dir!);
        Assert.True(geo.IsReady);
        Assert.Equal("US", geo.Lookup(IPAddress.Parse("8.8.8.8")).CountryCode);
        var jp = geo.Lookup(IPAddress.Parse("133.242.0.3"));
        Assert.Equal("JP", jp.CountryCode);
        Assert.Equal("日本", jp.Country);
        Assert.InRange(jp.Lat!.Value, 34, 37);
    }

    [SkippableFact]
    public void 実際のファイルを_Unload_してから同じ名前で置き換えて読み直せる()
    {
        var src = Environment.GetEnvironmentVariable("PACKET_ORBIT_TEST_GEO_DIR");
        Skip.If(string.IsNullOrEmpty(src), "PACKET_ORBIT_TEST_GEO_DIR が無いので飛ばす");
        var file = MmdbGeoLookup.PickNewest(Directory.EnumerateFiles(src).Select(Path.GetFileName).OfType<string>());
        Skip.If(file is null, "mmdb が無いので飛ばす");
        var dir = Path.Combine(Path.GetTempPath(), "po-mmdb-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        try
        {
            var target = Path.Combine(dir, file);
            File.Copy(Path.Combine(src, file), target);
            File.Copy(target, target + ".part");
            using var lookup = new MmdbGeoLookup(dir);
            lookup.Reload();
            Assert.True(lookup.IsReady);
            lookup.Unload();
            File.Move(target + ".part", target, overwrite: true);
            lookup.Reload();
            Assert.True(lookup.Lookup(IPAddress.Parse("1.1.1.1")).Country.Length > 0);
        }
        finally
        {
            try { Directory.Delete(dir, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
        }
    }
}
