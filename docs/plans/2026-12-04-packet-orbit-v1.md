# packet-orbit 初版 実装計画

- 仕様：SPEC.md（全体）
- 目的：管理者で起動すると PC の通信先が地球儀に描かれる Windows アプリと、その紹介サイト・README を作り、v1.0.0 として公開する
- 方針：判定・集計・位置・設定などの処理は UI を持たない `PacketOrbit.Core` に置いてテストで固める。画面は `web/` の 1 つの HTML・JS で作り、アプリ（WebView2）と紹介サイト（デモ用のデータ）で共有する。ETW と WebView2 は薄い `PacketOrbit`（WPF）に閉じ込める

## 全体の制約

- .NET 9（`net9.0` と `net9.0-windows`）、Windows 11 x64
- 外部への送信は download.db-ip.com からの位置データの取得だけ。画面の部品（three.js・地図の輪郭・書体）はすべて同梱する
- 設定ファイルは `%APPDATA%\packet-orbit\settings.json`、`schemaVersion: 1`。書き込みは一時ファイルから置き換える
- 画面は `design/decision.md`（B 案「軌道」、Zen Kaku Gothic New＋Outfit）。モックアップ `design/mock/` の見た目を引き継ぐ
- 画面と裏側のやり取りは WebView2 の `postMessage` で JSON を送る。形は下の「やり取りの形」

## やり取りの形

裏側から画面へ：

```json
{ "type": "snapshot", "at": "2026-12-04T12:00:00Z",
  "origin": { "id": "tokyo", "name": "東京", "lat": 35.68, "lon": 139.69 },
  "totals": { "down": 12100000, "up": 2400000, "count": 11 },
  "flows": [ { "id": "chrome|142.250.196.110", "app": "chrome", "appName": "Chrome", "exe": "chrome.exe",
               "ip": "142.250.196.110", "host": "rr3.googlevideo.com", "ports": [443], "protos": ["UDP"],
               "kind": "public", "country": "日本", "city": "東京", "lat": 35.68, "lon": 139.69,
               "down": 5800000, "up": 140000, "idle": 0 } ] }
{ "type": "state", "version": "1.0.0", "theme": "system", "originId": "tokyo", "needsOrigin": false,
  "geo": { "status": "ready|missing|downloading|declined|error", "updated": "2026-12-01", "progress": 0.4, "message": "" },
  "cities": [ { "id": "tokyo", "name": "東京", "country": "日本", "lat": 35.68, "lon": 139.69 } ] }
{ "type": "fatal", "message": "通信の記録を始められませんでした（…）" }
```

画面から裏側へ：`{ "type": "ready" }`、`{ "type": "setOrigin", "id": "osaka" }`、`{ "type": "setTheme", "theme": "light" }`、`{ "type": "geo", "action": "download|decline" }`、`{ "type": "openUrl", "url": "https://github.com/kotaooka/packet-orbit" }`

## ファイル構成

| ファイル | 新規／変更 | 役割 |
|---|---|---|
| `PacketOrbit.slnx` | 新規 | ソリューション |
| `Directory.Build.props` | 新規 | 版番号を `VERSION` から読む・共通設定 |
| `src/PacketOrbit.Core/Net/IpClassifier.cs` | 新規 | IP アドレスの種類（公開・プライベート・ループバック・リンクローカル・マルチキャスト） |
| `src/PacketOrbit.Core/Net/NetEvent.cs` | 新規 | 1 件の送受信の記録 |
| `src/PacketOrbit.Core/Net/FlowAggregator.cs` | 新規 | 記録をアプリ×相手に集計、毎秒の通信量、10 秒で消える |
| `src/PacketOrbit.Core/Net/AppNames.cs` | 新規 | 実行ファイル名から表示名と色分け用の ID |
| `src/PacketOrbit.Core/Net/DnsCache.cs` | 新規 | DNS の記録の結果文字列を解析し IP→ホスト名 |
| `src/PacketOrbit.Core/Geo/GeoInfo.cs`・`IGeoLookup.cs`・`MmdbGeoLookup.cs` | 新規 | mmdb から国・都市・緯度経度（日本語名を優先） |
| `src/PacketOrbit.Core/Geo/GeoDbUpdater.cs` | 新規 | 取得先の URL、更新が要るか、取得と展開と置き換え |
| `src/PacketOrbit.Core/Settings/AppSettings.cs`・`SettingsStore.cs` | 新規 | 設定の読み書き（壊れたファイルは既定値で補う） |
| `src/PacketOrbit.Core/Settings/Cities.cs`・`cities.json` | 新規 | 出発点の都市の一覧（埋め込み） |
| `src/PacketOrbit.Core/Bridge/Messages.cs`・`SnapshotBuilder.cs` | 新規 | 上の「やり取りの形」を作る |
| `tests/PacketOrbit.Core.Tests/*` | 新規 | Core のテスト（xUnit） |
| `src/PacketOrbit/` | 新規 | WPF のウィンドウ、WebView2、ETW の取得（`EtwCapture.cs`）、ウィンドウ位置の保存、`app.manifest`（requireAdministrator）、アイコン |
| `web/index.html`・`web/app.css`・`web/globe.js`・`web/ui.js`・`web/demo.js`・`web/bridge.js` | 新規 | 画面（アプリと紹介サイトで共有） |
| `scripts/build-app-web.mjs` | 新規 | `web/` と部品（three.js・地図・書体）を `src/PacketOrbit/wwwroot/` へ |
| `scripts/build-site.mjs` | 新規 | `site/` と `web/` から `dist/site/` を作る |
| `tests/web/*.test.mjs` | 新規 | 画面の自動テスト（Playwright、デモ用のデータ） |
| `site/index.html`・`site/site.css`・`site/site.js` | 新規 | 紹介サイト |
| `README.md`・`docs/development.md`・`docs/images/*` | 変更・新規 | 使う人向けの説明と開発の手順 |

