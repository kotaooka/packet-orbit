using PacketOrbit.Core.Net;

namespace PacketOrbit.Core.Tests.Net;

public class AppNamesTests
{
    [Theory]
    [InlineData("chrome.exe", "chrome", "Chrome")]
    [InlineData("chrome", "chrome", "Chrome")]
    [InlineData("CHROME.EXE", "chrome", "Chrome")]
    [InlineData("msedge.exe", "msedge", "Edge")]
    [InlineData("steamwebhelper.exe", "steam", "Steam")]
    [InlineData("svchost.exe", "svchost", "Windows のサービス")]
    [InlineData("System", "system", "Windows（System）")]
    [InlineData("Discord.exe", "discord", "Discord")]
    [InlineData("foo-bar.exe", "foo-bar", "foo-bar")]
    public void 実行ファイル名から色分けのIDと表示名を作る(string exe, string id, string name)
    {
        var app = AppNames.Resolve(exe);
        Assert.Equal(id, app.Id);
        Assert.Equal(name, app.Name);
    }

    [Fact]
    public void 空の名前は不明として扱う()
    {
        var app = AppNames.Resolve("");
        Assert.Equal("unknown", app.Id);
        Assert.Equal("不明なアプリ", app.Name);
    }
}
