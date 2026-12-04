export const DEMO_CITIES = [
  { id: 'tokyo', name: '東京', country: '日本', region: '東京都', lat: 35.69, lon: 139.69 },
  { id: 'osaka', name: '大阪', country: '日本', region: '大阪府', lat: 34.69, lon: 135.5 },
  { id: 'sapporo', name: '札幌', country: '日本', region: '北海道', lat: 43.06, lon: 141.35 },
  { id: 'fukuoka', name: '福岡', country: '日本', region: '福岡県', lat: 33.59, lon: 130.4 },
  { id: 'naha', name: '那覇', country: '日本', region: '沖縄県', lat: 26.21, lon: 127.68 },
  { id: 'seoul', name: 'ソウル', country: '韓国', region: null, lat: 37.57, lon: 126.98 },
  { id: 'london', name: 'ロンドン', country: 'イギリス', region: null, lat: 51.51, lon: -0.13 },
  { id: 'newyork', name: 'ニューヨーク', country: 'アメリカ', region: null, lat: 40.71, lon: -74.01 },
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

export function demoFlows() {
  return BASE.map(([app, appName, exe, host, ip, ports, protos, country, city, region, lat, lon, down, up, kind]) => ({
    id: `${exe.toLowerCase()}|${ip}`, app, appName, exe, ip, host, ports, protos, kind: kind ?? 'public',
    country, city, region, lat, lon, down, up, idle: 0,
  }));
}

export function totalsOf(flows) {
  return { down: flows.reduce((s, f) => s + f.down, 0), up: flows.reduce((s, f) => s + f.up, 0), count: flows.length };
}

export class DemoSource {
  constructor(mode, version) {
    this.mode = mode;
    this.version = version;
    this.sent = [];
    this.handlers = [];
    this.originId = mode === 'first-run' ? null : 'tokyo';
    this.theme = 'system';
    this.geo = mode === 'nogeo' || mode === 'first-run' ? { status: 'missing', updated: null, progress: null, message: null } : { status: 'ready', updated: '2026-12-01', progress: null, message: null };
    this.flows = mode === 'empty' ? [] : demoFlows();
    this.tick = 0;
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
    this.emit({ type: 'state', version: this.version, theme: this.theme, originId: this.originId, needsOrigin: !this.originId, geo: this.geo, cities: DEMO_CITIES });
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
      return { ...f, down: off ? 0 : f.down * wave, up: off ? 0 : f.up * wave, idle: off ? (this.tick % 24) - 14 : 0 };
    });
    this.emitSnapshot();
  }

  send(msg) {
    this.sent.push(msg);
    if (msg.type === 'setOrigin') { this.originId = msg.id; this.emitState(); this.emitSnapshot(); }
    if (msg.type === 'setTheme') { this.theme = msg.theme; this.emitState(); }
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
