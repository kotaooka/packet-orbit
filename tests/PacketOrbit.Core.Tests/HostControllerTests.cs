using System.Text.Json;
using PacketOrbit.Core.App;
using PacketOrbit.Core.Bridge;
using PacketOrbit.Core.Settings;

namespace PacketOrbit.Core.Tests;

public class HostControllerTests
{
    private sealed class Fixture
    {
        public AppSettings Settings { get; } = new();
        public List<string> Sent { get; } = [];
        public List<string> Opened { get; } = [];
        public int Saves { get; private set; }
        public int Downloads { get; private set; }
        public GeoStatusDto Geo { get; set; } = new("missing", null, null, null);
        public HostController Controller { get; }

        public Fixture()
        {
            Controller = new HostController(Settings, "1.2.3", () => Geo, () => Downloads++, u => Opened.Add(u), s => Sent.Add(s), _ => Saves++);
        }

        public JsonElement Last(string type) => Sent.Select(s => JsonDocument.Parse(s).RootElement).Last(e => e.GetProperty("type").GetString() == type);
    }

    [Fact]
    public void Ready_sends_state_with_version_cities_and_needs_origin()
    {
        var f = new Fixture();
        f.Controller.Handle("""{"type":"ready"}""");
        var s = f.Last("state");
        Assert.Equal("1.2.3", s.GetProperty("version").GetString());
        Assert.True(s.GetProperty("needsOrigin").GetBoolean());
        Assert.Equal(Cities.All.Count, s.GetProperty("cities").GetArrayLength());
        Assert.Equal("missing", s.GetProperty("geo").GetProperty("status").GetString());
    }

    [Fact]
    public void SetOrigin_with_known_city_saves_and_resends_state()
    {
        var f = new Fixture();
        f.Controller.Handle("""{"type":"setOrigin","id":"osaka"}""");
        Assert.Equal("osaka", f.Settings.OriginId);
        Assert.Equal(1, f.Saves);
        Assert.False(f.Last("state").GetProperty("needsOrigin").GetBoolean());
        Assert.Equal("osaka", f.Controller.Origin?.Id);
    }

    [Fact]
    public void SetOrigin_with_unknown_city_is_ignored()
    {
        var f = new Fixture();
        f.Controller.Handle("""{"type":"setOrigin","id":"atlantis"}""");
        Assert.Null(f.Settings.OriginId);
        Assert.Equal(0, f.Saves);
    }

    [Theory]
    [InlineData("light", "light")]
    [InlineData("dark", "dark")]
    [InlineData("purple", "system")]
    public void SetTheme_accepts_only_known_values(string theme, string expected)
    {
        var f = new Fixture();
        f.Controller.Handle($$"""{"type":"setTheme","theme":"{{theme}}"}""");
        Assert.Equal(expected, f.Settings.Theme);
    }

    [Fact]
    public void Geo_download_starts_download_and_decline_is_saved()
    {
        var f = new Fixture();
        f.Controller.Handle("""{"type":"geo","action":"download"}""");
        Assert.Equal(1, f.Downloads);
        f.Controller.Handle("""{"type":"geo","action":"decline"}""");
        Assert.True(f.Settings.GeoDeclined);
        Assert.Equal(1, f.Saves);
    }

    [Theory]
    [InlineData("https://github.com/kotaooka/packet-orbit", true)]
    [InlineData("https://github.com/kotaooka/packet-orbit/releases", true)]
    [InlineData("https://db-ip.com", true)]
    [InlineData("https://db-ip.com/", true)]
    [InlineData("http://github.com/kotaooka/packet-orbit", false)]
    [InlineData("https://github.com/someone-else", false)]
    [InlineData("https://github.com.evil.example/kotaooka/packet-orbit", false)]
    [InlineData("file:///C:/Windows/System32/calc.exe", false)]
    [InlineData("not a url", false)]
    [InlineData("https://github.com/kotaooka/packet-orbit/\" \"C:/Windows/System32/calc.exe", false)]
    [InlineData("https://github.com/kotaooka/packet-orbit/ x", false)]
    [InlineData("https://github.com/kotaooka/packet-orbit/	x", false)]
    public void OpenUrl_only_opens_allowed_https_urls(string url, bool opened)
    {
        var f = new Fixture();
        f.Controller.Handle(JsonSerializer.Serialize(new { type = "openUrl", url }));
        Assert.Equal(opened, f.Opened.Count == 1);
    }

    [Theory]
    [InlineData("https://github.com/kotaooka/packet-orbit", "https://github.com/kotaooka/packet-orbit")]
    [InlineData("https://GitHub.com/kotaooka/packet-orbit/releases/latest", "https://github.com/kotaooka/packet-orbit/releases/latest")]
    [InlineData("https://db-ip.com", "https://db-ip.com/")]
    [InlineData("https://github.com/kotaooka/packet-orbit/issues?q=a%20b", "https://github.com/kotaooka/packet-orbit/issues?q=a%20b")]
    public void OpenUrl_passes_the_url_in_the_form_that_was_checked(string url, string expected)
    {
        var f = new Fixture();
        f.Controller.Handle(JsonSerializer.Serialize(new { type = "openUrl", url }));
        Assert.Equal(expected, Assert.Single(f.Opened));
        Assert.Equal(expected, HostController.AllowedUrl(url));
    }

    [Theory]
    [InlineData("")]
    [InlineData("{")]
    [InlineData("[]")]
    [InlineData("""{"type":42}""")]
    [InlineData("""{"type":"setOrigin"}""")]
    [InlineData("""{"type":"unknown"}""")]
    public void Broken_messages_are_ignored(string json)
    {
        var f = new Fixture();
        f.Controller.Handle(json);
        Assert.Empty(f.Sent);
        Assert.Equal(0, f.Saves);
    }

    [Fact]
    public void Origin_comes_from_settings()
    {
        var f = new Fixture();
        f.Settings.OriginId = "sapporo";
        Assert.Equal("sapporo", f.Controller.Origin?.Id);
    }
}