## 作業 1：土台と IP アドレスの種類

対応する完了の条件：プライベートアドレス・ループバックを正しく見分ける

- [ ] `dotnet new` でソリューション・`PacketOrbit.Core`・`PacketOrbit.Core.Tests` を作り、`Directory.Build.props` で `VERSION` を読む
- [ ] 失敗するテスト：`IpClassifierTests`（RFC 1918・RFC 4193・RFC 3927・RFC 4291 の範囲の例と境界：`10.0.0.1`／`172.15.255.255` は公開／`172.16.0.0`／`172.31.255.255`／`172.32.0.0` は公開／`192.168.1.1`／`169.254.1.1`／`127.0.0.1`／`::1`／`fe80::1`／`fd00::1`／`224.0.0.251`／`ff02::fb`／`8.8.8.8`／`::ffff:192.168.0.1` はプライベート）
- [ ] 実装 → `dotnet test` 合格 → コミット

## 作業 2：集計

対応する完了の条件：太さが通信量の順／同じ相手への複数の接続が 1 本にまとまる／10 秒で消える

- [ ] 失敗するテスト：`FlowAggregatorTests`
  - 同じアプリ・同じ相手 IP の別ポート（443 と 80）、TCP と UDP は 1 件にまとまり、ポートと方式が両方残る
  - 1 秒の間に受信 1000 B を 3 回 → 受信 3000 B/s（手計算）
  - 3 つの相手に 3000・1000・2000 B を流すと、通信量の順位が 1・3・2
  - 最後の記録から 10 秒たつと消え、9 秒では残る（時刻は差し替える）
  - ループバックは集計しない
- [ ] 実装（時刻は `TimeProvider` で渡す） → 合格 → コミット

## 作業 3：アプリの表示名・DNS の名前

対応する完了の条件：ホスト名が DNS の記録から出る

- [ ] 失敗するテスト：`AppNamesTests`（`chrome.exe`→Chrome、`svchost.exe`→Windows のサービス、未知の `foo.exe`→foo）、`DnsCacheTests`（DNS-Client のイベント 3008 の `QueryResults` の形 `type:  5 github.map.fastly.net;::ffff:140.82.112.3;` から 140.82.112.3→github.com。CNAME を挟んでも元の問い合わせ名を使う。空・壊れた文字列でも例外にならない）
- [ ] 実装 → 合格 → コミット

## 作業 4：位置の検索

対応する完了の条件：相手の IP アドレスから正しい国と都市が出る／取り込みを断っても「場所不明」で動く

- [ ] 失敗するテスト：`MmdbGeoLookupTests`
  - mmdb の 1 件分の内容（辞書）から、日本語名を優先して `GeoInfo` を作る（`ja` が無ければ `en`）
  - mmdb のファイルが無いときは `GeoInfo.Unknown` を返し、例外にしない
  - 実際の DB-IP のファイルがある環境だけで動くテスト（`PACKET_ORBIT_TEST_MMDB` を設定したときだけ）：`8.8.8.8` が米国、`133.242.0.3` が日本（取得日の結果を手で確かめた値）
- [ ] 実装（MaxMind.Db） → 合格 → コミット

## 作業 5：設定・都市の一覧・位置データの更新

対応する完了の条件：初回に都市を選ぶと出発点がその都市になり次回も保たれる

