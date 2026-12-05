export const BUCKET_MS = 10000;

export function buildDemoHistory(now, base, span = 2 * 3600 * 1000) {
  const end = Math.floor(now / BUCKET_MS) * BUCKET_MS;
  const buckets = [];
  for (let t = end - span, k = 0; t < end; t += BUCKET_MS, k++) {
    const flows = base.map((f, i) => {
      const wave = 0.6 + 0.6 * Math.abs(Math.sin(k * 0.05 + i * 1.3));
      const burst = f.app === 'steam' && t >= now - 70 * 60000 && t < now - 40 * 60000 ? 4 : 1;
      const quiet = f.app === 'discord' && t < now - 90 * 60000 ? 0 : 1;
      return { ...f, down: f.down * wave * burst * quiet, up: f.up * wave * quiet, idle: 0, totalDown: 0, totalUp: 0, firstSeen: null };
    }).filter(f => f.down + f.up > 0);
    buckets.push({ t, flows });
  }
  return buckets;
}

export function extentOf(buckets) {
  return buckets.length ? { first: buckets[0].t, last: buckets.at(-1).t } : { first: null, last: null };
}

export function timelineOf(buckets, from, to, bins) {
  const size = Math.max(1000, Math.ceil((to - from) / Math.max(1, bins) / 1000) * 1000);
  const n = Math.ceil((to - from) / size);
  const out = Array.from({ length: n }, (_, i) => ({ t: from + i * size, down: 0, up: 0 }));
  for (const b of buckets) {
    if (b.t < from || b.t >= to) continue;
    const i = Math.floor((b.t - from) / size);
    for (const f of b.flows) { out[i].down += f.down * 10; out[i].up += f.up * 10; }
  }
  return out;
}

export function periodOf(buckets, from, to) {
  const map = new Map();
  for (const b of buckets) {
    if (b.t < from || b.t >= to) continue;
    for (const f of b.flows) {
      const e = map.get(f.id) ?? { ...f, down: 0, up: 0, idle: 0, totalDown: 0, totalUp: 0 };
      e.totalDown += Math.round(f.down * 10);
      e.totalUp += Math.round(f.up * 10);
      map.set(f.id, e);
    }
  }
  return [...map.values()].sort((a, b) => b.totalDown + b.totalUp - (a.totalDown + a.totalUp));
}

export function atOf(buckets, t) {
  const at = Math.floor(t / BUCKET_MS) * BUCKET_MS;
  const b = buckets.find(x => x.t === at);
  const flows = b ? [...b.flows].sort((a, c) => c.down + c.up - (a.down + a.up)) : [];
  return { at, flows };
}

export function seriesOf(buckets, id, from, to) {
  const out = [];
  for (const b of buckets) {
    if (b.t < from || b.t >= to) continue;
    const f = b.flows.find(x => x.id === id);
    if (f) out.push({ t: b.t, down: f.down, up: f.up });
  }
  return out;
}
