using System.Globalization;

namespace PacketOrbit.Core.Text;

public static class Lang
{
    public static string Resolve(string? setting, CultureInfo ui) =>
        setting is "en" or "ja" ? setting : ui.TwoLetterISOLanguageName == "ja" ? "ja" : "en";

    public static string Current(string? setting) => Resolve(setting, CultureInfo.CurrentUICulture);
}

public sealed class TextException(string key, params object?[] args) : Exception(Texts.Format("ja", key, args))
{
    public string Key { get; } = key;

    public string Localize(string lang) => Texts.Format(lang, Key, args);
}

public static class Texts
{
    private static readonly CultureInfo English = CultureInfo.GetCultureInfo("en-US");

    private static readonly Dictionary<string, (string Ja, string En)> All = new()
    {
        ["uac.declined"] = (
            "packet-orbit は、どのアプリがどこと通信しているかを Windows から受け取るために、管理者として動かす必要があります。\n\nもう一度起動して、確認の画面で「はい」を選んでください。",
            "packet-orbit needs to run as administrator to learn from Windows which apps are talking to where.\n\nStart it again and choose \"Yes\" on the confirmation screen."),
        ["app.alreadyRunning"] = ("packet-orbit はすでに起動しています。開いている画面を使ってください。", "packet-orbit is already running. Use the window that is open."),
        ["webview.missing"] = (
            "画面の表示に使う Microsoft Edge WebView2 ランタイムが見つかりません。\nMicrosoft のサイトから「WebView2 ランタイム」を入れてから、もう一度起動してください。",
            "The Microsoft Edge WebView2 Runtime, which shows the screens, was not found.\nInstall the \"WebView2 Runtime\" from Microsoft's site, then start the app again."),
        ["webview.failed"] = ("画面を準備できませんでした。\n{0}", "Could not prepare the screen.\n{0}"),
        ["capture.failed"] = (
            "Windows から通信の情報を受け取れませんでした。管理者として起動しているか確かめてください。\n（{0}）",
            "Could not receive network information from Windows. Check that the app runs as administrator.\n({0})"),
        ["filter.csv"] = ("CSV（*.csv）|*.csv", "CSV (*.csv)|*.csv"),
        ["filter.png"] = ("PNG 画像（*.png）|*.png", "PNG image (*.png)|*.png"),
        ["filter.json"] = ("packet-orbit の記録（*.json）|*.json", "packet-orbit record (*.json)|*.json"),
        ["notice.failed"] = ("処理できませんでした：{0}", "Could not complete this: {0}"),
        ["notice.pngFailed"] = ("画面を書き出せませんでした。", "Could not save the screen."),
        ["notice.tooMany"] = ("書き出す記録が多すぎます。期間を短くして書き出してください。", "Too many records to export. Choose a shorter period."),
        ["import.tooLarge"] = ("ファイルが大きすぎて読み込めません。", "The file is too large to load."),
        ["import.readFailed"] = ("ファイルを読めませんでした：{0}", "Could not read the file: {0}"),
        ["import.noPermission"] = ("ファイルを読む権限がありません。", "You do not have permission to read the file."),
        ["history.notJson"] = ("packet-orbit の記録ファイルではありません（JSON として読めません）。", "This is not a packet-orbit record file (it cannot be read as JSON)."),
        ["history.notFile"] = ("packet-orbit の記録ファイルではありません。", "This is not a packet-orbit record file."),
        ["history.badVersion"] = ("記録ファイルの版が分かりません。", "The format version of the record file is unknown."),
        ["history.newer"] = (
            "新しい版（{0}）の packet-orbit で書き出された記録です。packet-orbit を更新してから読み込んでください。",
            "This record was written by a newer packet-orbit (format {0}). Update packet-orbit, then load it again."),
        ["history.empty"] = ("記録ファイルに中身がありません。", "The record file is empty."),
        ["geo.http"] = ("配布元がエラーを返しました（{0}）。時間をおいて試してください。", "The download server returned an error ({0}). Try again later."),
        ["geo.offline"] = ("インターネットにつながらないか、配布元が応答しません。", "No internet connection, or the download server is not responding."),
        ["geo.timeout"] = ("時間内に取り込めませんでした。時間をおいて試してください。", "The download did not finish in time. Try again later."),
        ["geo.save"] = ("位置データのファイルを保存できませんでした。空き容量を確かめてください。", "Could not save the location data. Check the free disk space."),
        ["geo.unknown"] = ("原因の分からないエラーで取り込めませんでした。", "The download failed for an unknown reason."),
        ["geo.notFound"] = ("位置データのファイルが見つかりませんでした", "The location data file was not found"),
        ["geo.badFile"] = ("取得したファイルが位置データの形式ではありません", "The downloaded file is not location data"),
        ["clouds.using"] = ("{0}（UTC）の衛星画像を使っています。", "Using the satellite image from {0} (UTC)."),
        ["clouds.bundledFallback"] = ("昨日の雲を取得できなかったため、同梱の雲を使っています（{0}）。", "Could not get yesterday's clouds, so the bundled clouds are shown ({0})."),
        ["clouds.oldFallback"] = ("昨日の雲を取得できなかったため、{0}（UTC）の衛星画像を使っています（{1}）。", "Could not get yesterday's clouds, so the satellite image from {0} (UTC) is used ({1})."),
        ["clouds.http"] = ("サーバーの応答 {0}", "server responded {0}"),
        ["clouds.offline"] = ("接続できません", "cannot connect"),
        ["clouds.timeout"] = ("時間切れ", "timed out"),
        ["clouds.save"] = ("保存できません", "cannot save"),
        ["clouds.notImage"] = ("取得したファイルが画像ではありません", "the downloaded file is not an image"),
        ["clouds.empty"] = ("画像がほとんど空でした", "the image was almost empty"),
        ["place.private"] = ("家庭内ネットワーク", "Local network"),
        ["place.unknown"] = ("場所不明", "Unknown location"),
        ["app.explorer"] = ("エクスプローラー", "File Explorer"),
        ["app.svchost"] = ("Windows のサービス", "Windows services"),
        ["app.system"] = ("Windows（System）", "Windows (System)"),
        ["app.search"] = ("Windows の検索", "Windows Search"),
        ["app.unknown"] = ("不明なアプリ", "Unknown app"),
        ["csv.time"] = ("時刻", "Time"),
        ["csv.app"] = ("アプリ", "App"),
        ["csv.exe"] = ("実行ファイル", "Executable"),
        ["csv.host"] = ("ホスト名", "Host name"),
        ["csv.ip"] = ("IP アドレス", "IP address"),
        ["csv.country"] = ("国", "Country"),
        ["csv.city"] = ("都市", "City"),
        ["csv.org"] = ("運営元", "Operator"),
        ["csv.proto"] = ("方式", "Protocol"),
        ["csv.port"] = ("ポート", "Port"),
        ["csv.downRate"] = ("受信（B/s）", "Received (B/s)"),
        ["csv.upRate"] = ("送信（B/s）", "Sent (B/s)"),
        ["csv.totalDown"] = ("通算の受信（B）", "Total received (B)"),
        ["csv.totalUp"] = ("通算の送信（B）", "Total sent (B)"),
        ["csv.firstSeen"] = ("最初に確認した時刻", "First seen"),
        ["csv.down"] = ("受信（B）", "Received (B)"),
        ["csv.up"] = ("送信（B）", "Sent (B)"),
        ["list.sep"] = ("・", " / "),
        ["update.http"] = ("サーバーがエラーを返しました（{0}）。", "The server responded with an error ({0})."),
        ["update.offline"] = ("インターネットにつながらないか、GitHub が応答しません。", "No internet connection, or GitHub is not responding."),
        ["update.timeout"] = ("時間内に確かめられませんでした。", "The check did not finish in time."),
        ["update.invalid"] = ("GitHub の応答を読めませんでした。", "Could not read GitHub's response."),
    };

    public static IEnumerable<string> Keys => All.Keys;

    public static string Get(string lang, string key) =>
        All.TryGetValue(key, out var t) ? (lang == "en" ? t.En : t.Ja) : key;

    public static string Format(string lang, string key, params object?[] args) =>
        string.Format(CultureInfo.InvariantCulture, Get(lang, key), args);

    public static string Date(string lang, DateOnly d) =>
        lang == "en" ? d.ToString("MMM d, yyyy", English) : d.ToString("yyyy年M月d日", CultureInfo.InvariantCulture);
}

public static class Names
{
    private static readonly HashSet<string> LocalizedApps = ["explorer", "svchost", "system", "search", "unknown"];

    public static string App(string app, string appName, string lang) =>
        lang == "en" && LocalizedApps.Contains(app) ? Texts.Get("en", "app." + app) : appName;

    public static string Country(string? cc, string kind, string country, string lang)
    {
        if (lang != "en") return country;
        if (kind == "private") return Texts.Get("en", "place.private");
        if (cc is { Length: 2 })
        {
            try { return new RegionInfo(cc).EnglishName; }
            catch (ArgumentException) { }
        }
        return country == Texts.Get("ja", "place.unknown") ? Texts.Get("en", "place.unknown") : country;
    }
}
