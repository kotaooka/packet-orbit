<div align="center">

<img src="design/icon/icon-256.png" width="112" alt="">

<h1>packet-orbit</h1>

<p><b>PC がいまどこと通信しているかを、3D の地球儀に。</b><br>
通信のひとつひとつを、アプリごとの色の光の弧で描く Windows アプリです。</p>

<p>
<a href="https://github.com/kotaooka/packet-orbit/releases/latest"><b>ダウンロード</b></a> ·
<a href="https://kotaooka.github.io/packet-orbit/ja/"><b>紹介サイト</b></a> ·
<a href="#できること"><b>できること</b></a> ·
<a href="#インストールと起動"><b>インストール</b></a> ·
<a href="README.md"><b>English</b></a>
</p>

<p>
<a href="https://github.com/kotaooka/packet-orbit/releases/latest"><img src="https://img.shields.io/github/v/release/kotaooka/packet-orbit?style=flat&color=8E9BFF" alt="Release"></a>
<a href="https://github.com/kotaooka/packet-orbit/releases"><img src="https://img.shields.io/github/downloads/kotaooka/packet-orbit/total?style=flat&color=8E9BFF" alt="Downloads"></a>
<img src="https://img.shields.io/badge/Windows-11-8E9BFF?style=flat" alt="Windows 11">
<img src="https://img.shields.io/badge/.NET-9-8E9BFF?style=flat" alt=".NET 9">
<a href="LICENSE"><img src="https://img.shields.io/github/license/kotaooka/packet-orbit?style=flat&color=8E9BFF" alt="License: MIT"></a>
</p>

<p><img src="docs/images/demo.webp" width="900" alt="packet-orbit の画面の動き。地球儀の上で、東京からアプリごとの色の光の弧が世界の各地へ伸び、右の一覧にアプリごとの通信量が出ている"></p>

</div>

## できること

