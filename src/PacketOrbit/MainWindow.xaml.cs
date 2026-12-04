using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Interop;
using System.Windows;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Core;
using PacketOrbit.Core.App;
using PacketOrbit.Core.Bridge;
using PacketOrbit.Core.Geo;
using PacketOrbit.Core.Net;
using PacketOrbit.Core.Settings;

namespace PacketOrbit;

public partial class MainWindow : Window
{
    private const string HostName = "app.packet-orbit.localhost";
    private static readonly string AppOrigin = $"https://{HostName}/";

    private readonly string _version = typeof(MainWindow).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion ?? "0.0.0";
    private readonly SettingsStore _store = new(AppPaths.Settings);
    private readonly AppSettings _settings;
    private readonly DnsCache _dns = new(TimeProvider.System);
    private readonly FlowAggregator _flows = new(TimeProvider.System);
    private readonly MmdbGeoLookup? _mmdb;
    private readonly IGeoLookup _geo;
    private readonly SnapshotBuilder _builder;
    private readonly GeoService _geoService;
    private readonly HostController _controller;
    private readonly HttpClient _http;
    private readonly CancellationTokenSource _cts = new();
    private readonly DispatcherTimer _timer = new() { Interval = TimeSpan.FromSeconds(1) };
    private EtwCapture? _capture;
    private string? _fatal;
    private int _demoTick;

    public MainWindow()
    {
        InitializeComponent();
        _settings = _store.Load();
        RestorePlacement();

        _http = new HttpClient { Timeout = TimeSpan.FromMinutes(10) };
        _http.DefaultRequestHeaders.UserAgent.ParseAdd($"packet-orbit/{_version}");
        if (App.Demo)
        {
            _geo = DemoTraffic.Geo;
            DemoTraffic.SeedDns(_dns);
        }
        else
        {
            _mmdb = new MmdbGeoLookup(AppPaths.Geo);
            _mmdb.Reload();
            _geo = _mmdb;
        }
        _builder = new SnapshotBuilder(_geo, _dns);
        _geoService = new GeoService(new GeoDbUpdater(_http, AppPaths.Geo, TimeProvider.System), _settings, Save, TimeProvider.System, () => _geo.IsReady, () => _mmdb?.Reload(), () => _mmdb?.Unload());
        _geoService.Changed += () => Dispatcher.BeginInvoke(() => _controller!.SendState());
        _controller = new HostController(_settings, _version, () => _geoService.Status, StartGeoDownload, OpenExternal, Post, Save);
        _controller.ThemeChanged += _ => Dispatcher.BeginInvoke(ApplyTitleBar);
        _controller.Ready += () => { if (_fatal is not null) Post(Messages.ToJson(new FatalMessage(_fatal))); };

        SourceInitialized += (_, _) => ApplyTitleBar();
        Microsoft.Win32.SystemEvents.UserPreferenceChanged += OnUserPreferenceChanged;
        Loaded += async (_, _) => await InitAsync();
        Closing += (_, _) => Shutdown();
        _timer.Tick += (_, _) => Tick();
    }

    private async Task InitAsync()
    {
        try
        {
            var env = await CoreWebView2Environment.CreateAsync(null, AppPaths.WebView);
            await Web.EnsureCoreWebView2Async(env);
        }
        catch (WebView2RuntimeNotFoundException)
        {
            ShowProblem("画面の表示に使う Microsoft Edge WebView2 ランタイムが見つかりません。\nMicrosoft のサイトから「WebView2 ランタイム」を入れてから、もう一度起動してください。");
            return;
        }
        catch (Exception ex)
        {
            ShowProblem($"画面を準備できませんでした。\n{ex.Message}");
            return;
        }

        var core = Web.CoreWebView2;
        var s = core.Settings;
        s.AreDevToolsEnabled = Environment.GetCommandLineArgs().Contains("--devtools");
        s.AreDefaultContextMenusEnabled = false;
        s.IsStatusBarEnabled = false;
        s.IsPasswordAutosaveEnabled = false;
        s.IsGeneralAutofillEnabled = false;
        s.AreBrowserAcceleratorKeysEnabled = false;
        s.IsReputationCheckingRequired = false;
        core.SetVirtualHostNameToFolderMapping(HostName, AppPaths.Web, CoreWebView2HostResourceAccessKind.Deny);
        core.NavigationStarting += (_, e) =>
        {
            if (e.Uri.StartsWith(AppOrigin, StringComparison.OrdinalIgnoreCase)) return;
            e.Cancel = true;
            OpenExternal(e.Uri);
        };
        core.NewWindowRequested += (_, e) =>
        {
            e.Handled = true;
            OpenExternal(e.Uri);
        };
        core.WebMessageReceived += (_, e) =>
        {
            if (!e.Source.StartsWith(AppOrigin, StringComparison.OrdinalIgnoreCase)) return;
            _controller.Handle(e.WebMessageAsJson);
        };

        StartCapture();
        core.Navigate(AppOrigin + "index.html");
        _timer.Start();
        if (_geoService.ShouldAutoUpdate) StartGeoDownload();
    }

