using System.ComponentModel;
using System.Diagnostics;
using System.Security.Principal;
using System.Windows;
using PacketOrbit.Core.Settings;
using PacketOrbit.Core.Text;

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
                MessageBox.Show(Texts.Get(StartupLanguage(), "uac.declined"), "packet-orbit", MessageBoxButton.OK, MessageBoxImage.Information);
            }
            Shutdown();
            return;
        }
        if (!Demo)
        {
            _single = new Mutex(true, @"Local\packet-orbit-capture", out var first);
            if (!first)
            {
                MessageBox.Show(Texts.Get(StartupLanguage(), "app.alreadyRunning"), "packet-orbit", MessageBoxButton.OK, MessageBoxImage.Information);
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

    private static string StartupLanguage() => Lang.Current(new SettingsStore(AppPaths.Settings).Load().Language);

    public static bool IsAdministrator()
    {
        using var id = WindowsIdentity.GetCurrent();
        return new WindowsPrincipal(id).IsInRole(WindowsBuiltInRole.Administrator);
    }
}