- 出発点の都市（初回に選ぶ）から、通信相手の場所まで光の弧を描きます。1 秒ごとに更新します
- 弧の色はアプリごとに違います（Chrome は紫、Steam は金、Discord は桃色など）
- 通信量が多い相手ほど弧が太く明るくなり、弧の上を流れる光の粒が速くなります。通信が止まった相手の弧は 10 秒かけて消えます
- 右の一覧でアプリをクリックすると、そのアプリの弧だけを表示し、その下に相手の一覧（通信量の多い順）と国ごとの量を出します。もう一度クリックすると戻ります。一覧は通信量・名前・件数の順に並べ替えられ、選んだ並べ方は次に起動したときも使います
- 弧をクリックすると詳細を表示します。見出しは相手のホスト名（github.com など。無ければ IP アドレス）で、その下に国と都市、いまの受信と送信の量、直近 60 秒の折れ線、起動してからの通算の量とつながっている時間、相手の運営元（例：AS15169 Google LLC）、実行ファイルの場所とデジタル署名の発行元を出します。「場所を開く」でエクスプローラーが開き、IP アドレスやホスト名はボタンでコピーできます。Esc で閉じます
- 地球儀や地図の陸をクリックすると、その国の輪郭が光り、その国との通信の一覧を出します
- 検索（Ctrl＋F）：アプリ名・ホスト名・IP アドレス・国・都市・運営元で弧を絞り込みます
- ランキング：相手・国・アプリの上位 10 を、いまの量、通算の量（起動してから）、期間の合計（直近 1 時間・今日・7 日・30 日。記録から集計）の順で出します
- 3 つの表示を 1・2・3 のキーで切り替えられます。地球儀、世界地図（ドラッグで動かし、ホイールで 8 倍まで拡大）、流れの図（アプリ → 国 → 相手の帯の太さで通信量を表す図。受信と送信を切り替え）
- 地球儀は NASA の衛星画像で描きます。昼側は Blue Marble、夜側は Black Marble の街明かりで、昼と夜の境目は実際の太陽の位置に合わせて 1 分ごとに動き、海には太陽の光が照り返します。ダークのテーマでは、背景が星空と天の川になります。1.1 までのイラストの見た目は、設定の「地球の見た目」で選べます
- 地表の少し上に雲を載せます。既定では、アプリに入っている衛星の雲の画像（2025 年 3 月 20 日）をゆっくり流します。設定で「昨日の実際の雲」（NASA から 1 日 1 回取得）か「出さない」に変えられます。雲は写実の見た目のときだけ出ます
- 新しい相手が現れると弧が伸びて波紋が広がり、合計の通信量に合わせて大気の光が強くなります
- シネマモード（C キー）：通信量の多い相手を 8 秒ずつ、カメラが順に巡ります。マウスやキーを触ると止まります
- 一時停止（Space）：画面の更新を止めます。止めている間も通信量は数え続け、再開すると最新の状態に戻ります
- 書き出し：いまの接続の一覧を CSV（Excel で開けます）で、いまの画面を PNG で保存できます
- 通信の記録と再生：通信を 10 秒ごとにまとめて PC の中に記録し（既定で 7 日分）、画面の下のタイムラインで過去の時刻を選ぶと、その時刻の通信をどの表示でも再生します（1・10・60・600 倍速）。記録は JSON か CSV で書き出せます。書き出した JSON は読み込んで再生できます（手元の記録には混ぜません）。記録している間は、画面の右下に「記録中」と出ます
- 家庭や職場の同じネットワークの相手は、出発点のまわりの光の輪で表します
- ライト・ダークのテーマ（Windows の設定に合わせるか、どちらかに固定）。Windows の「アニメーション効果」をオフにしていると、波紋などの動きを控えます
- 地球儀はドラッグか矢印キーで回し、ホイールで拡大・縮小できます
- 画面は英語と日本語です。既定では Windows の表示言語に合わせ（Windows が日本語なら日本語、それ以外は英語）、設定の「言語」で選べます。日時と数字の書き方、国の名前も言語に合わせます
- 更新の確認：起動時に GitHub で新しい版があるかを調べ、あれば上の帯のすぐ下に「vX.Y.Z があります」と出します。押すと Release のページを既定のブラウザで開き、× を押すとその版はもう知らせません。設定の「今すぐ確かめる」でも調べられ、起動時の確認は切れます。アプリが自分で更新を落としたり入れ替えたりはしません

## 動かす環境

- Windows 11（64 ビット）
- 管理者として実行できること
- Microsoft Edge WebView2 ランタイム（Windows 11 には最初から入っています）

## インストールと起動

