const n = v => Number(v ?? 0);
const many = (one, other) => ({ count }) => (n(count) === 1 ? one : other).replace('{count}', String(count));

export const DICT = {
  'stage.globe': ['通信先の地球儀。矢印キーで回せます', 'Globe of where your PC connects. Use the arrow keys to rotate it.'],
  'stage.map': ['通信先の世界地図。ドラッグで動かし、ホイールで拡大できます', 'World map of where your PC connects. Drag to move, scroll to zoom.'],
  'stage.flow': ['アプリから国、相手への通信の流れ', 'Traffic flowing from apps to countries to peers'],
  'flow.dir': ['流れの向き', 'Direction'],
  'flow.empty': ['表示できる通信がありません。', 'Nothing to show.'],
  'down': ['受信', 'Down'],
  'up': ['送信', 'Up'],
  'peers': ['相手', 'Peers'],
  'views': ['表示の切り替え', 'View'],
  'view.globe': ['地球儀', 'Globe'],
  'view.globeTitle': ['地球儀（1）', 'Globe (1)'],
  'view.map': ['地図', 'Map'],
  'view.mapTitle': ['地図（2）', 'Map (2)'],
  'view.flow': ['流れの図', 'Flow diagram'],
  'view.flowTitle': ['流れの図（3）', 'Flow diagram (3)'],
  'search.btn': ['検索（Ctrl＋F）', 'Search (Ctrl+F)'],
  'search.ph': ['アプリ・相手・国で探す', 'Search apps, peers, countries'],
  'search.aria': ['通信を探す', 'Search connections'],
  'search.count': ['{count} 件', many('{count} match', '{count} matches')],
  'rank': ['ランキング', 'Ranking'],
  'cine.aria': ['シネマモード（C）', 'Cinema mode (C)'],
  'cine.title': ['シネマモード：弧を 1 本ずつ自動でめぐる（C）', 'Cinema mode: tour the arcs one by one (C)'],
  'cine.none': ['巡る通信がありません', 'No connections to tour'],
  'pause': ['一時停止（Space）', 'Pause (Space)'],
  'export.aria': ['書き出し', 'Export'],
  'export.title': ['いまの一覧と画面の書き出し', 'Export the current list or screen'],
  'export.csv': ['いまの一覧を CSV で保存', 'Save the current list as CSV'],
  'export.csvNote': ['Excel で開けます', 'Opens in Excel'],
  'export.png': ['いまの画面を PNG で保存', 'Save the current screen as PNG'],
  'origin': ['出発点', 'From'],
  'origin.title': ['出発点を変える', 'Change the starting point'],
  'origin.none': ['未設定', 'Not set'],
  'origin.dlgTitle': ['出発点の都市を選んでください', 'Choose your starting city'],
  'origin.lead': ['あなたの PC がある場所に近い都市を選ぶと、そこから光の弧が伸びます。あとから設定で変えられます。', 'Pick the city nearest to your PC. The arcs of light start from there. You can change it later in Settings.'],
  'origin.search': ['都市・都道府県・国の名前で探す', 'Search by city, region or country'],
  'origin.searchAria': ['都市を探す', 'Search cities'],
  'origin.notFound': ['見つかりません。別の書き方で探してください（例：大阪、ロンドン）。', 'Nothing found. Try another spelling (for example, Osaka or London).'],
  'settings': ['設定', 'Settings'],
  'close': ['閉じる', 'Close'],
  'tag.paused': ['一時停止中', 'Paused'],
  'tag.replay': ['再生中', 'Replaying'],
  'tag.file': ['読み込んだ記録：', 'Loaded record: '],
  'apps': ['アプリ', 'Apps'],
  'sort.aria': ['アプリの並べ方', 'Sort apps'],
  'sort.rate': ['通信量', 'Traffic'],
  'sort.rateTitle': ['通信量の多い順', 'Most traffic first'],
  'sort.name': ['名前', 'Name'],
  'sort.nameTitle': ['名前の順', 'By name'],
  'sort.count': ['件数', 'Count'],
  'sort.countTitle': ['接続の多い順', 'Most connections first'],
  'conns': ['{count} 件', many('{count} connection', '{count} connections')],
  'conns.short': ['{count} 件', '{count} conn.'],
  'rank.kind': ['種類', 'Kind'],
  'rank.peer': ['相手', 'Peers'],
  'rank.country': ['国', 'Countries'],
  'rank.app': ['アプリ', 'Apps'],
  'rank.mode': ['並べ方', 'Order'],
  'rank.now': ['いまの量', 'Now'],
  'rank.nowTitle': ['いまの 1 秒あたりの量', 'Current amount per second'],
  'rank.total': ['通算の量', 'Total'],
  'rank.totalTitle': ['アプリを起動してからの合計', 'Total since the app started'],
  'rank.period': ['期間', 'Period'],
  'rank.periodTitle': ['記録から、決めた期間の合計を出します', 'Totals for a period, from the record'],
  'rank.range': ['{from}〜{to} の合計', 'Total for {from} – {to}'],
  'rank.busy': ['集計しています…', 'Calculating…'],
  'rank.noRecord': ['記録がありません。設定で記録を有効にすると、期間の合計を出せます。', 'No records. Turn on recording in Settings to see totals for a period.'],
  'rank.emptyPeriod': ['この期間の記録はありません。', 'No records for this period.'],
  'rank.empty': ['まだ通信がありません。', 'No traffic yet.'],
  'period': ['期間', 'Period'],
  'period.1h': ['1 時間', '1 hour'],
  'period.today': ['今日', 'Today'],
  'period.1d': ['1 日', '1 day'],
  'period.7d': ['7 日', '7 days'],
  'period.30d': ['30 日', '30 days'],
  'tl.aria': ['記録のタイムライン', 'Record timeline'],
  'tl.play': ['再生', 'Play'],
  'tl.stop': ['停止', 'Stop'],
  'tl.playTitle': ['再生と停止', 'Play and stop'],
  'tl.speed': ['再生の速さ', 'Playback speed'],
  'tl.slider': ['再生する時刻', 'Playback time'],
  'tl.now': ['いま', 'Now'],
  'tl.back': ['いまに戻る', 'Back to now'],
  'tl.menu': ['記録の書き出しと読み込み', 'Export and load records'],
  'empty.title': ['今は通信がありません', 'No connections right now'],
  'empty.body': ['アプリが通信を始めると、ここに光の弧が現れます。', 'When an app starts to communicate, an arc of light appears here.'],
  'foot.rec': ['記録中', 'Recording'],
  'foot.recTitle': ['通信をこの PC に記録しています（{days} 日分）', 'Recording traffic on this PC ({days} days)'],
  'foot.geo': ['位置データ', 'Location data'],
  'foot.license': ['（CC BY 4.0）', ' (CC BY 4.0)'],
  'geo.title': ['位置データを取り込みますか？', 'Download location data?'],
  'geo.lead1': ['通信相手の国と都市、運営元を調べるため、DB-IP の無料の位置データ（約 60 MB）と運営元のデータ（約 5 MB）を download.db-ip.com から取り込みます。調べるのはこの PC の中だけで、通信の記録をどこかに送ることはありません。', 'To find the country, city and operator of each peer, the app downloads DB-IP\'s free location data (about 60 MB) and operator data (about 5 MB) from download.db-ip.com. Lookups happen only on this PC, and your traffic is never sent anywhere.'],
  'geo.lead2': ['取り込まない場合、弧は描かれず、相手の一覧だけが表示されます。あとから設定で取り込めます。', 'Without it, no arcs are drawn and only the list of peers is shown. You can download it later in Settings.'],
  'geo.no': ['今はしない', 'Not now'],
  'geo.yes': ['取り込む', 'Download'],
  'geo.update': ['最新の版に更新する', 'Update to the latest version'],
  'geo.ready': ['取り込み済み（{date} 版）', 'Downloaded (version of {date})'],
  'geo.noDate': ['日付不明', 'unknown date'],
  'geo.downloading': ['取り込み中… {pct}%', 'Downloading… {pct}%'],
  'geo.declined': ['取り込んでいません。国と都市は表示されません。', 'Not downloaded. Countries and cities are not shown.'],
  'geo.error': ['取り込めませんでした：{msg}', 'Could not download: {msg}'],
  'geo.unknownCause': ['原因不明', 'unknown cause'],
  'geo.missing': ['まだ取り込んでいません。国と都市は表示されません。', 'Not downloaded yet. Countries and cities are not shown.'],
  'geo.toastError': ['位置データを取り込めませんでした：{msg}', 'Could not download location data: {msg}'],
  'geo.toastProgress': ['位置データを取り込んでいます… {pct}%', 'Downloading location data… {pct}%'],
  'set.origin': ['出発点', 'Starting point'],
  'set.change': ['変える', 'Change'],
  'set.language': ['言語', 'Language'],
  'lang.auto': ['自動（Windows の表示言語）', 'Automatic (Windows display language)'],
  'set.theme': ['テーマ', 'Theme'],
  'theme.system': ['システムに合わせる', 'Match system'],
  'theme.light': ['ライト', 'Light'],
  'theme.dark': ['ダーク', 'Dark'],
  'set.earth': ['地球の見た目', 'Globe style'],
  'earth.real': ['写実', 'Realistic'],
  'earth.art': ['イラスト', 'Illustrated'],
  'set.clouds': ['雲', 'Clouds'],
  'clouds.bundled': ['同梱の雲', 'Bundled clouds'],
  'clouds.live': ['昨日の実際の雲', 'Yesterday\'s real clouds'],
  'clouds.off': ['出さない', 'Off'],
  'set.cloudNote': ['写実の地球は NASA の衛星画像（Blue Marble・Black Marble）です。雲は写実のときだけ出ます。「昨日の実際の雲」を選ぶと、NASA GIBS（gibs.earthdata.nasa.gov）から前日の衛星画像を 1 日 1 回取得します。通信の情報は送りません。', 'The realistic globe uses NASA satellite images (Blue Marble and Black Marble). Clouds appear only on the realistic globe. With "Yesterday\'s real clouds", the app downloads the previous day\'s satellite image from NASA GIBS (gibs.earthdata.nasa.gov) once a day. No traffic information is sent.'],
  'set.geo': ['位置データ', 'Location data'],
  'set.geoNote1': ['IP アドレスの位置データと運営元のデータは、', 'IP location and operator data come from '],
  'set.geoNote2': [' の IP to City Lite と IP to ASN Lite（CC BY 4.0）を使っています。月に一度、新しい版を取り込みます。位置はおおよそで、大手のサービスは実際とは違う国に表示されることがあります。', ' (IP to City Lite and IP to ASN Lite, CC BY 4.0). A new version is downloaded once a month. Locations are approximate, and large services may appear in a different country from where they really are.'],
  'set.history': ['通信の記録', 'Traffic record'],
  'hist.daysAria': ['記録を残す期間', 'How long to keep records'],
  'hist.off': ['記録しない', 'Off'],
  'hist.clear': ['記録をすべて消す', 'Delete all records'],
  'hist.clearConfirm': ['もう一度押すと消します（元に戻せません）', 'Press again to delete (this cannot be undone)'],
  'hist.size': ['保存している記録：{num} {unit}', 'Saved records: {num} {unit}'],
  'hist.note': ['通信の相手と量を 10 秒ごとにまとめて、この PC の中にだけ保存します。期間を過ぎた記録は自動で消えます。', 'Peers and traffic are summarized every 10 seconds and saved only on this PC. Records older than the period are deleted automatically.'],
  'set.update': ['更新', 'Updates'],
  'update.autoAria': ['起動時に新しい版を確かめる', 'Check for a new version at startup'],
  'update.autoOn': ['起動時に確かめる', 'Check at startup'],
  'update.autoOff': ['確かめない', 'Don\'t check'],
  'update.check': ['今すぐ確かめる', 'Check now'],
  'update.idle': ['v{version} を使っています', 'You are using v{version}'],
  'update.checking': ['確かめています…', 'Checking…'],
  'update.latest': ['最新の版です（v{version}）', 'You have the latest version (v{version})'],
  'update.available': ['v{version} があります', 'v{version} is available'],
  'update.error': ['確かめられませんでした：{reason}', 'Could not check: {reason}'],
  'update.open': ['Release のページを開く', 'Open the release page'],
  'update.dismiss': ['この版は知らせない', 'Don\'t remind me about this version'],
  'update.note': ['起動時と「今すぐ確かめる」を押したときに、GitHub（api.github.com）で最新の版を調べます。版の番号と通信の情報は送りません。入れ替えは、Release のページから zip を落として行ってください。', 'At startup, and when you press "Check now", the app asks GitHub (api.github.com) for the latest version. Your version number and traffic are not sent. To update, download the zip from the release page.'],
  'set.parts': ['使っている部品', 'Components'],
  'lic.map': ['地図の輪郭：Natural Earth（パブリックドメイン）、world-atlas（ISC）', 'Map outlines: Natural Earth (public domain), world-atlas (ISC)'],
  'lic.sat': ['衛星画像：NASA Earth Observatory（Blue Marble・Black Marble）、NASA EOSDIS GIBS（VIIRS）', 'Satellite images: NASA Earth Observatory (Blue Marble, Black Marble), NASA EOSDIS GIBS (VIIRS)'],
  'lic.three': ['three.js（MIT）', 'three.js (MIT)'],
  'lic.d3': ['d3-geo・topojson-client・d3-array 3・internmap（ISC）', 'd3-geo, topojson-client, d3-array 3, internmap (ISC)'],
  'lic.sankey': ['d3-sankey・d3-shape・d3-path・d3-array 2（BSD-3-Clause）Copyright Mike Bostock', 'd3-sankey, d3-shape, d3-path, d3-array 2 (BSD-3-Clause) Copyright Mike Bostock'],
  'lic.fonts': ['書体：Zen Kaku Gothic New・Outfit（SIL Open Font License 1.1）', 'Fonts: Zen Kaku Gothic New, Outfit (SIL Open Font License 1.1)'],
  'lic.dotnet': ['Microsoft.Diagnostics.Tracing.TraceEvent・Microsoft.Data.Sqlite（MIT）、Microsoft.Web.WebView2（Microsoft のライセンス）、MaxMind.Db・SQLitePCLRaw（Apache 2.0）、SQLite（パブリックドメイン）', 'Microsoft.Diagnostics.Tracing.TraceEvent, Microsoft.Data.Sqlite (MIT), Microsoft.Web.WebView2 (Microsoft license), MaxMind.Db, SQLitePCLRaw (Apache 2.0), SQLite (public domain)'],
  'lic.full': ['ライセンスの全文は、アプリのフォルダーの wwwroot\\licenses.txt にあります。', 'The full license texts are in wwwroot\\licenses.txt in the app folder.'],
  'hist.title': ['記録の書き出しと読み込み', 'Export and load records'],
  'hist.range': ['書き出す期間', 'Period to export'],
  'hist.hour': ['直近 1 時間', 'Last hour'],
  'hist.all': ['すべて', 'All'],
  'hist.sel': ['選んだ範囲', 'Selected range'],
  'hist.selNote': ['Shift キーを押しながらタイムラインをドラッグすると、範囲を選べます。', 'Hold Shift and drag on the timeline to select a range.'],
  'hist.selRange': ['選んだ範囲：{from} 〜 {to}', 'Selected range: {from} – {to}'],
  'hist.format': ['形式', 'Format'],
  'hist.json': ['JSON（読み込んで再生できる）', 'JSON (can be loaded and replayed)'],
  'hist.csv': ['CSV（Excel で開ける）', 'CSV (opens in Excel)'],
  'hist.export': ['書き出す', 'Export'],
  'hist.load': ['読み込み', 'Load'],
  'hist.loadNote': ['書き出した JSON を読み込んで再生します。手元の記録には混ぜません。', 'Load an exported JSON file to replay it. It is not mixed into your own record.'],
  'hist.loadBtn': ['読み込む', 'Load'],
  'fatal.title': ['通信を見られませんでした', 'Could not watch network traffic'],
  'note.private': ['同じネットワークの相手 {count} 件は、出発点のまわりの光の輪で表しています。', many('{count} peer on your local network is shown as a ring of light around the starting point.', '{count} peers on your local network are shown as a ring of light around the starting point.')],
  'note.unknown': ['場所が分からない相手が {count} 件あります。', many('{count} peer has an unknown location.', '{count} peers have an unknown location.')],
  'note.noGeo': ['位置データが無いので、相手の場所は表示されません。設定から取り込めます。', 'Without location data, peer locations are not shown. You can download it in Settings.'],
  'note.click': ['アプリをクリックすると、そのアプリの通信だけを表示します。弧や国をクリックすると詳細を表示します。', 'Click an app to show only its traffic. Click an arc or a country for details.'],
  'sentence.sep': ['', ' '],
  'list.sep': ['・', ', '],
  'app.detail': ['{name} の詳細', '{name} details'],
  'app.conns': ['接続', 'Connections'],
  'app.count': [' 件', ''],
  'app.byCountry': ['国別', 'By country'],
  'app.peers': ['相手（通信量の多い順）', 'Peers (most traffic first)'],
  'country': ['国', 'Country'],
  'country.total': ['合計', 'Total'],
  'country.none': ['この国との通信はありません。', 'No traffic with this country.'],
  'copy': ['コピー', 'Copy'],
  'copy.label': ['{label}をコピー', 'Copy {label}'],
  'copy.done': ['コピーしました', 'Copied'],
  'copy.failed': ['コピーできませんでした', 'Could not copy'],
  'card.ended': ['この通信は終わりました', 'This connection has ended'],
  'card.last60': ['直近 60 秒', 'Last 60 seconds'],
  'card.until': ['{time} までの 10 分', '10 minutes up to {time}'],
  'card.legend': ['実線が受信、点線が送信', 'Solid: down, dotted: up'],
  'card.totalDown': ['通算の受信', 'Total down'],
  'card.totalUp': ['通算の送信', 'Total up'],
  'card.seen': ['最初に確認した時刻', 'First seen'],
  'card.dur': ['つながっている時間', 'Connected for'],
  'card.host': ['ホスト名', 'Host name'],
  'card.ip': ['IP アドレス', 'IP address'],
  'card.dist': ['距離', 'Distance'],
  'card.org': ['運営元', 'Operator'],
  'card.proto': ['方式', 'Protocol'],
  'card.ports': ['{list}{more} 番', ({ list, more }) => `port ${list}${more}`],
  'card.more': [' ほか', ' and more'],
  'card.path': ['実行ファイルの場所', 'Executable path'],
  'card.looking': ['調べています…', 'Looking up…'],
  'card.pid': ['プロセス ID', 'Process ID'],
  'card.sign': ['デジタル署名', 'Digital signature'],
  'card.reveal': ['場所を開く', 'Show in folder'],
  'card.noPath': ['場所を調べられませんでした（権限が足りないなど）', 'Could not find the location (for example, not enough permission)'],
  'card.signed': ['署名あり', 'Signed'],
  'card.unsigned': ['署名なし', 'Not signed'],
  'card.unverified': ['署名を確かめられません', 'Cannot verify the signature'],
  'saved': ['保存しました：{path}', 'Saved: {path}'],
  'place.private': ['同じネットワーク', 'Local network'],
  'place.privateSub': ['家庭や職場の機器', 'Devices at home or work'],
  'place.unknown': ['場所不明', 'Unknown location'],
  'flow.more': ['ほか {count} 件', '{count} more'],
  'dur.s': ['{s} 秒', '{s} s'],
  'dur.ms': ['{m} 分 {s} 秒', '{m} min {s} s'],
  'dur.hm': ['{h} 時間 {m} 分', '{h} h {m} min'],
  'app.explorer': ['エクスプローラー', 'File Explorer'],
  'app.svchost': ['Windows のサービス', 'Windows services'],
  'app.system': ['Windows（System）', 'Windows (System)'],
  'app.search': ['Windows の検索', 'Windows Search'],
  'app.unknown': ['不明なアプリ', 'Unknown app'],
};

