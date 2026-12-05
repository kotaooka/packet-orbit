using System.Globalization;
using System.Net;
using PacketOrbit.Core.Bridge;
using PacketOrbit.Core.Clouds;

namespace PacketOrbit.Core.App;

public sealed class CloudService(CloudFetcher fetcher, Func<string> mode, Action<string> post)
{
    private readonly SemaphoreSlim _gate = new(1, 1);
    private string? _last;

    public string? Note { get; private set; }

    public event Action? Changed;

    public async Task RefreshAsync(CancellationToken ct = default)
    {
        await _gate.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            CloudsMessage msg;
            if (mode() != "live")
            {
                Note = null;
                msg = new CloudsMessage(null, null);
            }
            else
            {
                try
                {
                    var img = await fetcher.EnsureAsync(ct).ConfigureAwait(false);
                    msg = await Load(img, ct).ConfigureAwait(false);
                    Note = $"{Day(img.Date)}（UTC）の衛星画像を使っています。";
                }
                catch (Exception e) when (!ct.IsCancellationRequested)
                {
                    msg = new CloudsMessage(null, null);
                    Note = $"昨日の雲を取得できなかったため、同梱の雲を使っています（{Reason(e)}）。";
                    if (fetcher.Latest() is { } old)
                    {
                        try
                        {
                            msg = await Load(old, ct).ConfigureAwait(false);
                            Note = $"昨日の雲を取得できなかったため、{Day(old.Date)}（UTC）の衛星画像を使っています（{Reason(e)}）。";
                        }
                        catch (IOException) { }
                        catch (UnauthorizedAccessException) { }
                    }
                }
            }
            _last = Messages.ToJson(msg);
            post(_last);
        }
        finally { _gate.Release(); }
        Changed?.Invoke();
    }

    private static string Day(DateOnly d) => d.ToString("yyyy年M月d日", CultureInfo.InvariantCulture);

    private static async Task<CloudsMessage> Load(CloudImage img, CancellationToken ct)
    {
        var bytes = await File.ReadAllBytesAsync(img.Path, ct).ConfigureAwait(false);
        return new CloudsMessage("data:image/jpeg;base64," + Convert.ToBase64String(bytes), img.Date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
    }

    public void Resend()
    {
        if (_last is { } m) post(m);
    }

    private static string Reason(Exception e) => e switch
    {
        HttpRequestException { StatusCode: { } code } => $"サーバーの応答 {(int)code}",
        HttpRequestException => "接続できません",
        TaskCanceledException => "時間切れ",
        InvalidDataException => e.Message,
        IOException => "保存できません",
        UnauthorizedAccessException => "保存できません",
        _ => e.GetType().Name,
    };
}
