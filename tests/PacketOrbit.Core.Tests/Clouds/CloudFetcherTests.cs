using PacketOrbit.Core.Text;
using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Time.Testing;
using PacketOrbit.Core.App;
using PacketOrbit.Core.Clouds;

namespace PacketOrbit.Core.Tests.Clouds;

public sealed class CloudFetcherTests : IDisposable
{
    private readonly string _dir = Path.Combine(Directory.CreateTempSubdirectory("po-clouds-").FullName, "clouds");
    private readonly FakeTimeProvider _time = new(new DateTimeOffset(2026, 12, 4, 9, 0, 0, TimeSpan.Zero));

    public void Dispose() => Directory.Delete(Path.GetDirectoryName(_dir)!, true);

    private static byte[] Jpeg(int size = 300_000) { var b = new byte[size]; b[0] = 0xFF; b[1] = 0xD8; b[2] = 0xFF; b[3] = 0xE0; b[^2] = 0xFF; b[^1] = 0xD9; return b; }

    private sealed class FakeHandler(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
    {
        public List<string> Urls { get; } = [];
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Urls.Add(request.RequestUri!.ToString());
            return Task.FromResult(respond(request));
        }
    }

    private static FakeHandler Ok(byte[] body) => new(_ => new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(body) });

    [Fact]
    public void 取得先はNASAGIBSの前日の地球全体の画像()
    {
        Assert.Equal(
            "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=VIIRS_SNPP_CorrectedReflectance_TrueColor,VIIRS_NOAA20_CorrectedReflectance_TrueColor&CRS=EPSG:4326&BBOX=-90,-180,90,180&WIDTH=2048&HEIGHT=1024&FORMAT=image/jpeg&TIME=2026-12-03",
            CloudFetcher.UrlFor(new DateOnly(2026, 12, 3)).ToString());
    }

    [Fact]
    public async Task 前日の画像を取得して保存し同じ日は取り直さない()
    {
        var handler = Ok(Jpeg());
        var fetcher = new CloudFetcher(new HttpClient(handler), _dir, _time);
        var img = await fetcher.EnsureAsync(CancellationToken.None);
        Assert.Equal(new DateOnly(2026, 12, 3), img.Date);
        Assert.Equal(Path.Combine(_dir, "clouds-2026-12-03.jpg"), img.Path);
        Assert.True(File.Exists(img.Path));
        _time.Advance(TimeSpan.FromHours(10));
        await fetcher.EnsureAsync(CancellationToken.None);
        Assert.Single(handler.Urls);
        Assert.EndsWith("TIME=2026-12-03", handler.Urls[0]);
    }

    [Fact]
    public void 世界時の6時より前は前日の画像がそろっていないので2日前の画像にする()
    {
        var t = new FakeTimeProvider(new DateTimeOffset(2026, 12, 4, 5, 59, 0, TimeSpan.Zero));
        var fetcher = new CloudFetcher(new HttpClient(Ok(Jpeg())), _dir, t);
        Assert.Equal(new DateOnly(2026, 12, 2), fetcher.Target);
        t.Advance(TimeSpan.FromMinutes(1));
        Assert.Equal(new DateOnly(2026, 12, 3), fetcher.Target);
    }

    [Fact]
    public async Task 次の日は新しい画像を取得して古い画像を消す()
    {
        var handler = Ok(Jpeg());
        var fetcher = new CloudFetcher(new HttpClient(handler), _dir, _time);
        await fetcher.EnsureAsync(CancellationToken.None);
        _time.Advance(TimeSpan.FromDays(1));
        var img = await fetcher.EnsureAsync(CancellationToken.None);
        Assert.Equal(new DateOnly(2026, 12, 4), img.Date);
        Assert.Equal(["clouds-2026-12-04.jpg"], Directory.GetFiles(_dir).Select(Path.GetFileName));
    }

    [Fact]
    public async Task 見つからないときは例外にしてファイルを残さない()
    {
        var fetcher = new CloudFetcher(new HttpClient(new FakeHandler(_ => new HttpResponseMessage(HttpStatusCode.NotFound))), _dir, _time);
        await Assert.ThrowsAsync<HttpRequestException>(() => fetcher.EnsureAsync(CancellationToken.None));
        Assert.Empty(Directory.Exists(_dir) ? Directory.GetFiles(_dir) : []);
    }

    [Theory]
    [InlineData("xml")]
    [InlineData("empty")]
    public async Task 画像でないかほとんど空の画像は捨てる(string kind)
    {
        var body = kind == "xml" ? Encoding.UTF8.GetBytes("<?xml version=\"1.0\"?><ServiceExceptionReport/>") : Jpeg(20_000);
        var fetcher = new CloudFetcher(new HttpClient(Ok(body)), _dir, _time);
        await Assert.ThrowsAsync<TextException>(() => fetcher.EnsureAsync(CancellationToken.None));
        Assert.Empty(Directory.GetFiles(_dir));
    }

    private static List<JsonElement> Parse(List<string> posts) => posts.Select(p => JsonDocument.Parse(p).RootElement.Clone()).ToList();

    [Fact]
    public async Task 同梱の雲の設定では取得せず同梱の雲を伝える()
    {
        var handler = Ok(Jpeg());
        var posts = new List<string>();
        var svc = new CloudService(new CloudFetcher(new HttpClient(handler), _dir, _time), () => "bundled", posts.Add);
        await svc.RefreshAsync();
        Assert.Empty(handler.Urls);
        Assert.Null(svc.Note);
        var m = Assert.Single(Parse(posts));
        Assert.Equal("clouds", m.GetProperty("type").GetString());
        Assert.Equal(JsonValueKind.Null, m.GetProperty("src").ValueKind);
    }

    [Fact]
    public async Task 昨日の実際の雲の設定では画像をデータURLで伝え日付を出す()
    {
        var posts = new List<string>();
        var svc = new CloudService(new CloudFetcher(new HttpClient(Ok(Jpeg())), _dir, _time), () => "live", posts.Add);
        await svc.RefreshAsync();
        var m = Assert.Single(Parse(posts));
        Assert.StartsWith("data:image/jpeg;base64,/9j/", m.GetProperty("src").GetString());
        Assert.Equal("2026-12-03", m.GetProperty("date").GetString());
        Assert.Contains("2026年12月3日", svc.Note);
        svc.Resend();
        Assert.Equal(2, posts.Count);
        Assert.Equal(posts[0], posts[1]);
    }

    [Fact]
    public async Task 取得できないときは前に取得した画像があればそれを使い理由を出す()
    {
        var fail = false;
        var handler = new FakeHandler(_ => fail ? new HttpResponseMessage(HttpStatusCode.ServiceUnavailable) : new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(Jpeg()) });
        var posts = new List<string>();
        var svc = new CloudService(new CloudFetcher(new HttpClient(handler), _dir, _time), () => "live", posts.Add);
        await svc.RefreshAsync();
        fail = true;
        _time.Advance(TimeSpan.FromDays(1));
        await svc.RefreshAsync();
        var m = Parse(posts)[^1];
        Assert.StartsWith("data:image/jpeg;base64,", m.GetProperty("src").GetString());
        Assert.Equal("2026-12-03", m.GetProperty("date").GetString());
        Assert.Contains("2026年12月3日", svc.Note);
        Assert.Contains("503", svc.Note);
    }

    private sealed class SlowHandler : HttpMessageHandler
    {
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            await Task.Delay(Timeout.Infinite, cancellationToken);
            return new HttpResponseMessage(HttpStatusCode.OK);
        }
    }

    [Fact]
    public async Task 時間切れのときも同梱の雲を伝え理由を出す()
    {
        var posts = new List<string>();
        var http = new HttpClient(new SlowHandler()) { Timeout = TimeSpan.FromMilliseconds(100) };
        var svc = new CloudService(new CloudFetcher(http, _dir, _time), () => "live", posts.Add);
        await svc.RefreshAsync();
        Assert.Equal(JsonValueKind.Null, Assert.Single(Parse(posts)).GetProperty("src").ValueKind);
        Assert.Contains("時間切れ", svc.Note);
    }

    [Fact]
    public async Task 取得できないときは同梱の雲を伝え理由を出す()
    {
        var posts = new List<string>();
        var svc = new CloudService(new CloudFetcher(new HttpClient(new FakeHandler(_ => new HttpResponseMessage(HttpStatusCode.ServiceUnavailable))), _dir, _time), () => "live", posts.Add);
        await svc.RefreshAsync();
        Assert.Equal(JsonValueKind.Null, Assert.Single(Parse(posts)).GetProperty("src").ValueKind);
        Assert.Contains("同梱の雲", svc.Note);
        Assert.Contains("503", svc.Note);
    }

    [Fact]
    public async Task 理由は表示するときの言語で出す()
    {
        var lang = "en";
        var svc = new CloudService(new CloudFetcher(new HttpClient(new FakeHandler(_ => new HttpResponseMessage(HttpStatusCode.ServiceUnavailable))), _dir, _time), () => "live", _ => { }, () => lang);
        await svc.RefreshAsync();
        Assert.Equal("Could not get yesterday's clouds, so the bundled clouds are shown (server responded 503).", svc.Note);
        lang = "ja";
        Assert.Contains("同梱の雲", svc.Note);
    }

    [Fact]
    public async Task 英語では日付も英語の書き方にする()
    {
        var svc = new CloudService(new CloudFetcher(new HttpClient(Ok(Jpeg())), _dir, _time), () => "live", _ => { }, () => "en");
        await svc.RefreshAsync();
        Assert.Equal("Using the satellite image from Dec 3, 2026 (UTC).", svc.Note);
    }
}
