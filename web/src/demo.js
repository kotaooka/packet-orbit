import { buildDemoHistory, extentOf, timelineOf, atOf, seriesOf, periodOf } from './demohistory.js';

export const DEMO_CITIES = [
  { id: 'tokyo', name: '東京', country: '日本', region: '東京都', lat: 35.69, lon: 139.69, nameEn: 'Tokyo', countryEn: 'Japan', regionEn: 'Tokyo' },
  { id: 'osaka', name: '大阪', country: '日本', region: '大阪府', lat: 34.69, lon: 135.5, nameEn: 'Osaka', countryEn: 'Japan', regionEn: 'Osaka' },
  { id: 'sapporo', name: '札幌', country: '日本', region: '北海道', lat: 43.06, lon: 141.35, nameEn: 'Sapporo', countryEn: 'Japan', regionEn: 'Hokkaido' },
  { id: 'fukuoka', name: '福岡', country: '日本', region: '福岡県', lat: 33.59, lon: 130.4, nameEn: 'Fukuoka', countryEn: 'Japan', regionEn: 'Fukuoka' },
  { id: 'naha', name: '那覇', country: '日本', region: '沖縄県', lat: 26.21, lon: 127.68, nameEn: 'Naha', countryEn: 'Japan', regionEn: 'Okinawa' },
  { id: 'seoul', name: 'ソウル', country: '韓国', region: null, lat: 37.57, lon: 126.98, nameEn: 'Seoul', countryEn: 'South Korea', regionEn: null },
  { id: 'london', name: 'ロンドン', country: 'イギリス', region: null, lat: 51.51, lon: -0.13, nameEn: 'London', countryEn: 'United Kingdom', regionEn: null },
  { id: 'newyork', name: 'ニューヨーク', country: 'アメリカ', region: null, lat: 40.71, lon: -74.01, nameEn: 'New York', countryEn: 'United States', regionEn: null },
];

const BASE = [
  ['chrome', 'Chrome', 'chrome.exe', 'rr3---sn-oguelnzr.googlevideo.com', '142.250.196.110', [443], ['UDP'], '日本', 'Tokyo', 'Tokyo', 35.68, 139.69, 5.8e6, 0.14e6],
  ['chrome', 'Chrome', 'chrome.exe', 'github.com', '20.27.177.113', [443], ['TCP'], '日本', 'Shibuya City', 'Tokyo', 35.676, 139.65, 0.21e6, 0.03e6],
  ['chrome', 'Chrome', 'chrome.exe', 'api.example-ai.com', '104.18.32.47', [443], ['TCP'], 'アメリカ合衆国', 'The Dalles', 'Oregon', 45.6, -121.2, 0.42e6, 0.09e6],
  ['steam', 'Steam', 'steam.exe', 'cache4-tyo1.steamcontent.com', '23.62.226.17', [443], ['TCP'], '日本', 'Osaka', 'Osaka', 34.69, 135.5, 3.1e6, 0.05e6],
  ['steam', 'Steam', 'steamwebhelper.exe', 'api.steampowered.com', '23.59.200.146', [443], ['TCP'], 'アメリカ合衆国', 'Seattle', 'Washington', 47.6, -122.33, 0.06e6, 0.01e6],
  ['discord', 'Discord', 'Discord.exe', 'singapore1234.discord.media', '66.22.231.40', [50004], ['UDP'], 'シンガポール', 'Singapore', null, 1.35, 103.82, 0.9e6, 0.62e6],
  ['discord', 'Discord', 'Discord.exe', 'gateway.discord.gg', '162.159.135.232', [443], ['TCP'], 'ドイツ', 'Frankfurt am Main', 'Hesse', 50.11, 8.68, 0.02e6, 0.01e6],
  ['onedrive', 'OneDrive', 'OneDrive.exe', 'japaneast1-mediap.svc.ms', '13.107.136.10', [443], ['TCP'], 'オーストラリア', 'Sydney', 'New South Wales', -33.87, 151.21, 0.08e6, 1.4e6],
  ['spotify', 'Spotify', 'Spotify.exe', 'audio4-ak.spotifycdn.com', '35.186.224.25', [443], ['TCP'], 'ベルギー', 'Saint-Ghislain', 'Wallonia', 50.45, 3.82, 0.32e6, 0.01e6],
  ['svchost', 'Windows のサービス', 'svchost.exe', 'settings-win.data.microsoft.com', '20.42.65.85', [443], ['TCP'], 'アイルランド', 'Dublin', 'Leinster', 53.35, -6.26, 0.03e6, 0.02e6],
  ['svchost', 'Windows のサービス', 'svchost.exe', 'ctldl.windowsupdate.com', '23.40.18.66', [80], ['TCP'], 'アメリカ合衆国', 'Ashburn', 'Virginia', 38.9, -77.4, 0.55e6, 0.01e6],
  ['chrome', 'Chrome', 'chrome.exe', null, '192.168.1.20', [8009], ['TCP'], '同じネットワーク', null, null, null, null, 0.01e6, 0.004e6, 'private'],
];

