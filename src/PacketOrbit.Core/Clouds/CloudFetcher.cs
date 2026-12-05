using PacketOrbit.Core.Text;
using System.Globalization;

namespace PacketOrbit.Core.Clouds;

public sealed record CloudImage(string Path, DateOnly Date);

public sealed class CloudFetcher(HttpClient http, string dir, TimeProvider time)
{
    public const int MinBytes = 100_000;
    private const string Prefix = "clouds-";

    public static Uri UrlFor(DateOnly date) => new(
        "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0" +
        "&LAYERS=VIIRS_SNPP_CorrectedReflectance_TrueColor,VIIRS_NOAA20_CorrectedReflectance_TrueColor" +
        $"&CRS=EPSG:4326&BBOX=-90,-180,90,180&WIDTH=2048&HEIGHT=1024&FORMAT=image/jpeg&TIME={date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)}");

    public static string FileNameFor(DateOnly date) => $"{Prefix}{date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)}.jpg";

    public DateOnly Target
    {
        get
        {
            var now = time.GetUtcNow().UtcDateTime;
            return DateOnly.FromDateTime(now).AddDays(now.Hour < 6 ? -2 : -1);
        }
    }

    public CloudImage? Latest()
    {
        if (!Directory.Exists(dir)) return null;
        return Directory.EnumerateFiles(dir, Prefix + "*.jpg")
            .Select(f => DateOnly.TryParseExact(Path.GetFileNameWithoutExtension(f)[Prefix.Length..], "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? new CloudImage(f, d) : null)
            .Where(c => c is not null)
            .MaxBy(c => c!.Date);
    }

    public async Task<CloudImage> EnsureAsync(CancellationToken ct)
    {
        Directory.CreateDirectory(dir);
        var date = Target;
        var final = Path.Combine(dir, FileNameFor(date));
        if (File.Exists(final)) return new CloudImage(final, date);
        var part = final + ".part";
        try
        {
            using (var response = await http.GetAsync(UrlFor(date), HttpCompletionOption.ResponseHeadersRead, ct))
            {
                response.EnsureSuccessStatusCode();
                await using var src = await response.Content.ReadAsStreamAsync(ct);
                await using var dst = File.Create(part);
                await src.CopyToAsync(dst, ct);
            }
            Validate(part);
            File.Move(part, final, overwrite: true);
        }
        catch
        {
            TryDelete(part);
            throw;
        }
        foreach (var f in Directory.EnumerateFiles(dir, Prefix + "*"))
            if (!string.Equals(Path.GetFullPath(f), Path.GetFullPath(final), StringComparison.OrdinalIgnoreCase)) TryDelete(f);
        return new CloudImage(final, date);
    }

    private static void Validate(string path)
    {
        var info = new FileInfo(path);
        Span<byte> head = stackalloc byte[3];
        Span<byte> tail = stackalloc byte[2];
        using (var fs = File.OpenRead(path))
        {
            if (fs.Length < 5) throw new TextException("clouds.notImage");
            fs.ReadExactly(head);
            fs.Seek(-2, SeekOrigin.End);
            fs.ReadExactly(tail);
        }
        if (head[0] != 0xFF || head[1] != 0xD8 || head[2] != 0xFF || tail[0] != 0xFF || tail[1] != 0xD9)
            throw new TextException("clouds.notImage");
        if (info.Length < MinBytes) throw new TextException("clouds.empty");
    }

    private static void TryDelete(string path)
    {
        try { File.Delete(path); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }
}
