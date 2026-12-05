using PacketOrbit.Core.Settings;

namespace PacketOrbit.Core.Tests.Settings;

public class CitiesTests
{
    [Fact]
    public void IDは重複しない()
    {
        var ids = Cities.All.Select(c => c.Id).ToList();
        Assert.Equal(ids.Count, ids.Distinct().Count());
    }

    [Fact]
    public void 緯度と経度は範囲内()
    {
        Assert.All(Cities.All, c =>
        {
            Assert.InRange(c.Lat, -90, 90);
            Assert.InRange(c.Lon, -180, 180);
        });
    }

    [Fact]
    public void 日本の47都道府県の県庁所在地がそろう()
    {
        var prefs = Cities.All.Where(c => c.Country == "日本" && c.Region is not null).Select(c => c.Region).Distinct().Count();
        Assert.Equal(47, prefs);
    }

    [Theory]
    [InlineData("tokyo", 35.69, 139.69)]
    [InlineData("sapporo", 43.06, 141.35)]
    [InlineData("naha", 26.21, 127.68)]
    [InlineData("london", 51.51, -0.13)]
    [InlineData("sydney", -33.87, 151.21)]
    public void 主な都市の位置が地図の値と合う(string id, double lat, double lon)
    {
        var c = Cities.Find(id);
        Assert.NotNull(c);
        Assert.Equal(lat, c!.Lat, 1);
        Assert.Equal(lon, c.Lon, 1);
    }

    [Fact]
    public void 知らないIDはnull()
    {
        Assert.Null(Cities.Find("atlantis"));
        Assert.Null(Cities.Find(null));
    }

    [Fact]
    public void どの都市にも英語の名前と国があり_日本の都市は都道府県も英語で持つ()
    {
        var japanese = new System.Text.RegularExpressions.Regex("[぀-ヿ㐀-鿿]");
        foreach (var c in Cities.All)
        {
            Assert.False(string.IsNullOrWhiteSpace(c.NameEn), c.Id);
            Assert.False(string.IsNullOrWhiteSpace(c.CountryEn), c.Id);
            Assert.False(japanese.IsMatch(c.NameEn! + c.CountryEn + c.RegionEn), c.Id);
            Assert.Equal(c.Region is null, c.RegionEn is null);
        }
        var tokyo = Cities.Find("tokyo")!;
        Assert.Equal(("Tokyo", "Japan", "Tokyo"), (tokyo.NameEn, tokyo.CountryEn, tokyo.RegionEn));
    }

    [Fact]
    public void 状態の都市の一覧に英語の名前も入る()
    {
        var sent = new List<string>();
        var c = new PacketOrbit.Core.App.HostController(new AppSettings(), "1.3.0", () => new PacketOrbit.Core.Bridge.GeoStatusDto("ready", null, null, null), () => { }, _ => { }, sent.Add, _ => { });
        c.Handle("""{"type":"ready"}""");
        var city = System.Text.Json.JsonDocument.Parse(sent.Last()).RootElement.GetProperty("cities").EnumerateArray().First(e => e.GetProperty("id").GetString() == "sapporo");
        Assert.Equal(("Sapporo", "Japan", "Hokkaido"), (city.GetProperty("nameEn").GetString(), city.GetProperty("countryEn").GetString(), city.GetProperty("regionEn").GetString()));
    }
}
