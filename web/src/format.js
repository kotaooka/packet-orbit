import { compare } from './i18n.js';

export function fmtRate(b) {
  if (!Number.isFinite(b) || b < 0) b = 0;
  if (b >= 1e6) return [(b / 1e6).toFixed(b >= 1e7 ? 1 : 2), 'MB/s'];
  if (b >= 1e3) return [(b / 1e3).toFixed(0), 'KB/s'];
  return [b.toFixed(0), 'B/s'];
}

export function distanceKm(a, b) {
  const r = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)));
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function groupByApp(flows, sort = 'rate') {
  const map = new Map();
  for (const f of flows) {
    const g = map.get(f.app) ?? { app: f.app, name: f.appName, rate: 0, count: 0 };
    g.rate += f.down + f.up;
    g.count++;
    map.set(f.app, g);
  }
  const byName = (a, b) => compare(a.name, b.name) || a.app.localeCompare(b.app);
  const order = sort === 'name' ? byName : sort === 'count' ? (a, b) => b.count - a.count || byName(a, b) : (a, b) => b.rate - a.rate || byName(a, b);
  return [...map.values()].sort(order);
}

export function normalizeSearch(s) {
  return String(s ?? '').normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60)).trim();
}