1. [Releases](https://github.com/kotaooka/packet-orbit/releases/latest) から `packet-orbit-vX.Y.Z-win-x64.zip` をダウンロードします
2. 好きな場所に展開します（`packet-orbit.exe` は、同じフォルダーにある `wwwroot`・`amd64` と DLL と一緒に置いたままにしてください）
3. `packet-orbit.exe` を開きます。「このアプリがデバイスに変更を加えることを許可しますか？」と出たら「はい」を選びます
4. 初回は出発点の都市を選びます。続けて、位置データを取り込むかを聞かれます（下の「外部への接続」）

インストーラーはありません。使うのをやめるときは、展開したフォルダーと `%LOCALAPPDATA%\packet-orbit`（設定と位置データ）を消してください。

### 「Windows によって PC が保護されました」と出たら

署名のない個人のアプリなので、初回に Microsoft Defender SmartScreen の確認が出ます。

1. 「詳細情報」を押す
2. アプリ名が `packet-orbit.exe` であることを確かめて「実行」を押す

## 管理者として動かす理由

どのアプリがどの相手と何バイトやりとりしたかを、Windows の通信の記録のしくみ（ETW：Event Tracing for Windows）から受け取っています。このしくみの「カーネルの TCP/IP の記録」と「名前解決（DNS）の記録」を受け取るには、管理者の権限が要ります。packet-orbit は記録を読むだけで、通信を止めたり書き換えたりはしません。

管理者として起動しなかった場合は、起動時に Windows の確認の画面を出します。「いいえ」を選ぶと、理由を表示して終わります。

## 外部への接続

| 何を | どこに | なぜ | いつ |
|---|---|---|---|
| 位置データのファイル（gzip で約 60 MB）を取得する | `download.db-ip.com` | 通信相手の IP アドレスから国と都市を調べるため | 初回に確認して「取り込む」を選んだとき、設定で「取り込む／更新する」を押したとき、前回の取り込みから 30 日たった起動時 |
| 運営元のデータのファイル（gzip で約 5 MB）を取得する | `download.db-ip.com` | 通信相手の IP アドレスの持ち主の組織名（AS）を調べるため | 位置データを取り込むときに続けて |
| 新しい版があるかの確認（最新の Release の情報の取得） | `api.github.com` | 新しい版が出たことを知らせるため | 起動時（設定で「起動時に確かめる」を切っていなければ）と、「今すぐ確かめる」を押したとき。送るのは User-Agent `packet-orbit` の HTTP の要求だけで、今の版の番号や通信の情報は送りません |
| 前日の地球全体の衛星画像（2048×1024 の JPEG、約 0.5 MB）を取得する | `gibs.earthdata.nasa.gov` | 「昨日の実際の雲」を出すため | 設定で「昨日の実際の雲」を選んだときだけ。起動時と 1 日 1 回（世界時の 6 時までは前日の画像がそろわないので 2 日前の画像）。取得できないときは前に取得した画像か同梱の雲を使い、設定に理由を出します。通信の情報は送りません |

- 既定の設定で packet-orbit がつなぐのは、位置データの取得と GitHub での新しい版の確認だけです。これ以外に外へつなぐことはありません。通信相手の IP アドレスや通信量、通信の記録を、どこかに送ったり問い合わせたりはしません。場所と運営元は PC の中のデータで調べます。解析や広告のための送信もありません
- 位置データを取り込まなくても使えます。その場合、弧は描かず、一覧と通信量だけを表示します
- 画面の表示に使う WebView2（Microsoft Edge と同じしくみ）は、Microsoft の設定に従って独自に Microsoft のサーバーへつなぐことがあります（更新の確認など）。packet-orbit からはこの通信を制御していません。画面に対する SmartScreen の評価チェックはオフにしています
- 画面の「GitHub」「DB-IP」のリンクは、既定のブラウザで開きます

## 保存するもの

`%LOCALAPPDATA%\packet-orbit\` に次を置きます。

| ファイル | 中身 |
|---|---|
| `settings.json` | 出発点の都市、テーマ、表示（地球儀・地図・流れの図）、地球の見た目と雲、記録を残す期間、ウィンドウの位置と大きさ、位置データを取り込んだ日、取り込まないを選んだかどうか |
| `geo\dbip-city-lite-YYYY-MM.mmdb` | 位置データ（約 125 MB）。新しい版を取り込むと古い版は消します |
| `geo\dbip-asn-lite-YYYY-MM.mmdb` | 運営元のデータ（約 10 MB）。新しい版を取り込むと古い版は消します |
| `history\history.db` | 通信の記録（SQLite）。10 秒ごと・相手ごとに、時刻・アプリ・実行ファイル・IP アドレス・ホスト名・国・都市・運営元・方式・ポート・受信と送信のバイト数を残します。設定で選んだ期間（記録しない／1 日／7 日／30 日、既定は 7 日）を過ぎたものは、起動時と 1 時間ごとに消します。設定の「記録をすべて消す」で空にできます |
| `clouds\clouds-YYYY-MM-DD.jpg` | 前日の衛星画像。「昨日の実際の雲」を選んだときだけ（約 0.5 MB）。1 枚だけ残します |
| `webview2\` | 画面の表示に使う WebView2 の作業用フォルダー |

## 制限

- 位置はおおよそです。DB-IP の無料版は都市の精度が高くなく、大手のサービス（Google・Cloudflare など世界中に同じアドレスで置かれているもの）は、実際につないでいる場所とは違う国に表示されることがあります
- 相手の名前は、Windows がその相手の名前を調べたときの記録から拾います。アプリが独自に名前を調べた場合（DNS over HTTPS など）や、packet-orbit を起動する前に調べた場合は、名前が出ず IP アドレスを表示します
- 表示するのは通信量の多い順に 120 件までです（上の合計はすべての通信の量です）。流れの図の相手は 15 件までで、残りは「ほか N 件」にまとめます
- 実行ファイルの場所と署名は、権限の都合で調べられないプロセスがあります（その場合は「調べられませんでした」と出ます）。署名は失効の確認をせず、PC にある情報だけで確かめます
- 記録の書き出しは 1 回に 100 万行（10 秒ごと・相手ごとの行）までです。多いときは期間を短くするよう案内します
- VPN を使っていると、多くの通信が VPN のサーバーへの 1 本の弧として表示されます
- 通信を止める・遮断する機能、見慣れない通信の警告はありません
- 同時に 2 つは起動できません（2 つ目は案内を出して終わります）
- Windows 10 では確かめていません。Mac・Linux には対応していません

## ソースからのビルド

.NET 9 SDK と Node.js 22 以上が要ります。

```powershell
npm ci
node scripts/build-web.mjs
dotnet run --project src/PacketOrbit
```

管理者でないときは `dotnet run --project src/PacketOrbit -- --demo` で、デモ用のデータで画面を動かせます（Windows の通信の記録は読みません）。テストや開発の手順は [docs/development.md](docs/development.md) にあります。

## ライセンス

packet-orbit は [MIT License](LICENSE) です。

使っているデータと部品（ライセンスの全文は、アプリのフォルダーの `wwwroot\licenses.txt` にあります）：

- IP の位置データと運営元のデータ：[IP Geolocation by DB-IP](https://db-ip.com)（IP to City Lite・IP to ASN Lite、[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)）。アプリの画面の下と設定にも表示しています
- [three.js](https://threejs.org/)（MIT）
- 衛星画像：[NASA Earth Observatory](https://earthobservatory.nasa.gov/) の Blue Marble・Black Marble、[NASA EOSDIS GIBS](https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api) の VIIRS の画像（同梱の雲と昨日の雲）。NASA の画像は NASA の名前を記せば自由に使えます
- 地図の輪郭：[Natural Earth](https://www.naturalearthdata.com/)（パブリックドメイン）を [world-atlas](https://github.com/topojson/world-atlas)（ISC）で変換したもの
- [d3-geo](https://github.com/d3/d3-geo)・[topojson-client](https://github.com/topojson/topojson-client)・d3-array 3・internmap（ISC）
- [d3-sankey](https://github.com/d3/d3-sankey)・d3-shape・d3-path・d3-array 2（BSD-3-Clause）。流れの図の配置に使っています。アプリの設定にも表示しています
- 書体：[Zen Kaku Gothic New](https://fonts.google.com/specimen/Zen+Kaku+Gothic+New)・[Outfit](https://fonts.google.com/specimen/Outfit)（SIL Open Font License 1.1、[Fontsource](https://fontsource.org/) 経由で同梱）
- [Microsoft.Diagnostics.Tracing.TraceEvent](https://github.com/microsoft/perfview)（MIT）、[Microsoft.Web.WebView2](https://www.nuget.org/packages/Microsoft.Web.WebView2)（Microsoft のライセンス）、[MaxMind.Db](https://github.com/maxmind/MaxMind-DB-Reader-dotnet)（Apache 2.0）、[Microsoft.Data.Sqlite](https://github.com/dotnet/efcore)（MIT）、[SQLitePCLRaw](https://github.com/ericsink/SQLitePCL.raw)（Apache 2.0）、[SQLite](https://sqlite.org/)（パブリックドメイン）
