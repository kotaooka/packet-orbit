import { normalizeSearch } from './format.js';
import { t, compare } from './i18n.js';

const rate = f => (f.down || 0) + (f.up || 0);
const total = f => (f.totalDown || 0) + (f.totalUp || 0);

export function haystack(f) {
  return normalizeSearch([f.appName, f.appNameRaw, f.app, f.exe, f.host, f.ip, f.country, f.countryRaw, f.cc,f.city, f.region, f.asOrg, f.asn != null ? `as${f.asn}` : ''].filter(Boolean).join('\n'));
}

export function matchesQuery(f, query) {
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = haystack(f);
  return words.every(w => hay.includes(w));
}

export function ranking(flows, by, mode, limit = 10) {
  const value = mode === 'total' ? total : rate;
  const map = new Map();
  for (const f of flows) {
    let key, label;
    if (by === 'peer') { key = f.id; label = f.host || f.ip; }
    else if (by === 'country') {
      if (f.kind !== 'public' || !f.country) continue;
      key = f.country; label = f.country;
    } else { key = f.app; label = f.appName; }
    const e = map.get(key) ?? { key, label, value: 0, count: 0, flow: f };
    e.value += value(f);
    e.count++;
    map.set(key, e);
  }
  return [...map.values()].sort((a, b) => b.value - a.value || compare(a.label, b.label)).slice(0, limit);
}

export function appDetail(flows, app) {
  const mine = flows.filter(f => f.app === app);
  if (!mine.length) return null;
  const countries = new Map();
  for (const f of mine) countries.set(f.country, (countries.get(f.country) ?? 0) + rate(f));
  return {
    app,
    name: mine[0].appName,
    exe: mine[0].exe,
    count: mine.length,
    rate: mine.reduce((s, f) => s + rate(f), 0),
    down: mine.reduce((s, f) => s + (f.down || 0), 0),
    up: mine.reduce((s, f) => s + (f.up || 0), 0),
    peers: [...mine].sort((a, b) => rate(b) - rate(a) || a.ip.localeCompare(b.ip)),
    countries: [...countries].map(([country, r]) => ({ country, rate: r })).sort((a, b) => b.rate - a.rate),
  };
}

export class SeriesBuffer {
  constructor(size = 60) {
    this.size = size;
    this.map = new Map();
  }

  push(t, flows) {
    const seen = new Set();
    for (const f of flows) {
      seen.add(f.id);
      const e = this.map.get(f.id) ?? { last: t, pts: [] };
      e.last = t;
      e.pts.push({ t, down: f.down || 0, up: f.up || 0 });
      if (e.pts.length > this.size) e.pts.splice(0, e.pts.length - this.size);
      this.map.set(f.id, e);
    }
    for (const [id, e] of this.map) {
      if (seen.has(id)) continue;
      if (t - e.last > this.size * 1000) { this.map.delete(id); continue; }
      e.pts.push({ t, down: 0, up: 0 });
      if (e.pts.length > this.size) e.pts.splice(0, e.pts.length - this.size);
    }
  }

  get(id) {
    return this.map.get(id)?.pts.slice() ?? [];
  }

  clear() {
    this.map.clear();
  }
}

const r1 = v => Math.round(v * 10) / 10;

export function sparkPath(pts, key, w, h, max) {
  if (!pts.length) return '';
  const y = v => r1(max > 0 ? h - Math.min(1, (v || 0) / max) * h : h);
  if (pts.length === 1) return `M0,${y(pts[0][key])} L${w},${y(pts[0][key])}`;
  const step = w / (pts.length - 1);
  return pts.map((p, i) => `${i ? 'L' : 'M'}${r1(i * step)},${y(p[key])}`).join(' ');
}

export function fmtBytes(b) {
  if (!Number.isFinite(b) || b < 0) b = 0;
  if (b >= 1e9) { const v = b / 1e9; return [v.toFixed(v < 10 ? 2 : 1), 'GB']; }
  if (b >= 1e6) { const v = b / 1e6; return [v.toFixed(v < 100 ? 1 : 0), 'MB']; }
  if (b >= 1e3) { const v = b / 1e3; return [v.toFixed(v < 100 ? 1 : 0), 'KB']; }
  return [String(Math.round(b)), 'B'];
}

export function fmtDuration(ms) {
  const s = Math.max(0, Math.floor((ms || 0) / 1000));
  if (s < 60) return t('dur.s', { s });
  if (s < 3600) return t('dur.ms', { m: Math.floor(s / 60), s: s % 60 });
  return t('dur.hm', { h: Math.floor(s / 3600), m: Math.floor((s % 3600) / 60) });
}

export function orgLabel(f) {
  if (f.asn == null) return f.asOrg || '';
  return f.asOrg ? `AS${f.asn} ${f.asOrg}` : `AS${f.asn}`;
}

export function cardTitle(f) {
  const title = f.host || f.ip;
  if (f.kind === 'private') return { title, place: t('place.private'), sub: t('place.privateSub') };
  const sub = [...new Set([f.city, f.region].filter(Boolean))].join(t('list.sep'));
  return { title, place: f.country || t('place.unknown'), sub };
}

export function sankeyData(flows, dir = 'down', maxPeers = 15) {
  const val = f => Math.max(0, f[dir] || 0);
  const live = flows.filter(f => val(f) > 0).sort((a, b) => val(b) - val(a) || a.id.localeCompare(b.id));
  if (!live.length) return { nodes: [], links: [] };
  const top = new Set(live.slice(0, maxPeers).map(f => f.id));
  const rest = live.length - top.size;
  const nodes = new Map();
  const links = new Map();
  const node = (id, label, kind, extra = {}) => { if (!nodes.has(id)) nodes.set(id, { id, label, kind, ...extra }); };
  const link = (source, target, value, app) => {
    const k = `${source}\u0000${target}`;
    const l = links.get(k) ?? { source, target, value: 0, app };
    l.value += value;
    links.set(k, l);
  };
  for (const f of live) {
    const country = f.country || t('place.unknown');
    node(`a:${f.app}`, f.appName, 'app', { app: f.app });
    node(`c:${country}`, country, 'country', { country, flow: f });
    const peer = top.has(f.id) ? `p:${f.id}` : 'p:*';
    if (top.has(f.id)) node(peer, f.host || f.ip, 'peer', { flowId: f.id, app: f.app });
    else node(peer, t('flow.more', { count: rest }), 'other');
    link(`a:${f.app}`, `c:${country}`, val(f), f.app);
    link(`c:${country}`, peer, val(f), top.has(f.id) ? f.app : null);
  }
  return { nodes: [...nodes.values()], links: [...links.values()] };
}
