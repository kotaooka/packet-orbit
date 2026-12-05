using PacketOrbit.Core.Text;
using System.IO.Compression;
using System.Net;
using System.Text;

namespace PacketOrbit.Core.Geo;

public enum GeoDbKind { City, Asn }

public sealed class GeoDbUpdater(HttpClient http, string dir, TimeProvider time, GeoDbKind kind = GeoDbKind.City)
{
    public static readonly byte[] MetadataMarker = [0xAB, 0xCD, 0xEF, .. Encoding.ASCII.GetBytes("MaxMind.com")];

    public static Uri UrlFor(int year, int month) => UrlFor(GeoDbKind.City, year, month);

    public static Uri UrlFor(GeoDbKind kind, int year, int month) => new($"https://download.db-ip.com/free/{FileNameFor(kind, year, month)}.gz");

    public static string Prefix(GeoDbKind kind) => kind == GeoDbKind.Asn ? "dbip-asn-lite-" : "dbip-city-lite-";

    public static string FileNameFor(GeoDbKind kind, int year, int month) => $"{Prefix(kind)}{year:D4}-{month:D2}.mmdb";

    public GeoDbKind Kind => kind;

    public static bool NeedsUpdate(DateOnly? last, DateOnly today) => last is null || today.DayNumber - last.Value.DayNumber >= 30;

    public async Task<string> DownloadAsync(IProgress<double>? progress, CancellationToken ct, Action? beforeReplace = null)
    {
        Directory.CreateDirectory(dir);
        var today = time.GetUtcNow().UtcDateTime;
        var months = new[] { (today.Year, today.Month), Previous(today.Year, today.Month) };
        HttpResponseMessage? response = null;
        (int Year, int Month) picked = default;
        foreach (var m in months)
        {
            response?.Dispose();
            response = await http.GetAsync(UrlFor(kind, m.Item1, m.Item2), HttpCompletionOption.ResponseHeadersRead, ct);
            if (response.StatusCode == HttpStatusCode.NotFound) continue;
            response.EnsureSuccessStatusCode();
            picked = m;
            break;
        }
        if (picked == default)
        {
            response?.Dispose();
            throw new HttpRequestException(Texts.Get("en", "geo.notFound"), null, HttpStatusCode.NotFound);
        }
        var final = Path.Combine(dir, FileNameFor(kind, picked.Year, picked.Month));
        var part = final + ".part";
        try
        {
            using (response)
            {
                var total = response!.Content.Headers.ContentLength;
                await using var src = await response.Content.ReadAsStreamAsync(ct);
                await using var counting = new CountingStream(src, read => { if (total > 0) progress?.Report(Math.Min(0.99, (double)read / total.Value)); });
                await using var gz = new GZipStream(counting, CompressionMode.Decompress);
                await using (var dst = File.Create(part)) await gz.CopyToAsync(dst, ct);
            }
            if (!HasMetadata(part)) throw new TextException("geo.badFile");
            beforeReplace?.Invoke();
            File.Move(part, final, overwrite: true);
            progress?.Report(1.0);
            return final;
        }
        catch
        {
            TryDelete(part);
            throw;
        }
    }

    public static void CleanupOld(string dir, string keep, GeoDbKind kind = GeoDbKind.City)
    {
        foreach (var f in Directory.EnumerateFiles(dir, Prefix(kind) + "*.mmdb*"))
        {
            if (string.Equals(Path.GetFullPath(f), Path.GetFullPath(keep), StringComparison.OrdinalIgnoreCase)) continue;
            TryDelete(f);
        }
    }

    private static bool HasMetadata(string path)
    {
        using var fs = File.OpenRead(path);
        var len = (int)Math.Min(fs.Length, 128 * 1024);
        if (len < MetadataMarker.Length) return false;
        fs.Seek(-len, SeekOrigin.End);
        var buf = new byte[len];
        fs.ReadExactly(buf);
        return buf.AsSpan().LastIndexOf(MetadataMarker) >= 0;
    }

    private static (int, int) Previous(int y, int m) => m == 1 ? (y - 1, 12) : (y, m - 1);

    private static void TryDelete(string path)
    {
        try { File.Delete(path); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    private sealed class CountingStream(Stream inner, Action<long> onRead) : Stream
    {
        private long _read;
        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException();
        public override long Position { get => _read; set => throw new NotSupportedException(); }
        public override void Flush() { }
        public override int Read(byte[] buffer, int offset, int count) => Track(inner.Read(buffer, offset, count));
        public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default) => Track(await inner.ReadAsync(buffer, cancellationToken));
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
        private int Track(int n) { _read += n; onRead(_read); return n; }
    }
}
