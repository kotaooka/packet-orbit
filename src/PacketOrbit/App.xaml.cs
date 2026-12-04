using System.ComponentModel;
using System.Diagnostics;
using System.Security.Principal;
using System.Windows;

namespace PacketOrbit;

public partial class App : Application
{
    public static bool Demo { get; private set; }

    private Mutex? _single;

    protected override void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);
        Demo = e.Args.Contains("--demo", StringComparer.OrdinalIgnoreCase);
        if (!Demo && !IsAdministrator())
        {
            try
            {
                Process.Start(new ProcessStartInfo(Environment.ProcessPath!) { UseShellExecute = true, Verb = "runas", Arguments = string.Join(' ', e.Args) });
            }
            catch (Win32Exception)
            {
                MessageBox.Show(
                    "packet-orbit は、どのアプリがどこと通信しているかを Windows から受け取るために、管理者として動かす必要があります。\n\nもう一度起動して、確認の画面で「はい」を選んでください。",
                    "packet-orbit", MessageBoxButton.OK, MessageBoxImage.Information);
            }
            Shutdown();
            return;
        }
        if (!Demo)
        {
            _single = new Mutex(true, @"Local\packet-orbit-capture", out var first);
            if (!first)
            {
                MessageBox.Show("packet-orbit はすでに起動しています。開いている画面を使ってください。", "packet-orbit", MessageBoxButton.OK, MessageBoxImage.Information);
                Shutdown();
                return;
            }
        }
        new MainWindow().Show();
    }

    protected override void OnExit(ExitEventArgs e)
    {
        _single?.Dispose();
        base.OnExit(e);
    }

    public static bool IsAdministrator()
    {
        using var id = WindowsIdentity.GetCurrent();
        return new WindowsPrincipal(id).IsInRole(WindowsBuiltInRole.Administrator);
    }
}
