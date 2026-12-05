using PacketOrbit.Core.Text;
using System.IO.Compression;
using System.Net;
using System.Text;
using Microsoft.Extensions.Time.Testing;
using PacketOrbit.Core.Geo;

namespace PacketOrbit.Core.Tests.Geo;

public sealed class GeoDbUpdaterTests : IDisposable
{
    private readonly string _dir = Directory.CreateTempSubdirectory("po-geodl-").FullName;
    private readonly FakeTimeProvider _time = new(new DateTimeOffset(2026, 12, 4, 3, 0, 0, TimeSpan.Zero));

    public void Dispose() => Directory.Delete(_dir, true);

    private static byte[] Gzip(byte[] data)
    {
        using var ms = new MemoryStream();
        using (var gz = new GZipStream(ms, CompressionLevel.Fastest)) gz.Write(data);
        return ms.ToArray();
    }

    private static byte[] FakeMmdb() => [.. Encoding.ASCII.GetBytes(new string('x', 5000)), .. GeoDbUpdater.MetadataMarker, .. Encoding.ASCII.GetBytes("meta")];

    private sealed class FakeHandler(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
    {
        public List<string> Urls { get; } = [];
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Urls.Add(request.RequestUri!.ToString());
            return Task.FromResult(respond(request));
        }
    }

    [Fact]
    public void 取得先は月ごとの公開ファイル()
    {
        Assert.Equal("https://download.db-ip.com/free/dbip-city-lite-2026-12.mmdb.gz", GeoDbUpdater.UrlFor(2026, 12).ToString());
        Assert.Equal("https://download.db-ip.com/free/dbip-city-lite-2027-01.mmdb.gz", GeoDbUpdater.UrlFor(2027, 1).ToString());
    }

    [Fact]
    public void 運営元のデータの取得先はASNの公開ファイル()
    {
        Assert.Equal("https://download.db-ip.com/free/dbip-asn-lite-2026-12.mmdb.gz", GeoDbUpdater.UrlFor(GeoDbKind.Asn, 2026, 12).ToString());
        Assert.Equal("https://download.db-ip.com/free/dbip-city-lite-2026-12.mmdb.gz", GeoDbUpdater.UrlFor(GeoDbKind.City, 2026, 12).ToString());
    }

    [Fact]
    public async Task 運営元のデータは月の名前のASNのファイルとして置く()
    {
        var handler = new FakeHandler(_ => new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(Gzip(FakeMmdb())) });
        var updater = new GeoDbUpdater(new HttpClient(handler), _dir, _time, GeoDbKind.Asn);
        var path = await updater.DownloadAsync(null, CancellationToken.None);
        Assert.Equal(Path.Combine(_dir, "dbip-asn-lite-2026-12.mmdb"), path);
        Assert.Equal("https://download.db-ip.com/free/dbip-asn-lite-2026-12.mmdb.gz", Assert.Single(handler.Urls));
    }

    [Fact]
    public void 古いファイルを消すときは同じ種類のファイルだけを消す()
    {
        foreach (var n in new[] { "dbip-city-lite-2026-11.mmdb", "dbip-city-lite-2026-12.mmdb", "dbip-asn-lite-2026-11.mmdb", "dbip-asn-lite-2026-12.mmdb" })
            File.WriteAllText(Path.Combine(_dir, n), "x");
        GeoDbUpdater.CleanupOld(_dir, Path.Combine(_dir, "dbip-asn-lite-2026-12.mmdb"), GeoDbKind.Asn);
        Assert.Equal(new[] { "dbip-asn-lite-2026-12.mmdb", "dbip-city-lite-2026-11.mmdb", "dbip-city-lite-2026-12.mmdb" },
            Directory.GetFiles(_dir).Select(Path.GetFileName).Order().ToArray());
    }

    [Theory]
    [InlineData(null, true)]
    [InlineData("2026-11-04", true)]
    [InlineData("2026-11-05", false)]
    [InlineData("2026-12-04", false)]
    public void 前回から30日たったら更新が要る(string? last, bool expected)
    {
        DateOnly? d = last is null ? null : DateOnly.Parse(last);
        Assert.Equal(expected, GeoDbUpdater.NeedsUpdate(d, new DateOnly(2026, 12, 4)));
    }

    [Fact]
    public async Task 今月のファイルを取得して展開し月の名前で置く()
    {
        var body = FakeMmdb();
        var handler = new FakeHandler(_ => new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(Gzip(body)) });
        var updater = new GeoDbUpdater(new HttpClient(handler), _dir, _time);
        var progress = new List<double>();
        var path = await updater.DownloadAsync(new SyncProgress(progress.Add), CancellationToken.None);
        Assert.Equal(System.IO.Path.Combine(_dir, "dbip-city-lite-2026-12.mmdb"), path);
        Assert.Equal(body, File.ReadAllBytes(path));
        Assert.Equal(["https://download.db-ip.com/free/dbip-city-lite-2026-12.mmdb.gz"], handler.Urls);
        Assert.Single(Directory.GetFiles(_dir));
        Assert.Equal(1.0, progress.Last());
    }

    [Fact]
    public async Task 今月の分がまだ無ければ先月の分を取る()
    {
        var handler = new FakeHandler(r => r.RequestUri!.ToString().Contains("2026-12")
            ? new HttpResponseMessage(HttpStatusCode.NotFound)
            : new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(Gzip(FakeMmdb())) });
        var path = await new GeoDbUpdater(new HttpClient(handler), _dir, _time).DownloadAsync(null, CancellationToken.None);
        Assert.EndsWith("dbip-city-lite-2026-11.mmdb", path);
    }

    [Fact]
    public async Task 失敗しても前のファイルを残し途中のファイルも残さない()
    {
        var old = System.IO.Path.Combine(_dir, "dbip-city-lite-2026-11.mmdb");
        File.WriteAllText(old, "old");
        var handler = new FakeHandler(_ => new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(Gzip(Encoding.ASCII.GetBytes("not a database"))) });
        await Assert.ThrowsAsync<TextException>(() => new GeoDbUpdater(new HttpClient(handler), _dir, _time).DownloadAsync(null, CancellationToken.None));
        Assert.Equal(["dbip-city-lite-2026-11.mmdb"], Directory.GetFiles(_dir).Select(System.IO.Path.GetFileName));
        Assert.Equal("old", File.ReadAllText(old));
    }

    [Fact]
    public async Task 通信のエラーは例外で知らせる()
    {
        var handler = new FakeHandler(_ => new HttpResponseMessage(HttpStatusCode.InternalServerError));
        await Assert.ThrowsAsync<HttpRequestException>(() => new GeoDbUpdater(new HttpClient(handler), _dir, _time).DownloadAsync(null, CancellationToken.None));
        Assert.Empty(Directory.GetFiles(_dir));
    }

    [Fact]
    public void 使っているファイル以外の古い月のファイルを消す()
    {
        foreach (var m in new[] { "10", "11", "12" }) File.WriteAllText(System.IO.Path.Combine(_dir, $"dbip-city-lite-2026-{m}.mmdb"), m);
        File.WriteAllText(System.IO.Path.Combine(_dir, "keep.txt"), "x");
        GeoDbUpdater.CleanupOld(_dir, System.IO.Path.Combine(_dir, "dbip-city-lite-2026-12.mmdb"));
        Assert.Equal(["dbip-city-lite-2026-12.mmdb", "keep.txt"], Directory.GetFiles(_dir).Select(System.IO.Path.GetFileName).Order());
    }

    private sealed class SyncProgress(Action<double> report) : IProgress<double>
    {
        public void Report(double value) => report(value);
    }
}
