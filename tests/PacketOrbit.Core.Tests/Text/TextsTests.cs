using System.Globalization;
using System.Text.RegularExpressions;
using PacketOrbit.Core.Text;

namespace PacketOrbit.Core.Tests.Text;

public class TextsTests
{
    private static readonly Regex Japanese = new("[\u3040-\u30ff\u3400-\u9fff\uff01-\uff60]");

    [Theory]
    [InlineData("auto", "ja-JP", "ja")]
    [InlineData("auto", "en-US", "en")]
    [InlineData("auto", "de-DE", "en")]
    [InlineData("auto", "", "en")]
    [InlineData("en", "ja-JP", "en")]
    [InlineData("ja", "en-US", "ja")]
    [InlineData("fr", "ja-JP", "ja")]
    [InlineData(null, "en-GB", "en")]
    public void 自動は表示言語が日本語なら日本語で_それ以外は英語(string? setting, string culture, string expected)
    {
        Assert.Equal(expected, Lang.Resolve(setting, new CultureInfo(culture)));
    }

    [Fact]
    public void どの項目も日本語と英語の両方があり_英語に日本語の文字が無い()
    {
        Assert.NotEmpty(Texts.Keys);
        foreach (var key in Texts.Keys)
        {
            Assert.False(string.IsNullOrWhiteSpace(Texts.Get("ja", key)), key);
            var en = Texts.Get("en", key);
            Assert.False(string.IsNullOrWhiteSpace(en), key);
            Assert.False(Japanese.IsMatch(en), $"{key}: {en}");
        }
    }

    [Fact]
    public void 引数を入れて言語ごとの文を作る()
    {
        Assert.Equal("Could not read the file: busy", Texts.Format("en", "import.readFailed", "busy"));
        Assert.Equal("ファイルを読めませんでした：busy", Texts.Format("ja", "import.readFailed", "busy"));
    }

    [Fact]
    public void 日付は言語ごとの書き方にする()
    {
        var d = new DateOnly(2026, 12, 3);
        Assert.Equal("2026年12月3日", Texts.Date("ja", d));
        Assert.Equal("Dec 3, 2026", Texts.Date("en", d));
    }

    [Fact]
    public void 文言の例外は表の項目と引数を持つ()
    {
        var e = new TextException("history.newer", 3);
        Assert.Equal("This record was written by a newer packet-orbit (format 3). Update packet-orbit, then load it again.", e.Localize("en"));
        Assert.Equal("history.newer", e.Key);
    }
}