const LOCALIZED_APPS = new Set(['explorer', 'svchost', 'system', 'search', 'unknown']);
const PRIVATE_NAMES = new Set(['家庭内ネットワーク', '同じネットワーク']);
const UNKNOWN_NAMES = new Set(['場所不明']);

export function guessLang(nav = globalThis.navigator) {
  const l = String(nav?.language ?? '').toLowerCase();
  return l === 'ja' || l.startsWith('ja-') ? 'ja' : 'en';
}

let lang = 'ja';
const listeners = [];
let regionNames = null;

export function getLang() { return lang; }

export function locale() { return lang === 'en' ? 'en-US' : 'ja-JP'; }

export function setLang(l, root = globalThis.document) {
  const next = l === 'en' ? 'en' : 'ja';
  const changed = next !== lang;
  lang = next;
  regionNames = null;
  if (root?.documentElement) root.documentElement.lang = lang;
  if (root) applyDom(root);
  if (changed) for (const fn of listeners) fn(lang);
  return changed;
}

export function onLangChange(fn) { listeners.push(fn); }

export function t(key, vars = {}) {
  const e = DICT[key];
  if (!e) return key;
  const v = e[lang === 'en' ? 1 : 0];
  if (typeof v === 'function') return v(vars);
  return v.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

export function applyDom(root = globalThis.document) {
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
  for (const el of root.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));
  for (const el of root.querySelectorAll('[data-i18n-ph]')) el.placeholder = t(el.dataset.i18nPh);
}