const CC = { '日本': 'JP', 'アメリカ合衆国': 'US', 'シンガポール': 'SG', 'ドイツ': 'DE', 'オーストラリア': 'AU', 'ベルギー': 'BE', 'アイルランド': 'IE' };
const ASN = [
  ['142.250.', 15169, 'Google LLC'], ['35.186.', 15169, 'Google LLC'], ['20.', 8075, 'Microsoft Corporation'], ['13.107.', 8075, 'Microsoft Corporation'],
  ['104.18.', 13335, 'Cloudflare, Inc.'], ['162.159.', 13335, 'Cloudflare, Inc.'], ['23.', 20940, 'Akamai International B.V.'], ['66.22.', 49544, 'i3D.net B.V'],
];
const PIDS = { 'chrome.exe': 11234, 'steam.exe': 8812, 'steamwebhelper.exe': 9120, 'discord.exe': 15020, 'onedrive.exe': 6604, 'spotify.exe': 13408, 'svchost.exe': 1532 };

export function demoFlows(now = Date.now()) {
  return BASE.map(([app, appName, exe, host, ip, ports, protos, country, city, region, lat, lon, down, up, kind], i) => {
    const as = kind ? null : ASN.find(([p]) => ip.startsWith(p));
    return {
      id: `${exe.toLowerCase()}|${ip}`, app, appName, exe, ip, host, ports, protos, kind: kind ?? 'public',
      country, cc: CC[country] ?? null, city, region, lat, lon, down, up, idle: 0,
      asn: as ? as[1] : null, asOrg: as ? as[2] : null,
      totalDown: Math.round(down * (300 + i * 40)), totalUp: Math.round(up * (300 + i * 40)),
      firstSeen: new Date(now - (300 + i * 40) * 1000).toISOString(), pid: PIDS[exe.toLowerCase()] ?? 4000 + i,
    };
  });
}

const SIGNERS = { chrome: 'Google LLC', steam: 'Valve Corp.', onedrive: 'Microsoft Corporation', spotify: 'Spotify AB', svchost: 'Microsoft Windows' };
const DIRS = { chrome: String.raw`C:\Program Files\Google\Chrome\Application`, steam: String.raw`C:\Program Files (x86)\Steam`, discord: String.raw`C:\Users\demo\AppData\Local\Discord\app-1.0.9200`, onedrive: String.raw`C:\Program Files\Microsoft OneDrive`, spotify: String.raw`C:\Users\demo\AppData\Roaming\Spotify`, svchost: String.raw`C:\Windows\System32` };
const SEP = '\\';

export function totalsOf(flows) {
  return { down: flows.reduce((s, f) => s + f.down, 0), up: flows.reduce((s, f) => s + f.up, 0), count: flows.length };
}