    private void StartCapture()
    {
        if (App.Demo) return;
        try
        {
            _capture = EtwCapture.Start(_flows.Add, _dns.Record);
        }
        catch (Exception ex)
        {
            _fatal = $"Windows から通信の情報を受け取れませんでした。管理者として起動しているか確かめてください。\n（{ex.Message}）";
        }
    }

    private void Tick()
    {
        var now = DateTimeOffset.UtcNow;
        if (App.Demo)
        {
            foreach (var e in DemoTraffic.Tick(_demoTick++, now)) _flows.Add(e);
        }
        Post(Messages.ToJson(_builder.Build(_flows.Snapshot(), _controller.Origin, now)));
    }

    private void StartGeoDownload() => _ = _geoService.DownloadAsync(_cts.Token);

    private void Post(string json)
    {
        if (!Dispatcher.CheckAccess()) { Dispatcher.BeginInvoke(() => Post(json)); return; }
        try { Web.CoreWebView2?.PostWebMessageAsJson(json); }
        catch (InvalidOperationException) { }
    }

    private static void OpenExternal(string url)
    {
        if (!HostController.IsAllowedUrl(url)) return;
        try { Process.Start(new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"), $"\"{url}\"") { UseShellExecute = false }); }
        catch (System.ComponentModel.Win32Exception) { }
    }

    private readonly object _saveLock = new();

    private void Save(AppSettings s)
    {
        try { lock (_saveLock) _store.Save(s); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    private void ShowProblem(string text)
    {
        Web.Visibility = Visibility.Collapsed;
        Problem.Text = text;
        Problem.Visibility = Visibility.Visible;
    }

    private void OnUserPreferenceChanged(object? sender, Microsoft.Win32.UserPreferenceChangedEventArgs e) => Dispatcher.BeginInvoke(ApplyTitleBar);

    private void ApplyTitleBar() => SetDarkTitleBar(_settings.Theme switch { "light" => false, "dark" => true, _ => !SystemUsesLightTheme() });

    private static bool SystemUsesLightTheme()
    {
        using var key = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize");
        return key?.GetValue("AppsUseLightTheme") is int v && v != 0;
    }

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

    private void SetDarkTitleBar(bool dark)
    {
        var hwnd = new WindowInteropHelper(this).Handle;
        if (hwnd == IntPtr.Zero) return;
        var v = dark ? 1 : 0;
        DwmSetWindowAttribute(hwnd, 20, ref v, sizeof(int));
        Background = new System.Windows.Media.SolidColorBrush(dark ? System.Windows.Media.Color.FromRgb(0x0C, 0x0A, 0x26) : System.Windows.Media.Color.FromRgb(0xEE, 0xEB, 0xFA));
    }

    private void RestorePlacement()
    {
        if (_settings.Window is not { } w) return;
        var vx = SystemParameters.VirtualScreenLeft;
        var vy = SystemParameters.VirtualScreenTop;
        var vw = SystemParameters.VirtualScreenWidth;
        var vh = SystemParameters.VirtualScreenHeight;
        var visible = w.Left + 120 <= vx + vw && w.Left + w.Width - 120 >= vx && w.Top >= vy - 8 && w.Top + 40 <= vy + vh;
        if (!visible) return;
        WindowStartupLocation = WindowStartupLocation.Manual;
        Left = w.Left;
        Top = w.Top;
        Width = w.Width;
        Height = w.Height;
        if (w.Maximized) WindowState = WindowState.Maximized;
    }

    private void Shutdown()
    {
        _timer.Stop();
        Microsoft.Win32.SystemEvents.UserPreferenceChanged -= OnUserPreferenceChanged;
        var b = WindowState == WindowState.Normal ? new Rect(Left, Top, ActualWidth, ActualHeight) : RestoreBounds;
        if (b.Width >= WindowPlacement.MinWidth && b.Height >= WindowPlacement.MinHeight)
        {
            _settings.Window = new WindowPlacement(b.Left, b.Top, b.Width, b.Height, WindowState == WindowState.Maximized);
            Save(_settings);
        }
        _cts.Cancel();
        _capture?.Dispose();
        _mmdb?.Dispose();
    }
}
