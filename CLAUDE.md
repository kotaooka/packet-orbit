# CLAUDE.md

packet-orbit：PC の通信先を 3D の地球儀に光の弧で描く Windows アプリ（.NET 9 の WPF＋WebView2、画面は three.js）と、その紹介サイト（GitHub Pages）。仕様は SPEC.md、使い方は README.md、開発の手順は `docs/development.md`。

<!-- common-rules:begin kotaooka/kotaooka.github.io の rules/common.md から tools/sync_rules.py で同期する。この区画は直接直さない -->
## 共通の規則
- 返答は日本語。コード内コメントは書かない。
- 頼まれていない機能・画面要素・変更は足さない。範囲外の変更が必要なら、先に理由を添えて確認する。
- 作業中に依頼の範囲外の問題・改善点を見つけたら、直さずに Issue に起票して報告する。ラベルはリポジトリにあるもの（不具合・改善など）から選ぶ。`.github/ISSUE_TEMPLATE/` があれば、本文はその欄（現象・期待する動き・根拠・完了の条件など）に沿って書く。
- テストを通すために期待値・許容差を緩めたり、テストを消したり飛ばしたりしない。合わないときは原因を調べ、直せなければ報告する。
- Issue の「完了の条件」を満たしたことを確かめてから閉じる。満たせない点が残れば、Issue にコメントで書いて開いたままにする。
- コミットの作者・コミッタは `kotaooka <115392256+kotaooka@users.noreply.github.com>`。コミット前にこのリポジトリで次を実行する。
  ```
  git config user.name "kotaooka"
  git config user.email "115392256+kotaooka@users.noreply.github.com"
  ```
- Issue を直すコミットには `Fixes #番号` を付ける。1 つのコミットに複数の Issue の修正を混ぜない。
<!-- common-rules:end -->

## 作業ルール
- 「できた」と言う前に実際に動かして確かめる（単体テスト、画面の自動テスト、手元での起動）。確かめていないものは未確認と書く。
- 画面のテスト（`npm test`）は CI では流さない。push の前に手元で必ず流し、結果を PR に書く。
- 挙動を変えたら README も同じコミットで直す。README は英語（`README.md`、既定）と日本語（`README.ja.md`）の 2 つで、両方を同じ内容に保つ。README は使う人向け、開発の手順は `docs/development.md`。
- 未確認のままマージした項目は Issue（ラベル：要確認）にある。作業を始めるときに見て、確かめられるものは確かめて閉じる。
- 画面の見た目は `design/decision.md`（B 案「軌道」、書体 Zen Kaku Gothic New＋Outfit）に従う。

## この PC（Windows 11）の環境
- 実機の情報や PC のユーザー名を含むパスは `CLAUDE.local.md`（`.gitignore` 済み）に書く。ここには公開してよいことだけを書く。
- シェル：PowerShell 7。Git Bash も使える。
- .NET SDK 9.0.3xx、Node.js 26、Python 3.10、gh。Rust は入っていない。
- Playwright は `npm install` で入る版の Chromium が無いことがあるので、スクリプトは `channel: 'msedge'`（インストール済みの Edge）で起動する。
- ES モジュールの HTML は file:// では読めない。`python -m http.server` などで配信して開く。

## リリース
- 版番号は直下の `VERSION`（`x.y.z`）。`0.0.0` はリリースしない。版番号を上げた PR を main にマージすると `.github/workflows/release.yml` が C# のテストとビルドをして Release（win-x64 の zip）を作る。Claude はタグを作らない。
- 紹介サイトは `site/`。英語（`site/index.html`、既定）と日本語（`site/ja/index.html`）の 2 ページで、両方を同じ内容に保つ。main へのマージで `.github/workflows/pages.yml` が GitHub Pages に公開する（`https://kotaooka.github.io/packet-orbit/`）。
- Secrets：なし（GITHUB_TOKEN だけ）。
