using PacketOrbit.Core.Text;
using System.Globalization;
using System.Net;
using PacketOrbit.Core.Bridge;
using PacketOrbit.Core.Clouds;

namespace PacketOrbit.Core.App;

public sealed class CloudService(CloudFetcher fetcher, Func<string> mode, Action<string> post, Func<string>? lang = null)
{
    private readonly SemaphoreSlim _gate = new(1, 1);
    private string? _last;
    private Func<string, string>? _note;

    public string? Note => _note?.Invoke(lang?.Invoke() ?? "ja");

    public event Action? Changed;

    public async Task RefreshAsync(CancellationToken ct = default)
    {
        await _gate.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            CloudsMessage msg;
            if (mode() != "live")
            {
                _note = null;
                msg = new CloudsMessage(null, null);
            }
            else
            {
                try
                {
                    var img = await fetcher.EnsureAsync(ct).ConfigureAwait(false);
                    msg = await Load(img, ct).ConfigureAwait(false);
                    _note = l => Texts.Format(l, "clouds.using", Texts.Date(l, img.Date));
                }
                catch (Exception e) when (!ct.IsCancellationRequested)
                {
                    msg = new CloudsMessage(null, null);
                    _note = l => Texts.Format(l, "clouds.bundledFallback", Reason(e, l));
                    if (fetcher.Latest() is { } old)
                    {
                        try
                        {
                            msg = await Load(old, ct).ConfigureAwait(false);
                            _note = l => Texts.Format(l, "clouds.oldFallback", Texts.Date(l, old.Date), Reason(e, l));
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

    private static async Task<CloudsMessage> Load(CloudImage img, CancellationToken ct)
    {
        var bytes = await File.ReadAllBytesAsync(img.Path, ct).ConfigureAwait(false);
        return new CloudsMessage("data:image/jpeg;base64," + Convert.ToBase64String(bytes), img.Date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
    }

    public void Resend()
    {
        if (_last is { } m) post(m);
    }

    private static string Reason(Exception e, string l) => e switch
    {
        HttpRequestException { StatusCode: { } code } => Texts.Format(l, "clouds.http", (int)code),
        HttpRequestException => Texts.Get(l, "clouds.offline"),
        TaskCanceledException => Texts.Get(l, "clouds.timeout"),
        TextException t => t.Localize(l),
        IOException => Texts.Get(l, "clouds.save"),
        UnauthorizedAccessException => Texts.Get(l, "clouds.save"),
        _ => e.GetType().Name,
    };
}
