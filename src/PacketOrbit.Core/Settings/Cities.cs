using System.Text.Json;

namespace PacketOrbit.Core.Settings;

public sealed record City(string Id, string Name, string Country, string? Region, double Lat, double Lon, string? NameEn = null, string? CountryEn = null, string? RegionEn = null);

public static class Cities
{
    private static readonly Lazy<IReadOnlyList<City>> Data = new(Load);

    public static IReadOnlyList<City> All => Data.Value;

    public static City? Find(string? id) => id is null ? null : All.FirstOrDefault(c => c.Id == id);

    private static IReadOnlyList<City> Load()
    {
        using var s = typeof(Cities).Assembly.GetManifestResourceStream("PacketOrbit.Core.Settings.cities.json")
            ?? throw new InvalidOperationException("cities.json is missing");
        return JsonSerializer.Deserialize<List<City>>(s, new JsonSerializerOptions { PropertyNameCaseInsensitive = true })!;
    }
}
