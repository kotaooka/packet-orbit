# 開発の手順

## 構成

| 場所 | 中身 |
|---|---|
| `src/PacketOrbit.Core/` | Windows に依存しない部分（net9.0）。IP の分類、通信量の集計、アプリ名、DNS の記録、位置データと運営元（ASN）の読み取りと取得（`Geo/`）、通信の記録（`History/`：SQLite への保存・期間での削除・JSON の読み書き）、CSV の書き出し（`Export/`）、プロセスの実行ファイルと署名（`Win/ProcessInfo`）、設定、都市の一覧、画面とのメッセージ、画面からのメッセージの処理（`App/HostController`）、位置データの状態（`App/GeoService`）、デモ用のデータ（`App/DemoTraffic`） |
| `src/PacketOrbit/` | WPF のアプリ本体（net9.0-windows）。WebView2 の窓、ETW の受け取り（`EtwCapture`）、起動時の管理者の確認 |
| `tests/PacketOrbit.Core.Tests/` | Core の単体テスト（xUnit） |
| `web/` | アプリの画面（three.js）。`web/src/main.js` が入口。見方は `globe.js`（地球儀）・`mapview.js`（世界地図）・`flowview.js`（流れの図、d3-sankey）の 3 つで、同じ形のメソッドを持つ。検索・ランキング・カードの文言などの計算は `model.js`、国の判定は `countries.js`、太陽の位置と夜側は `sun.js`。WebView2 の外で開くとデモ用のデータで動く（`?demo=live|static|empty|first-run|nogeo`）。デモの記録は `demohistory.js` が 2 時間分を作る。画面の文言は `i18n.js` の表（日本語と英語の組）にまとめ、HTML は `data-i18n` などの属性で引く。デモでは `&lang=en|ja`（言語の設定）・`&ui=en|ja`（Windows の表示言語の代わり）・`&update=available|error`（更新の確認の結果）も付けられる |
| `site/` | 紹介サイト。日本語の `index.html`（既定）と英語の `en/index.html`。`ja/index.html` は前の日本語のページの URL から `/` へ移すだけのページ。`web/src/` の地球儀を共有している。カードの文言は `site/src/site.js` で `<html lang>` に合わせて切り替える |
| `tests/web/` | 画面の自動テスト（node:test＋Playwright） |
| `scripts/` | ビルド（`build-web.mjs`・`build-site.mjs`）、スクリーンショットと録画（`shoot-app.mjs`・`shoot-site.mjs`）、アイコン（`make-icon.mjs`）、検査（`check-web.mjs`・`check-leaks.py`） |
| `design/` | デザインの案と決定（`decision.md`）、アイコン、スクリーンショット |

## 準備

.NET 9 SDK、Node.js 22 以上、Microsoft Edge（Playwright の画面のテストで使う）。

```powershell
npm ci
```

## よく使うコマンド

```powershell
dotnet test
```

```powershell
npm test
```

画面のテスト（`npm test`）は地球儀を WebGL で描くため、GPU のない GitHub Actions の Windows では 1 件 30 秒ほどかかり、上限に収まらない。そのため CI とリリースでは C# のテストと画面のビルドだけを行い、画面のテストは push の前に手元で流して、結果を PR に書く。

```powershell
node scripts/build-web.mjs
```

```powershell
dotnet run --project src/PacketOrbit -- --demo
```

```powershell
node scripts/build-site.mjs
```

- `dotnet build` は `web/`・`scripts/build-web.mjs`・`VERSION`・`package-lock.json` が `dist/web/index.html` より新しいとき `build-web.mjs` を自動で動かす
- 画面だけを見るときは `dist/web` を `python -m http.server` などで配信し、`?demo=live` を付けて開く（ES モジュールは file:// では動かない）
- `--demo` は管理者でなくても動き、ETW の代わりに `DemoTraffic` を流す。設定は `settings-demo.json` に分けて保存する
- `--devtools` を付けると WebView2 の開発者ツールが開ける
- 実際の DB-IP のファイルで位置の読み取りを確かめるテストは、環境変数 `PACKET_ORBIT_TEST_GEO_DIR` に mmdb のあるフォルダーを入れたときだけ動く

## 画面とアプリのやりとり

WebView2 の `postMessage` で JSON を送り合う。型は `src/PacketOrbit.Core/Bridge/Messages.cs`。

