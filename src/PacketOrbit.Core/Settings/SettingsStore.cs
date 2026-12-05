using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace PacketOrbit.Core.Settings;

public sealed class SettingsStore(string path)
{
    private static readonly JsonSerializerOptions Options = new() { WriteIndented = true, PropertyNamingPolicy = JsonNamingPolicy.CamelCase };

    public string Path { get; } = path;

    public AppSettings Load()
    {
        var s = new AppSettings();
        JsonObject? root;
        try
        {
            if (!File.Exists(Path)) return s;
            var text = File.ReadAllText(Path).TrimStart('﻿');
            root = JsonNode.Parse(text) as JsonObject;
        }
        catch (Exception)
        {
            return s;
        }
        if (root is null) return s;
        s.OriginId = Str(root["originId"]);
        var theme = Str(root["theme"]);
        if (theme is not null && AppSettings.Themes.Contains(theme)) s.Theme = theme;
        s.Window = Placement(root["window"] as JsonObject);
        var geo = Str(root["geoUpdated"]);
        if (geo is not null && DateOnly.TryParseExact(geo, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)) s.GeoUpdated = d;
        s.GeoDeclined = Bool(root["geoDeclined"]) ?? false;
        if (root["historyDays"] is JsonValue hv && hv.TryGetValue<int>(out var days) && AppSettings.HistoryChoices.Contains(days)) s.HistoryDays = days;
        var view = Str(root["view"]);
        if (view is not null && AppSettings.Views.Contains(view)) s.View = view;
        var sort = Str(root["appSort"]);
        if (sort is not null && AppSettings.AppSorts.Contains(sort)) s.AppSort = sort;
        var earth = Str(root["earth"]);
        if (earth is not null && AppSettings.Earths.Contains(earth)) s.Earth = earth;
        var clouds = Str(root["clouds"]);
        if (clouds is not null && AppSettings.CloudModes.Contains(clouds)) s.Clouds = clouds;
        var language = Str(root["language"]);
        if (language is not null && AppSettings.Languages.Contains(language)) s.Language = language;
        s.CheckUpdates = Bool(root["checkUpdates"]) ?? true;
        var skipped = Str(root["skippedVersion"]);
        if (skipped is not null && Version.TryParse(skipped, out _)) s.SkippedVersion = skipped;
        return s;
    }

    public void Save(AppSettings settings)
    {
        settings.SchemaVersion = AppSettings.CurrentSchema;
        var dir = System.IO.Path.GetDirectoryName(System.IO.Path.GetFullPath(Path))!;
        Directory.CreateDirectory(dir);
        var json = new JsonObject
        {
            ["schemaVersion"] = settings.SchemaVersion,
            ["originId"] = settings.OriginId,
            ["theme"] = settings.Theme,
            ["window"] = settings.Window is null ? null : JsonSerializer.SerializeToNode(settings.Window, Options),
            ["geoUpdated"] = settings.GeoUpdated?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            ["geoDeclined"] = settings.GeoDeclined,
            ["historyDays"] = settings.HistoryDays,
            ["view"] = settings.View,
            ["appSort"] = settings.AppSort,
            ["earth"] = settings.Earth,
            ["clouds"] = settings.Clouds,
            ["language"] = settings.Language,
            ["checkUpdates"] = settings.CheckUpdates,
            ["skippedVersion"] = settings.SkippedVersion,
        };
        var tmp = Path + ".tmp";
        File.WriteAllText(tmp, json.ToJsonString(Options));
        for (var attempt = 0; ; attempt++)
        {
            try
            {
                File.Move(tmp, Path, overwrite: true);
                return;
            }
            catch (IOException) when (attempt < 4)
            {
                Thread.Sleep(50 * (attempt + 1));
            }
        }
    }

    private static string? Str(JsonNode? n) => n is JsonValue v && v.TryGetValue<string>(out var s) && s.Length > 0 ? s : null;

    private static bool? Bool(JsonNode? n) => n is JsonValue v && v.TryGetValue<bool>(out var b) ? b : null;

    private static double? Num(JsonNode? n) => n is JsonValue v && v.TryGetValue<double>(out var d) && double.IsFinite(d) ? d : null;

    private static WindowPlacement? Placement(JsonObject? o)
    {
        if (o is null) return null;
        var l = Num(o["left"]); var t = Num(o["top"]); var w = Num(o["width"]); var h = Num(o["height"]);
        if (l is null || t is null || w is null || h is null) return null;
        if (w < WindowPlacement.MinWidth || h < WindowPlacement.MinHeight || w > 20000 || h > 20000) return null;
        return new WindowPlacement(l.Value, t.Value, w.Value, h.Value, Bool(o["maximized"]) ?? false);
    }
}
