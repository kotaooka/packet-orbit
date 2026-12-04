using System.ComponentModel;
using System.Diagnostics;
using System.Security.Principal;
using System.Windows;

namespace PacketOrbit;

public partial class App : Application
{
    public static bool Demo { get; private set; }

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
        new MainWindow().Show();
    }

    public static bool IsAdministrator()
    {
        using var id = WindowsIdentity.GetCurrent();
        return new WindowsPrincipal(id).IsInRole(WindowsBuiltInRole.Administrator);
    }
}