export class DemoSource {
  constructor(mode, version, opts = {}) {
    this.mode = mode;
    this.version = version;
    this.language = ['en', 'ja'].includes(opts.lang) ? opts.lang : 'auto';
    this.uiLang = opts.uiLang ?? 'ja';
    this.updateMode = opts.update ?? null;
    this.checkUpdates = true;
    this.skippedVersion = null;
    this.update = this.updateMode === 'available' ? this.available() : null;
    this.opened = [];
    this.sent = [];
    this.handlers = [];
    this.originId = mode === 'first-run' ? null : 'tokyo';
    this.theme = 'system';
    this.geo = mode === 'nogeo' || mode === 'first-run' ? { status: 'missing', updated: null, progress: null, message: null } : { status: 'ready', updated: '2026-12-01', progress: null, message: null };
    this.flows = mode === 'empty' ? [] : demoFlows();
    this.tick = 0;
    this.revealed = [];
    this.historyDays = 7;
    this.history = mode === 'empty' || mode === 'first-run' ? [] : buildDemoHistory(Date.now(), demoFlows());
    this.imported = null;
  }

  historyStore() { return this.imported ?? this.history; }

  available() { return { status: 'available', version: '9.9.9', url: 'https://github.com/kotaooka/packet-orbit/releases/tag/v9.9.9', reason: null }; }

  lang() { return this.language === 'auto' ? this.uiLang : this.language; }

  historyState() {
    const { first, last } = extentOf(this.historyStore());
    return { days: this.historyDays, source: this.imported ? 'file' : 'local', fileName: this.imported ? 'packet-orbit-history-demo.json' : null, sizeBytes: this.history.length * 1400, first, last };
  }

  onHistory(msg) {
    const b = this.historyStore();
    const later = m => setTimeout(() => this.emit(m), 10);
    switch (msg.action) {
      case 'timeline': { const { first, last } = extentOf(b); later({ type: 'timeline', source: this.historyState().source, first, last, from: msg.from, to: msg.to, bins: timelineOf(b, msg.from, msg.to, msg.bins) }); break; }
      case 'at': { const { at, flows } = atOf(b, msg.t); later({ type: 'historyAt', at, t: msg.t, totals: totalsOf(flows), flows }); break; }
      case 'totals': later({ type: 'totals', key: msg.key, from: msg.from, to: msg.to, flows: periodOf(b, msg.from, msg.to) }); break;
      case 'series': later({ type: 'series', id: msg.id, points: seriesOf(b, msg.id, msg.from, msg.to) }); break;
      case 'export': if (msg.format === 'json' || msg.format === 'csv') later({ type: 'saved', ok: true, cancelled: false, path: ['C:', 'Users', 'demo', 'Documents', `packet-orbit-history-20261205-0900.${msg.format}`].join(SEP) }); break;
      case 'import': this.imported = buildDemoHistory(Date.now() - 86400000, demoFlows(), 3600000); this.emitState(); break;
      case 'close': this.imported = null; this.emitState(); break;
      case 'clear': this.history = []; this.emitState(); break;
    }
  }

  onMessage(fn) { this.handlers.push(fn); }

  emit(msg) { for (const fn of this.handlers) fn(msg); }

  start() {
    this.emitState();
    this.emitSnapshot();
    if (this.mode === 'live') this.timer = setInterval(() => this.step(), 1000);
  }

  stop() { clearInterval(this.timer); }

  origin() {
    const c = DEMO_CITIES.find(c => c.id === this.originId);
    return c ? { id: c.id, name: c.name, lat: c.lat, lon: c.lon } : null;
  }

  emitState() {
    this.emit({ type: 'state', version: this.version, theme: this.theme, originId: this.originId, needsOrigin: !this.originId, geo: this.geo, cities: DEMO_CITIES, view: this.view ?? 'globe', appSort: this.appSort ?? 'rate', earth: this.earth ?? 'real', clouds: this.clouds ?? 'bundled', cloudNote: this.cloudNote ?? null, history: this.historyState(),
      language: this.language, lang: this.lang(), checkUpdates: this.checkUpdates, skippedVersion: this.skippedVersion, update: this.update });
  }

  emitSnapshot() {
    const flows = this.originId ? this.flows : [];
    this.emit({ type: 'snapshot', at: new Date().toISOString(), origin: this.origin(), totals: totalsOf(flows), flows });
  }