- [ ] 失敗するテスト：`SettingsStoreTests`（保存→読み込みで戻る、ファイルが無い・空・BOM 付き・壊れた JSON・範囲外の値でも既定値で補う、書き込みは一時ファイル経由）、`CitiesTests`（ID が重複しない、緯度 −90〜90・経度 −180〜180、47 都道府県の県庁所在地がそろう）、`GeoDbUpdaterTests`（2026-12 の URL、前回から 30 日たったら更新、偽の HTTP で gzip を受けて展開し置き換える、失敗しても前のファイルを残す）
- [ ] 実装 → 合格 → コミット

## 作業 6：画面に送る形

- [ ] 失敗するテスト：`SnapshotBuilderTests`（集計と位置と DNS から上の JSON の形を作る。プライベートは `kind: "private"` で国と都市を「同じネットワーク」に、位置不明は `kind: "unknown"`）
- [ ] 実装 → 合格 → コミット

## 作業 7：画面（web/）

対応する完了の条件：凡例の絞り込み／詳細カードと Esc／通信が無いとき／版番号とリンク／ライト・ダーク・動きを減らす・透過を減らす

- [ ] `npm i three world-atlas topojson-client d3-geo @fontsource/zen-kaku-gothic-new @fontsource/outfit`、`scripts/build-app-web.mjs` で部品を集める
- [ ] 失敗するテスト（`tests/web/app.test.mjs`、デモ用のデータで `web/index.html?demo` を開く）：凡例を押すと他のアプリの弧が非表示になり、もう一度押すと戻る／弧を押すと詳細カードが開き Esc で閉じる／空のデータで「今は通信がありません」／フッターに `v` と版番号と GitHub のリンク／出発点が未設定なら都市を選ぶ画面が出て、選ぶと `setOrigin` が送られる／読み込んだファイルがすべて同じ場所のもの
- [ ] モックアップの globe.js を、ID ごとに弧を足す・更新する・薄くして消す形に作り直す。ui.js に設定パネル・都市の選択・位置データの確認・エラーの表示を足す
- [ ] 合格 → ライト・ダーク・`prefers-reduced-motion`・`prefers-reduced-transparency` でスクリーンショット → コミット

## 作業 8：アプリ本体（WPF＋WebView2＋ETW）

対応する完了の条件：起動すると地球儀が出て弧が現れる／QUIC が出る／ホスト名が出る／最小の大きさと拡大率／download.db-ip.com 以外に接続しない

- [ ] WPF の `MainWindow` に WebView2、`wwwroot` を仮想ホスト `app.packet-orbit.localhost` に割り当て、外へのページ移動は既定のブラウザで開く
- [ ] `EtwCapture`：カーネルの TCP/IP（IPv4・IPv6 の TCP と UDP の送受信）と `Microsoft-Windows-DNS-Client` を 2 つのセッションで受け、`NetEvent` と `DnsCache` に流す。終了時にセッションを止める。始められなければ `fatal` を送る
- [ ] 1 秒ごとに `SnapshotBuilder` の結果を送る。位置データの状態と取得、設定の保存、ウィンドウの位置の保存と復元（画面外なら戻さない）、最小 960×600
- [ ] `--demo`（管理者でなくても起動でき、ETW の代わりにデモ用のデータ）を付け、この環境で起動してスクリーンショットを撮る
- [ ] 実際の通信の確認は管理者権限が要るので、手元で確かめてもらう（下の「最後の確認」）
- [ ] コミット

## 作業 9：紹介サイト

対応する完了の条件：紹介サイトの各行

- [ ] `site/index.html`：最初の画面に `web/` の地球儀（デモ用のデータ、操作できる）、スクロールに合わせた説明、PC の外に出さない、しくみの図、ダウンロード、フッター
- [ ] `scripts/build-site.mjs` で `dist/site/` を作り、`scripts/check-web.mjs` で 375・1280 × ライト・ダークを検査、Playwright で録画
- [ ] コミット

## 作業 10：README・開発の手順・リリース

- [ ] `README.md`（日本語＋英語の短い説明、スクリーンショットと動画、インストール、SmartScreen、管理者権限の理由、外部への接続、ライセンス、制限）、`docs/development.md`
- [ ] `VERSION` を `1.0.0` に
- [ ] コミット

## 最後の確認

- [ ] `dotnet test`、`npm test`、`python scripts/check-leaks.py .`
- [ ] `dotnet publish` した exe を `--demo` で起動してスクリーンショット
- [ ] 手元（管理者）での確認を依頼：YouTube の再生で Chrome の UDP の弧、github.com のホスト名、最小の大きさと 150%、自身の接続が download.db-ip.com だけ
- [ ] レビュー（`code-review`）と、リリース前の確認
