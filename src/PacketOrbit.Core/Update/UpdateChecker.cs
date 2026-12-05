using System.Net.Http.Headers;
using System.Text.Json;
using PacketOrbit.Core.App;

namespace PacketOrbit.Core.Update;

public sealed record UpdateResult(string Status, string? Version = null, string? Url = null, string? Error = null, int? Code = null);

public sealed class UpdateChecker(HttpClient http, TimeSpan? timeout = null)
{
    public const string Api = "https://api.github.com/repos/kotaooka/packet-orbit/releases/latest";
    public const string LatestPage = "https://github.com/kotaooka/packet-orbit/releases/latest";

    public async Task<UpdateResult> CheckAsync(string current, CancellationToken ct)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(ct);
        limit.CancelAfter(timeout ?? TimeSpan.FromSeconds(15));
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Get, Api);
            req.Headers.UserAgent.Clear();
            req.Headers.UserAgent.Add(new ProductInfoHeaderValue("packet-orbit", null));
            req.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));
            using var res = await http.SendAsync(req, HttpCompletionOption.ResponseContentRead, limit.Token).ConfigureAwait(false);
            if (!res.IsSuccessStatusCode) return new("error", Error: "http", Code: (int)res.StatusCode);
            var body = await res.Content.ReadAsStringAsync(limit.Token).ConfigureAwait(false);
            return Parse(body, current);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            return new("error", Error: "timeout");
        }
        catch (HttpRequestException)
        {
            return new("error", Error: "offline");
        }
    }

    public static UpdateResult Parse(string body, string current)
    {
        try
        {
            using var doc = JsonDocument.Parse(body);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object || !root.TryGetProperty("tag_name", out var tag) || tag.ValueKind != JsonValueKind.String) return Invalid;
            var name = tag.GetString()!.TrimStart('v', 'V');
            if (!System.Version.TryParse(name, out var latest) || !System.Version.TryParse(current, out var mine)) return Invalid;
            if (Norm(latest) <= Norm(mine)) return new("latest", name);
            var url = root.TryGetProperty("html_url", out var u) && u.ValueKind == JsonValueKind.String ? HostController.AllowedUrl(u.GetString()) : null;
            return new("available", name, url ?? LatestPage);
        }
        catch (JsonException)
        {
            return Invalid;
        }
    }

    private static readonly UpdateResult Invalid = new("error", Error: "invalid");

    private static Version Norm(Version v) => new(v.Major, v.Minor, Math.Max(0, v.Build), Math.Max(0, v.Revision));
}
