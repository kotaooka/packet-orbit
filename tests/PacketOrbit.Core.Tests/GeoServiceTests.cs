using System.Net;
using System.IO.Compression;
using Microsoft.Extensions.Time.Testing;
using PacketOrbit.Core.App;
using PacketOrbit.Core.Geo;
using PacketOrbit.Core.Settings;

namespace PacketOrbit.Core.Tests;

public class GeoServiceTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "po-geo-" + Guid.NewGuid().ToString("N"));
    private readonly FakeTimeProvider _time = new(new DateTimeOffset(2026, 12, 5, 0, 0, 0, TimeSpan.Zero));

    public void Dispose() { try { Directory.Delete(_dir, true); } catch (IOException) { } }

    private sealed class Handler(Func<HttpRequestMessage, HttpResponseMessage> f) : HttpMessageHandler
    {
        public List<Uri> Requests { get; } = [];
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct) { Requests.Add(r.RequestUri!); return Task.FromResult(f(r)); }
    }

    private static byte[] FakeDbGz()
    {
        var raw = new byte[256];
        GeoDbUpdater.MetadataMarker.CopyTo(raw, 100);
        using var ms = new MemoryStream();
        using (var gz = new GZipStream(ms, CompressionMode.Compress, true)) gz.Write(raw);
        return ms.ToArray();
    }

    private GeoService Make(AppSettings s, Handler h, out List<int> saves)
    {
        var list = new List<int>();
        saves = list;
        return new GeoService(new GeoDbUpdater(new HttpClient(h), _dir, _time), s, _ => list.Add(1), _time, () => false, () => { });
    }

    [Fact]
    public void Status_is_missing_without_file_and_declined_when_declined()
    {
        var s = new AppSettings();
        var g = Make(s, new Handler(_ => new HttpResponseMessage(HttpStatusCode.NotFound)), out _);
        Assert.Equal("missing", g.Status.Status);
        s.GeoDeclined = true;
        Assert.Equal("declined", g.Status.Status);
    }

    [Fact]
    public async Task Successful_download_records_date_and_clears_decline()
    {
        var s = new AppSettings { GeoDeclined = true };
        var h = new Handler(_ => new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(FakeDbGz()) });
        var reloads = 0;
        var g = new GeoService(new GeoDbUpdater(new HttpClient(h), _dir, _time), s, _ => { }, _time, () => true, () => reloads++);
        await g.DownloadAsync(CancellationToken.None);
        Assert.Equal(new DateOnly(2026, 12, 5), s.GeoUpdated);
        Assert.False(s.GeoDeclined);
        Assert.Equal(1, reloads);
        Assert.Equal("ready", g.Status.Status);
        Assert.Equal("2026-12-05", g.Status.Updated);
        Assert.Equal("download.db-ip.com", Assert.Single(h.Requests).Host);
    }

    [Fact]
    public async Task Failed_download_reports_error_with_japanese_message()
    {
        var s = new AppSettings();
        var g = Make(s, new Handler(_ => new HttpResponseMessage(HttpStatusCode.InternalServerError)), out var saves);
        await g.DownloadAsync(CancellationToken.None);
        Assert.Equal("error", g.Status.Status);
        Assert.False(string.IsNullOrWhiteSpace(g.Status.Message));
        Assert.Empty(saves);
    }

    [Fact]
    public async Task Status_changes_are_announced()
    {
        var s = new AppSettings();
        var g = Make(s, new Handler(_ => new HttpResponseMessage(HttpStatusCode.InternalServerError)), out _);
        var seen = new List<string>();
        g.Changed += () => seen.Add(g.Status.Status);
        await g.DownloadAsync(CancellationToken.None);
        Assert.Equal("downloading", seen.First());
        Assert.Equal("error", seen.Last());
    }

    [Theory]
    [InlineData(true, "2026-10-01", true)]
    [InlineData(true, "2026-11-20", false)]
    [InlineData(false, "2026-10-01", false)]
    public void Auto_update_only_when_ready_and_old(bool ready, string updated, bool expected)
    {
        var s = new AppSettings { GeoUpdated = DateOnly.Parse(updated) };
        var g = new GeoService(new GeoDbUpdater(new HttpClient(new Handler(_ => new HttpResponseMessage(HttpStatusCode.NotFound))), _dir, _time), s, _ => { }, _time, () => ready, () => { });
        Assert.Equal(expected, g.ShouldAutoUpdate);
    }

    [Fact]
    public async Task Open_database_is_released_before_the_file_is_replaced_then_reloaded()
    {
        var s = new AppSettings();
        var h = new Handler(_ => new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(FakeDbGz()) });
        var order = new List<string>();
        var final = Path.Combine(_dir, MmdbGeoLookup.FileNameFor(2026, 12));
        var g = new GeoService(new GeoDbUpdater(new HttpClient(h), _dir, _time), s, _ => { }, _time, () => true,
            () => order.Add("reload"), () => order.Add(File.Exists(final) ? "release-after-move" : "release"));
        await g.DownloadAsync(CancellationToken.None);
        Assert.Equal(["release", "reload"], order);
    }

    [Fact]
    public async Task Stalled_download_ends_with_timeout_message()
    {
        var s = new AppSettings();
        var h = new Handler(_ => new HttpResponseMessage(HttpStatusCode.OK) { Content = new StreamContent(new StallStream()) });
        var g = new GeoService(new GeoDbUpdater(new HttpClient(h), _dir, _time), s, _ => { }, _time, () => false, () => { }, null, TimeSpan.FromMilliseconds(200));
        await g.DownloadAsync(CancellationToken.None).WaitAsync(TimeSpan.FromSeconds(10));
        Assert.Equal("error", g.Status.Status);
        Assert.Contains("時間内", g.Status.Message);
    }

    [Fact]
    public async Task 位置データと運営元のデータを続けて取り込む()
    {
        var s = new AppSettings();
        var h = new Handler(_ => new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(FakeDbGz()) });
        int cityReloads = 0, asnReloads = 0;
        var g = new GeoService(new GeoDbUpdater(new HttpClient(h), _dir, _time), s, _ => { }, _time, () => true, () => cityReloads++,
            asn: new GeoDbUpdater(new HttpClient(h), _dir, _time, GeoDbKind.Asn), asnReload: () => asnReloads++);
        await g.DownloadAsync(CancellationToken.None);
        Assert.Contains(h.Requests, u => u.ToString().Contains("dbip-city-lite-2026-12"));
        Assert.Contains(h.Requests, u => u.ToString().Contains("dbip-asn-lite-2026-12"));
        Assert.Equal((1, 1), (cityReloads, asnReloads));
        Assert.True(File.Exists(Path.Combine(_dir, "dbip-asn-lite-2026-12.mmdb")));
        Assert.Equal("ready", g.Status.Status);
    }

    [Fact]
    public async Task 運営元のデータが取れなくても位置データは使えて誤りを出さない()
    {
        var s = new AppSettings();
        var h = new Handler(r => r.RequestUri!.ToString().Contains("asn")
            ? new HttpResponseMessage(HttpStatusCode.InternalServerError)
            : new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(FakeDbGz()) });
        int cityReloads = 0, asnReloads = 0;
        var g = new GeoService(new GeoDbUpdater(new HttpClient(h), _dir, _time), s, _ => { }, _time, () => true, () => cityReloads++,
            asn: new GeoDbUpdater(new HttpClient(h), _dir, _time, GeoDbKind.Asn), asnReload: () => asnReloads++);
        await g.DownloadAsync(CancellationToken.None);
        Assert.Equal((1, 0), (cityReloads, asnReloads));
        Assert.Equal("ready", g.Status.Status);
        Assert.Equal(new DateOnly(2026, 12, 5), s.GeoUpdated);
    }

    [Theory]
    [InlineData(true, false, true)]
    [InlineData(true, true, false)]
    [InlineData(false, false, false)]
    public void 位置データがあり運営元のデータだけ無いときは運営元だけ取り込む(bool cityReady, bool asnReady, bool expected)
    {
        var h = new Handler(_ => new HttpResponseMessage(HttpStatusCode.NotFound));
        var g = new GeoService(new GeoDbUpdater(new HttpClient(h), _dir, _time), new AppSettings(), _ => { }, _time, () => cityReady, () => { },
            asn: new GeoDbUpdater(new HttpClient(h), _dir, _time, GeoDbKind.Asn), asnReady: () => asnReady);
        Assert.Equal(expected, g.ShouldFetchAsn);
    }

    [Fact]
    public async Task 運営元だけの取り込みは位置データを取りに行かない()
    {
        var h = new Handler(_ => new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(FakeDbGz()) });
        var asnReloads = 0;
        var g = new GeoService(new GeoDbUpdater(new HttpClient(h), _dir, _time), new AppSettings(), _ => { }, _time, () => true, () => { },
            asn: new GeoDbUpdater(new HttpClient(h), _dir, _time, GeoDbKind.Asn), asnReload: () => asnReloads++, asnReady: () => false);
        await g.FetchAsnAsync(CancellationToken.None);
        Assert.All(h.Requests, u => Assert.Contains("dbip-asn-lite", u.ToString()));
        Assert.Equal(1, asnReloads);
    }

    private sealed class StallStream : Stream
    {
        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException();
        public override long Position { get => 0; set => throw new NotSupportedException(); }
        public override void Flush() { }
        public override int Read(byte[] buffer, int offset, int count) => throw new NotSupportedException();
        public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken ct = default) { await Task.Delay(Timeout.Infinite, ct); return 0; }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }

    [Fact]
    public async Task 取り込めない理由は表示するときの言語で出す()
    {
        var lang = "en";
        var g = new GeoService(new GeoDbUpdater(new HttpClient(new Handler(_ => new HttpResponseMessage(HttpStatusCode.InternalServerError))), _dir, _time), new AppSettings(), _ => { }, _time, () => false, () => { }, lang: () => lang);
        await g.DownloadAsync(CancellationToken.None);
        Assert.Equal("The download server returned an error (500). Try again later.", g.Status.Message);
        lang = "ja";
        Assert.Contains("配布元", g.Status.Message);
    }
}