  step() {
    this.tick++;
    const base = demoFlows();
    this.flows = base.map((f, i) => {
      const wave = 0.75 + 0.5 * Math.abs(Math.sin(this.tick * 0.7 + i * 1.3));
      const off = i === 6 && this.tick % 24 >= 14;
      const prev = this.flows.find(p => p.id === f.id) ?? f;
      const down = off ? 0 : f.down * wave, up = off ? 0 : f.up * wave;
      return { ...f, down, up, idle: off ? (this.tick % 24) - 14 : 0, totalDown: Math.round(prev.totalDown + down), totalUp: Math.round(prev.totalUp + up), firstSeen: prev.firstSeen };
    });
    this.emitSnapshot();
  }

  send(msg) {
    this.sent.push(msg);
    if (msg.type === 'setOrigin') { this.originId = msg.id; this.emitState(); this.emitSnapshot(); }
    if (msg.type === 'setTheme') { this.theme = msg.theme; this.emitState(); }
    if (msg.type === 'setLanguage' && ['auto', 'en', 'ja'].includes(msg.language)) { this.language = msg.language; this.emitState(); }
    if (msg.type === 'setCheckUpdates') { this.checkUpdates = !!msg.on; this.emitState(); }
    if (msg.type === 'skipUpdate') { this.skippedVersion = msg.version; this.emitState(); }
    if (msg.type === 'openUrl') this.opened.push(msg.url);
    if (msg.type === 'checkUpdate') {
      this.update = { status: 'checking', version: null, url: null, reason: null };
      this.emitState();
      setTimeout(() => {
        this.update = this.updateMode === 'available' ? this.available()
          : this.updateMode === 'error' ? { status: 'error', version: null, url: null, reason: this.lang() === 'en' ? 'No internet connection, or GitHub is not responding.' : 'インターネットにつながらないか、GitHub が応答しません。' }
          : { status: 'latest', version: this.version, url: null, reason: null };
        this.emitState();
      }, 150);
    }
    if (msg.type === 'procInfo') {
      const f = this.flows.find(x => x.id === msg.id);
      if (f) setTimeout(() => this.emit({
        type: 'procInfo', id: f.id, pid: f.pid, path: [DIRS[f.app] ?? String.raw`C:\Program Files\App`, f.exe].join(SEP),
        signer: SIGNERS[f.app] ?? null, signature: SIGNERS[f.app] ? 'signed' : 'unsigned',
      }), 30);
    }
    if (msg.type === 'reveal') this.revealed.push(msg.id);
    if (msg.type === 'setView') { this.view = msg.view; this.emitState(); }
    if (msg.type === 'setAppSort') { this.appSort = msg.sort; this.emitState(); }
    if (msg.type === 'setEarth') { this.earth = msg.earth; this.emitState(); }
    if (msg.type === 'setClouds') { this.clouds = msg.clouds; this.emitState(); }
    if (msg.type === 'setHistory') { this.historyDays = msg.days; this.emitState(); }
    if (msg.type === 'history') this.onHistory(msg);
    if (msg.type === 'exportNow' && (msg.format === 'csv' || msg.format === 'png')) {
      setTimeout(() => this.emit({ type: 'saved', ok: true, cancelled: false, path: String.raw`C:\Users\demo\Documents\packet-orbit-20261205-090000.` + msg.format }), 30);
    }
    if (msg.type === 'geo' && msg.action === 'decline') { this.geo = { ...this.geo, status: 'declined' }; this.emitState(); }
    if (msg.type === 'geo' && msg.action === 'download') {
      this.geo = { status: 'downloading', updated: null, progress: 0, message: null };
      this.emitState();
      let p = 0;
      const id = setInterval(() => {
        p += 0.25;
        this.geo = p >= 1 ? { status: 'ready', updated: '2026-12-01', progress: null, message: null } : { ...this.geo, progress: p };
        this.emitState();
        if (p >= 1) clearInterval(id);
      }, 300);
    }
  }
}
