using System.Net;
using System.Text;
using PacketOrbit.Core.Update;

namespace PacketOrbit.Core.Tests.Update;

public class UpdateCheckerTests
{
    private sealed class Handler(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> f) : HttpMessageHandler
    {
        public List<HttpRequestMessage> Requests { get; } = [];
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct) { Requests.Add(r); return f(r, ct); }
    }

    private static Handler Json(string body, HttpStatusCode code = HttpStatusCode.OK) =>
        new((_, _) => Task.FromResult(new HttpResponseMessage(code) { Content = new StringContent(body, Encoding.UTF8, "application/json") }));

    private static string Release(string tag, string? url = null) =>
        $$"""{"tag_name":"{{tag}}","html_url":"{{url ?? $"https://github.com/kotaooka/packet-orbit/releases/tag/{tag}"}}","draft":false,"prerelease":false}""";

    [Fact]
    public async Task 新しい版があれば版とReleaseのページを返す()
    {
        var h = Json(Release("v1.3.1"));
        var r = await new UpdateChecker(new HttpClient(h)).CheckAsync("1.3.0", CancellationToken.None);
        Assert.Equal(("available", "1.3.1", "https://github.com/kotaooka/packet-orbit/releases/tag/v1.3.1"), (r.Status, r.Version, r.Url));
        var req = Assert.Single(h.Requests);
        Assert.Equal("https://api.github.com/repos/kotaooka/packet-orbit/releases/latest", req.RequestUri!.AbsoluteUri);
        Assert.Equal("packet-orbit", req.Headers.UserAgent.ToString());
        Assert.Null(req.Content);
    }

    [Theory]
    [InlineData("v1.3.0", "1.3.0")]
    [InlineData("v1.2.9", "1.3.0")]
    [InlineData("1.3.0", "1.3.0")]
    [InlineData("v1.10.0", "1.10.0")]
    public async Task 同じか古い版なら最新と返す(string tag, string current)
    {
        var r = await new UpdateChecker(new HttpClient(Json(Release(tag)))).CheckAsync(current, CancellationToken.None);
        Assert.Equal("latest", r.Status);
    }

    [Fact]
    public async Task 版の比べ方は数字の大きさで比べる()
    {
        var r = await new UpdateChecker(new HttpClient(Json(Release("v1.10.0")))).CheckAsync("1.9.3", CancellationToken.None);
        Assert.Equal(("available", "1.10.0"), (r.Status, r.Version));
    }

    [Fact]
    public async Task ページのURLがこのリポジトリのものでなければ最新のReleaseのページにする()
    {
        var r = await new UpdateChecker(new HttpClient(Json(Release("v2.0.0", "https://example.com/evil")))).CheckAsync("1.3.0", CancellationToken.None);
        Assert.Equal("https://github.com/kotaooka/packet-orbit/releases/latest", r.Url);
    }

    [Theory]
    [InlineData("""{"tag_name":"latest"}""")]
    [InlineData("""{"html_url":"https://github.com/kotaooka/packet-orbit"}""")]
    [InlineData("not json")]
    [InlineData("[]")]
    public async Task 読めない応答は失敗にする(string body)
    {
        var r = await new UpdateChecker(new HttpClient(Json(body))).CheckAsync("1.3.0", CancellationToken.None);
        Assert.Equal(("error", "invalid"), (r.Status, r.Error));
    }

    [Fact]
    public async Task サーバーのエラーは番号を返す()
    {
        var r = await new UpdateChecker(new HttpClient(Json("{}", HttpStatusCode.NotFound))).CheckAsync("1.3.0", CancellationToken.None);
        Assert.Equal(("error", "http", 404), (r.Status, r.Error, r.Code));
    }

    [Fact]
    public async Task つながらないときは失敗にする()
    {
        var h = new Handler((_, _) => throw new HttpRequestException("no route"));
        var r = await new UpdateChecker(new HttpClient(h)).CheckAsync("1.3.0", CancellationToken.None);
        Assert.Equal(("error", "offline"), (r.Status, r.Error));
    }

    [Fact]
    public async Task 応答が遅いときは時間切れにする()
    {
        var h = new Handler(async (_, ct) => { await Task.Delay(TimeSpan.FromSeconds(5), ct); return new HttpResponseMessage(); });
        var r = await new UpdateChecker(new HttpClient(h), TimeSpan.FromMilliseconds(100)).CheckAsync("1.3.0", CancellationToken.None);
        Assert.Equal(("error", "timeout"), (r.Status, r.Error));
    }

    [Fact]
    public async Task アプリの通信の既定の名乗りに版があっても版を送らない()
    {
        var seen = "";
        var h = new Handler((r, _) => { seen = r.Headers.UserAgent.ToString(); return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(Release("v1.3.0")) }); });
        var http = new HttpClient(h);
        http.DefaultRequestHeaders.UserAgent.ParseAdd("packet-orbit/1.3.0");
        await new UpdateChecker(http).CheckAsync("1.3.0", CancellationToken.None);
        Assert.Equal("packet-orbit", seen);
    }
}
