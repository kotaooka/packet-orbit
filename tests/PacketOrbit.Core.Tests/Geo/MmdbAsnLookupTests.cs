using System.Net;
using PacketOrbit.Core.Geo;

namespace PacketOrbit.Core.Tests.Geo;

public class MmdbAsnLookupTests
{
    [Fact]
    public void 記録から運営元の番号と名前を取り出す()
    {
        var info = MmdbAsnLookup.FromRecord(new Dictionary<string, object> { ["autonomous_system_number"] = 15169L, ["autonomous_system_organization"] = "Google LLC" });
        Assert.Equal(new AsnInfo(15169, "Google LLC"), info);
    }

    [Fact]
    public void 番号の型が違っても取り出せる()
    {
        Assert.Equal(13335, MmdbAsnLookup.FromRecord(new Dictionary<string, object> { ["autonomous_system_number"] = 13335u, ["autonomous_system_organization"] = "Cloudflare, Inc." })!.Number);
    }

    [Fact]
    public void 記録が無いか名前が無ければ無し()
    {
        Assert.Null(MmdbAsnLookup.FromRecord(null));
        Assert.Null(MmdbAsnLookup.FromRecord(new Dictionary<string, object> { ["autonomous_system_number"] = 1L }));
    }

    [Fact]
    public void ファイルが無いか壊れていれば例外にならず無しを返す()
    {
        var dir = Directory.CreateTempSubdirectory("po-asn-").FullName;
        try
        {
            using (var none = new MmdbAsnLookup(dir))
            {
                Assert.False(none.IsReady);
                Assert.Null(none.Lookup(IPAddress.Parse("8.8.8.8")));
            }
            File.WriteAllText(Path.Combine(dir, "dbip-asn-lite-2026-12.mmdb"), "broken");
            using var broken = new MmdbAsnLookup(dir);
            Assert.False(broken.IsReady);
            Assert.Null(broken.Lookup(IPAddress.Parse("8.8.8.8")));
        }
        finally { Directory.Delete(dir, true); }
    }

    [Fact]
    public void 同じフォルダの都市のファイルは使わず新しい月のASNのファイルを選ぶ()
    {
        Assert.Equal("dbip-asn-lite-2026-12.mmdb", MmdbAsnLookup.PickNewest(["dbip-city-lite-2027-01.mmdb", "dbip-asn-lite-2026-11.mmdb", "dbip-asn-lite-2026-12.mmdb"]));
    }

    [SkippableFact]
    public void 実際のDBIPのファイルで既知のアドレスの運営元が合う()
    {
        var dir = Environment.GetEnvironmentVariable("PACKET_ORBIT_TEST_GEO_DIR");
        Skip.If(string.IsNullOrEmpty(dir) || !Directory.EnumerateFiles(dir, "dbip-asn-lite-*.mmdb").Any(), "ASN の mmdb が無いので飛ばす");
        using var asn = new MmdbAsnLookup(dir!);
        Assert.Equal(new AsnInfo(15169, "Google LLC"), asn.Lookup(IPAddress.Parse("8.8.8.8")));
        Assert.Equal(13335, asn.Lookup(IPAddress.Parse("1.1.1.1"))!.Number);
    }
}
