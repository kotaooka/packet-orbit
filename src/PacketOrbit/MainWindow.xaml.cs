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
using PacketOrbit.Core.Clouds;
using PacketOrbit.Core.Geo;
using PacketOrbit.Core.History;
using PacketOrbit.Core.Net;
using PacketOrbit.Core.Settings;
using PacketOrbit.Core.Text;
using PacketOrbit.Core.Update;
using PacketOrbit.Core.Win;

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
    private readonly MmdbAsnLookup? _asnDb;
    private readonly IGeoLookup _geo;
    private readonly IAsnLookup _asn;
    private readonly HistoryStore _history;
    private readonly HistoryRecorder _recorder;
    private Task _historyQueue = Task.CompletedTask;
    private readonly ProcessInfoService _processes = new(new WindowsProcessInspector());
    private readonly DispatcherTimer _purgeTimer = new() { Interval = TimeSpan.FromHours(1) };
    private IReadOnlyList<FlowDto> _current = [];
    private readonly SnapshotBuilder _builder;
    private readonly GeoService _geoService;
    private readonly HostController _controller;
    private readonly HttpClient _http;
    private readonly CloudService _clouds;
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
            _asn = DemoTraffic.Asn;
            DemoTraffic.SeedDns(_dns);
            _history = HistoryStore.InMemory(DemoTraffic.HistoryRows(DateTimeOffset.UtcNow, TimeSpan.FromHours(2)));
        }
        else
        {
            _mmdb = new MmdbGeoLookup(AppPaths.Geo);
            _geo = _mmdb;
            _asnDb = new MmdbAsnLookup(AppPaths.Geo);
            _asn = _asnDb;
            _history = OpenHistory();
        }
        _recorder = new HistoryRecorder(_history, () => _settings.HistoryDays);
        _builder = new SnapshotBuilder(_geo, _dns, _asn);
        _geoService = new GeoService(new GeoDbUpdater(_http, AppPaths.Geo, TimeProvider.System), _settings, Save, TimeProvider.System, () => _geo.IsReady, () => _mmdb?.Reload(), () => _mmdb?.Unload(),
            asn: new GeoDbUpdater(_http, AppPaths.Geo, TimeProvider.System, GeoDbKind.Asn), asnReload: () => _asnDb?.Reload(), asnRelease: () => _asnDb?.Unload(), asnReady: () => _asn.IsReady, lang: () => UiLang);
        _geoService.Changed += () => Dispatcher.BeginInvoke(() => _controller!.SendState());
        _clouds = new CloudService(new CloudFetcher(_http, AppPaths.Clouds, TimeProvider.System), () => App.Demo ? "bundled" : _settings.Clouds, Post, () => UiLang);
        _clouds.Changed += () => Dispatcher.BeginInvoke(() => _controller!.SendState());
        var services = new HostServices
        {
            CloudNote = () => _clouds.Note,
            CurrentFlows = () => _current,
            Describe = _processes.Describe,
            Reveal = RevealInExplorer,
            SaveFile = (name, kind, bytes) => Dispatcher.Invoke(() => SaveWithDialog(name, kind, bytes)),
            CapturePng = () => Dispatcher.Invoke(CapturePngAsync),
            PickHistoryFile = () => Dispatcher.Invoke(PickHistoryFile),
            History = _history,
            CheckUpdate = ct => new UpdateChecker(_http).CheckAsync(_version, ct),
        };
        _controller = new HostController(_settings, _version, () => _geoService.Status, StartGeoDownload, OpenExternal, Post, Save, services);
        _controller.HistoryChanged += PurgeHistory;
        _controller.CloudsChanged += RefreshClouds;
        _controller.ThemeChanged += _ => Dispatcher.BeginInvoke(ApplyTitleBar);
        _controller.Ready += () => { if (_fatal is not null) Post(Messages.ToJson(new FatalMessage(_fatal))); RefreshClouds(); };

        SourceInitialized += (_, _) => ApplyTitleBar();
        Microsoft.Win32.SystemEvents.UserPreferenceChanged += OnUserPreferenceChanged;
        Loaded += async (_, _) => await InitAsync();
        Closing += (_, _) => Shutdown();
        _timer.Tick += (_, _) => Tick();
        _purgeTimer.Tick += (_, _) => { PurgeHistory(); RefreshClouds(); };
    }

    private string UiLang => _controller?.Language ?? Lang.Current(_settings.Language);

    private void RefreshClouds() =>
        _clouds.RefreshAsync().ContinueWith(t => _ = t.Exception, CancellationToken.None, TaskContinuationOptions.OnlyOnFaulted, TaskScheduler.Default);

    private static HistoryStore OpenHistory()
    {
        try { return new HistoryStore(AppPaths.History); }
        catch (Exception) { return HistoryStore.InMemory([]); }
    }

    private void PurgeHistory()
    {
        if (App.Demo || _settings.HistoryDays <= 0) return;
        var before = DateTimeOffset.UtcNow.AddDays(-_settings.HistoryDays);
        QueueHistory(() => _history.Purge(before));
    }

    private void QueueHistory(Action work) =>
        _historyQueue = _historyQueue.ContinueWith(_ => { try { work(); } catch (Exception) { } }, TaskScheduler.Default);

    private static void RevealInExplorer(string path)
    {
        if (!File.Exists(path)) return;
        try { Process.Start(new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"), $"/select,\"{path}\"") { UseShellExecute = false }); }
        catch (System.ComponentModel.Win32Exception) { }
    }

    private string? SaveWithDialog(string name, string kind, byte[] bytes)
    {
        var dlg = new Microsoft.Win32.SaveFileDialog
        {
            FileName = name,
            Filter = Texts.Get(UiLang, kind switch { "csv" => "filter.csv", "png" => "filter.png", _ => "filter.json" }),
            InitialDirectory = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments),
            AddExtension = true,
            OverwritePrompt = true,
        };
        if (dlg.ShowDialog(this) != true) return null;
        File.WriteAllBytes(dlg.FileName, bytes);
        return dlg.FileName;
    }

    private string? PickHistoryFile()
    {
        var dlg = new Microsoft.Win32.OpenFileDialog { Filter = Texts.Get(UiLang, "filter.json"), CheckFileExists = true };
        return dlg.ShowDialog(this) == true ? dlg.FileName : null;
    }

    private async Task<byte[]?> CapturePngAsync()
    {
        if (Web.CoreWebView2 is null) return null;
        using var ms = new MemoryStream();
        await Web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, ms);
        return ms.ToArray();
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
            ShowProblem(Texts.Get(UiLang, "webview.missing"));
            return;
        }
        catch (Exception ex)
        {
            ShowProblem(Texts.Format(UiLang, "webview.failed", ex.Message));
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
        _purgeTimer.Start();
        PurgeHistory();
        if (_geoService.ShouldAutoUpdate) StartGeoDownload();
        else if (_geoService.ShouldFetchAsn) _ = _geoService.FetchAsnAsync(_cts.Token);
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
            _fatal = Texts.Format(UiLang, "capture.failed", ex.Message);
        }
    }

    private void Tick()
    {
        var now = DateTimeOffset.UtcNow;
        if (App.Demo)
        {
            foreach (var e in DemoTraffic.Tick(_demoTick++, now)) _flows.Add(e);
        }
        var all = _builder.Describe(_flows.Snapshot());
        _current = all;
        QueueHistory(() => _recorder.Add(all, now));
        Post(Messages.ToJson(SnapshotBuilder.BuildFrom(all, _controller.Origin, now)));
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
        if (HostController.AllowedUrl(url) is not { } safe) return;
        try { Process.Start(new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"), $"\"{safe}\"") { UseShellExecute = false }); }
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
        _purgeTimer.Stop();
        QueueHistory(_recorder.Flush);
        try { _historyQueue.Wait(TimeSpan.FromSeconds(5)); } catch (AggregateException) { }
        _history.Dispose();
        _mmdb?.Dispose();
        _asnDb?.Dispose();
    }
}