- アプリ → 画面：`snapshot`（1 秒ごとの通信の一覧と合計）、`state`（版番号・テーマ・表示・アプリの並べ方・地球の見た目と雲・雲の取得の説明 `cloudNote`・出発点・位置データと記録の状態・都市の一覧）、`clouds {src, date}`（昨日の雲の画像の data URL。`src` が null なら同梱の雲）、`timeline`・`historyAt`・`series`（記録の再生）、`totals`（期間の相手ごとの合計）、`procInfo`（実行ファイルと署名）、`saved`・`notice`（保存の結果と知らせ）、`fatal`
- 画面 → アプリ：`ready`、`setOrigin {id}`、`setTheme {theme}`、`setView {view}`、`setAppSort {sort: rate|name|count}`、`setEarth {earth: real|art}`、`setClouds {clouds: bundled|live|off}`、`setHistory {days}`、`geo {action: download|decline}`、`openUrl {url}`、`procInfo {id}`、`reveal {id}`、`exportNow {format}`、`history {action: timeline|at|series|totals|export|import|close|clear, ...}`
- `openUrl` は `HostController.IsAllowedUrl` が許す https の URL（このリポジトリと db-ip.com）だけを既定のブラウザで開く

画面は仮想ホスト `https://app.packet-orbit.localhost/` で読み込み、それ以外へのページの移動は止める。

## ETW

- `packet-orbit-net`：カーネルの NetworkTCPIP（TCP と UDP、IPv4 と IPv6 の送受信）
- `packet-orbit-dns`：`Microsoft-Windows-DNS-Client` のイベント 3008（QueryName と QueryResults）
- 相手のアドレスは、イベントの送信元と宛先のうち PC 自身のアドレスでない方を使う
- 終了時にセッションを止める。異常終了で残ったセッションは、次の起動で同じ名前のセッションを作り直すときに止まる

## リリース

- 発行物は単一ファイルの `packet-orbit.exe` に、`wwwroot/`（画面）と TraceEvent の DLL・`amd64/`（ETW のネイティブ部品）を添えた形。TraceEvent はネイティブ部品を自分の DLL の隣から読むため、単一ファイルに入れない（`PacketOrbit.csproj` の `KeepTraceEventOnDisk`）

- `VERSION` を上げた PR を main にマージすると、`.github/workflows/release.yml` が C# のテスト・`build-web.mjs`・`dotnet publish`（win-x64、自己完結、単一ファイル）を行い、`packet-orbit-vX.Y.Z-win-x64.zip` を Release に付ける
- `site/`・`web/`・`VERSION` を変えて main にマージすると、`.github/workflows/pages.yml` が紹介サイトを公開する
- 手元で同じものを作るとき：

```powershell
node scripts/build-web.mjs; dotnet publish src/PacketOrbit/PacketOrbit.csproj -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -o publish/packet-orbit
```

## スクリーンショットと録画

```powershell
node scripts/shoot-app.mjs
```

```powershell
node scripts/shoot-site.mjs shots
```

`shoot-site.mjs video` は紹介サイトに載せる画面の録画（`site/assets/demo.webm`）を作り直す。`shoot-site.mjs scroll` はサイト全体をスクロールした録画を `design/shots/site/` に作る（Git には入れない）。

## 地球の画像

- `web/assets/earth/` の 3 枚は NASA の画像で、ビルドで `wwwroot/assets/earth/` と紹介サイトの `assets/earth/` に写す
  - `day.jpg`：GIBS の `BlueMarble_ShadedRelief_Bathymetry`（4096×2048）
  - `night.jpg`：GIBS の `VIIRS_Black_Marble`（4096×2048）
  - `small/`：紹介サイト用の軽い版。`day.jpg`・`night.jpg` は 2048×1024、`clouds.jpg` は 1024×512（同じレイヤーと日付）
  - `clouds.jpg`：GIBS の VIIRS の true color（2025-03-20、2048×1024）。雲は `web/src/clouds.js` で、白く色が薄く、昼の画像より明るい所だけを取り出す
- 取り直すときは GIBS の WMS（`https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi`）から `BBOX=-90,-180,90,180`・`CRS=EPSG:4326` で取る
- 紹介サイトの共有カード（英語の `site/assets/og.jpg`・日本語の `og-ja.jpg`、1200×630）は `node scripts/og-image.mjs` で作り直す