function regionName(cc) {
  try {
    regionNames ??= new Intl.DisplayNames(['en'], { type: 'region' });
    const name = regionNames.of(cc.toUpperCase());
    return name && name !== cc.toUpperCase() ? name : null;
  } catch { return null; }
}

export function countryOf(f) {
  const raw = f.countryRaw ?? f.country;
  if (f.kind === 'private' || PRIVATE_NAMES.has(raw)) return lang === 'en' ? t('place.private') : (raw || t('place.private'));
  if (lang !== 'en') return raw || t('place.unknown');
  if (f.cc && regionName(f.cc)) return regionName(f.cc);
  if (!raw || UNKNOWN_NAMES.has(raw)) return t('place.unknown');
  return raw;
}

export function appNameOf(f) {
  const raw = f.appNameRaw ?? f.appName;
  return LOCALIZED_APPS.has(f.app) ? t(`app.${f.app}`) : raw;
}

export function localizeFlow(f) {
  if (!f) return f;
  const countryRaw = f.countryRaw ?? f.country;
  const appNameRaw = f.appNameRaw ?? f.appName;
  const base = { ...f, countryRaw, appNameRaw };
  return { ...base, country: countryOf(base), appName: appNameOf(base) };
}

export function cityName(c) { return (lang === 'en' && c?.nameEn) || c?.name || ''; }

export function cityPlace(c) {
  if (!c) return '';
  return lang === 'en' ? (c.regionEn ?? c.countryEn ?? c.region ?? c.country) : (c.region ?? c.country);
}

export function compare(a, b) { return String(a).localeCompare(String(b), lang); }

export function fmtNumber(v) { return Number(v).toLocaleString(locale()); }

const pad = v => String(v).padStart(2, '0');

export function fmtStamp(ms, withSec = true) {
  const d = new Date(ms);
  if (lang === 'en') {
    return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', ...(withSec ? { second: '2-digit' } : {}) });
  }
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}${withSec ? `:${pad(d.getSeconds())}` : ''}`;
}

export function fmtClock(ms) {
  const d = new Date(ms);
  if (lang === 'en') return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' });
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
