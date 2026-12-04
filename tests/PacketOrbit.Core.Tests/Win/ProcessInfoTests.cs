using PacketOrbit.Core.Win;

namespace PacketOrbit.Core.Tests.Win;

public class ProcessInfoTests
{
    private sealed class FakeInspector : IProcessInspector
    {
        public Dictionary<int, string?> Paths { get; } = [];
        public int SignatureCalls { get; private set; }
        public string? PathOf(int pid) => Paths.GetValueOrDefault(pid);
        public SignatureInfo Signature(string path) { SignatureCalls++; return new SignatureInfo(SignatureStatus.Signed, "Discord Inc."); }
    }

    [Fact]
    public void プロセスIDから場所と署名を返し署名は実行ファイルごとに一度だけ調べる()
    {
        var fake = new FakeInspector { Paths = { [10] = @"C:\Apps\Discord.exe", [11] = @"C:\Apps\discord.EXE" } };
        var svc = new ProcessInfoService(fake);
        var a = svc.Describe(10);
        var b = svc.Describe(11);
        Assert.Equal(@"C:\Apps\Discord.exe", a.Path);
        Assert.Equal(10, a.Pid);
        Assert.Equal(new SignatureInfo(SignatureStatus.Signed, "Discord Inc."), a.Signature);
        Assert.Equal(a.Signature, b.Signature);
        Assert.Equal(1, fake.SignatureCalls);
    }

    [Fact]
    public void 場所が分からないプロセスは場所も署名も無し()
    {
        var svc = new ProcessInfoService(new FakeInspector());
        var r = svc.Describe(99);
        Assert.Null(r.Path);
        Assert.Null(r.Signature);
    }

    [SkippableFact]
    public void 自分のプロセスの場所が分かる()
    {
        Skip.IfNot(OperatingSystem.IsWindows());
        Assert.Equal(Environment.ProcessPath, new WindowsProcessInspector().PathOf(Environment.ProcessId), StringComparer.OrdinalIgnoreCase);
    }

    [SkippableFact]
    public void ファイルに署名が埋め込まれた実行ファイルの発行元が分かる()
    {
        Skip.IfNot(OperatingSystem.IsWindows());
        var dotnet = Environment.GetEnvironmentVariable("DOTNET_HOST_PATH");
        Skip.If(string.IsNullOrEmpty(dotnet) || !File.Exists(dotnet), "dotnet.exe の場所が分からない");
        var s = new WindowsProcessInspector().Signature(dotnet!);
        Assert.Equal(SignatureStatus.Signed, s.Status);
        Assert.Contains("Microsoft", s.Signer);
    }

    [SkippableFact]
    public void カタログで署名されたWindowsの実行ファイルの発行元が分かる()
    {
        Skip.IfNot(OperatingSystem.IsWindows());
        var svchost = Path.Combine(Environment.SystemDirectory, "svchost.exe");
        var s = new WindowsProcessInspector().Signature(svchost);
        Assert.Equal(SignatureStatus.Signed, s.Status);
        Assert.Contains("Microsoft", s.Signer);
    }

    [SkippableFact]
    public void 署名の無い実行ファイルは署名なし()
    {
        Skip.IfNot(OperatingSystem.IsWindows());
        var path = Path.Combine(Path.GetTempPath(), "po-unsigned-" + Guid.NewGuid().ToString("N") + ".exe");
        File.WriteAllBytes(path, [0x4D, 0x5A, .. new byte[4000]]);
        try { Assert.Equal(new SignatureInfo(SignatureStatus.Unsigned, null), new WindowsProcessInspector().Signature(path)); }
        finally { File.Delete(path); }
    }
}
