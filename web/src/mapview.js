import { geoNaturalEarth1, geoPath, geoGraticule10 } from 'd3-geo';
import { colorFor } from './palette.js';
import { subsolar, nightShapes, isNight, CITY_LIGHTS } from './sun.js';

const FADE_AFTER = 10;
const WIDTH_LEVELS = 6;
const MAX_ZOOM = 8;

const THEMES = {
  dark: {
    sea: '#151643', land: '#2F3170', border: 'rgba(170,176,255,.28)', coast: 'rgba(170,176,255,.55)', grat: 'rgba(170,176,255,.07)',
    outline: 'rgba(142,155,255,.55)', origin: '#FFFFFF', additive: true, glow: 0.22, night: ['rgba(3,2,20,.18)', 'rgba(3,2,20,.22)', 'rgba(3,2,20,.24)'], light: 'rgba(255,236,170,1)', lightMid: 'rgba(255,214,120,.45)', hiFill: 'rgba(124,140,255,.35)', hiLine: '#C9CFFF',
  },
  light: {
    sea: '#ECE9FA', land: '#CDC6EE', border: 'rgba(110,96,220,.25)', coast: 'rgba(110,96,220,.5)', grat: 'rgba(90,76,200,.07)',
    outline: 'rgba(110,96,220,.45)', origin: '#2A2370', additive: false, glow: 0.16, night: ['rgba(40,30,110,.05)', 'rgba(40,30,110,.07)', 'rgba(40,30,110,.08)'], light: 'rgba(255,190,90,1)', lightMid: 'rgba(255,170,60,.4)', hiFill: 'rgba(138,124,255,.3)', hiLine: '#5B4BE0',
  },
};

export class MapView {
  constructor(container, { theme = 'dark', reducedMotion = false, countries = null, daylight = true, effects = true } = {}) {
    this.daylight = daylight;
    this.effects = effects;
    this.sun = daylight ? subsolar() : null;
    this.ripples = [];
    if (daylight) setInterval(() => this.setSunTime(new Date()), 60000);
    this.el = container;
    this.theme = theme;
    this.reducedMotion = reducedMotion;
    this.arcs = new Map();
    this.filter = null;
    this.selected = null;
    this.origin = null;
    this.highlight = null;
    this.active = false;
    this.listeners = { select: [], country: [] };
    this.frameHooks = [];
    this.k = 1; this.tx = 0; this.ty = 0;
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.el.appendChild(this.canvas);
    this.base = document.createElement('canvas');
    this.countries = null;
    this.ready = Promise.resolve(countries).then(list => { this.countries = list; this.dirty = true; });
    this.bindPointer();
    new ResizeObserver(() => this.resize()).observe(this.el);
    this.resize();
    this.t0 = performance.now();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  on(type, fn) { (this.listeners[type] ||= []).push(fn); }

  onFrame(fn) { this.frameHooks.push(fn); }

  setCountries(list) { this.countries = list; this.dirty = true; }

  setActive(v) { this.active = v; this.dirty = true; if (v) this.resize(); }

  setTheme(theme) { this.theme = theme; this.dirty = true; }

  setSunTime(date) { if (this.daylight) { this.sun = subsolar(date); this.dirty = true; } }

  setReducedMotion(v) { this.reducedMotion = v; }

  setOrigin(origin) { this.origin = origin; this.buildProjection(); }

  highlightCountry(c) { this.highlight = c || null; this.dirty = true; }

  setFilter(pred) {
    this.filter = typeof pred === 'function' ? pred : typeof pred === 'string' ? (f => f.app === pred) : null;
    const sel = this.selected && this.arcs.get(this.selected);
    if (sel && this.filter && !this.filter(sel.flow)) this.emitSelect(null);
  }

  visible(arc) { return !this.filter || this.filter(arc.flow); }

  select(id, { silent = false } = {}) {
    const next = id && this.arcs.has(id) ? id : null;
    if (silent) { this.selected = next; return; }
    this.emitSelect(next);
  }

  emitSelect(id) {
    this.selected = id;
    for (const fn of this.listeners.select) fn(id ? this.arcs.get(id).flow : null);
  }

  resize() {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(devicePixelRatio, 2);
    this.w = w; this.h = h; this.dpr = dpr;
    for (const c of [this.canvas, this.base]) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    this.buildProjection();
  }

  buildProjection() {
    if (!this.w) return;
    const right = this.w > 720 ? this.w - 360 : this.w - 24;
    this.projection = geoNaturalEarth1().rotate([-(this.origin?.lon ?? 0), 0]).fitExtent([[24, 84], [right, this.h - 112]], { type: 'Sphere' });
    this.clampPan();
    this.relayout();
  }

  project(lon, lat) {
    const p = this.projection?.([lon, lat]);
    return p ? [p[0] * this.k + this.tx, p[1] * this.k + this.ty] : null;
  }

  relayout() {
    this.dirty = true;
    if (!this.projection || !this.origin) return;
    const o = this.project(this.origin.lon, this.origin.lat);
    this.o = o;
    for (const arc of this.arcs.values()) this.layoutArc(arc);
  }

  layoutArc(arc) {
    const o = this.o;
    if (!o) return;
    const f = arc.flow;
    if (arc.local) {
      const ang = arc.index * 2.39996, r = 16 + 7 * Math.sqrt(arc.index);
      arc.p = [o[0] + r * Math.cos(ang), o[1] + r * Math.sin(ang)];
      arc.mid = arc.p;
      return;
    }
    const p = this.project(f.lon, f.lat);
    const dx = p[0] - o[0], dy = p[1] - o[1];
    const len = Math.hypot(dx, dy) || 1;
    const bend = Math.min(0.32 * len, 220 * this.k);
    let nx = -dy / len, ny = dx / len;
    if (ny > 0) { nx = -nx; ny = -ny; }
    arc.a = o; arc.b = p;
    arc.c = [(o[0] + p[0]) / 2 + nx * bend, (o[1] + p[1]) / 2 + ny * bend];
    arc.mid = this.bez(arc, 0.5);
  }

  bez(arc, s) {
    const u = 1 - s;
    return [u * u * arc.a[0] + 2 * u * s * arc.c[0] + s * s * arc.b[0], u * u * arc.a[1] + 2 * u * s * arc.c[1] + s * s * arc.b[1]];
  }

  update(flows) {
    this.lastFlows = flows;
    const max = Math.max(1, ...flows.map(f => f.down + f.up));
    const seen = new Set();
    let localIndex = 0;
    for (const f of flows) {
      if (f.kind === 'unknown') continue;
      if (f.kind === 'public' && (f.lat == null || f.lon == null)) continue;
      const local = f.kind === 'private';
      seen.add(f.id);
      const norm = Math.sqrt((f.down + f.up) / max);
      const level = Math.max(0, Math.min(WIDTH_LEVELS - 1, Math.round(norm * (WIDTH_LEVELS - 1))));
      let arc = this.arcs.get(f.id);
      if (!arc) {
        const born = this.primed && this.effects && !this.reducedMotion ? performance.now() : -Infinity;
        arc = { id: f.id, shown: 0, born, rippled: born === -Infinity };
        this.arcs.set(f.id, arc);
      }
      Object.assign(arc, { flow: f, level, norm, local, index: local ? localIndex++ : 0, alpha: Math.max(0, 1 - (f.idle || 0) / FADE_AFTER) });
      this.layoutArc(arc);
    }
    for (const id of [...this.arcs.keys()]) if (!seen.has(id)) this.arcs.delete(id);
    if (this.selected && !this.arcs.has(this.selected)) this.emitSelect(null);
    if (this.origin) this.primed = true;
  }

  screenPos(id) {
    const arc = this.arcs.get(id);
    if (!arc?.mid) return null;
    const r = this.canvas.getBoundingClientRect();
    return { x: r.left + arc.mid[0], y: r.top + arc.mid[1], facing: true };
  }

  rotateBy(dLon, dLat) {
    this.tx -= dLon * 4 * this.k; this.ty += dLat * 4 * this.k;
    this.clampPan();
    this.relayout();
  }

  clampPan() {
    if (!this.w) return;
    if (this.k <= 1) { this.k = 1; this.tx = 0; this.ty = 0; return; }
    this.tx = Math.min(0, Math.max(this.w - this.w * this.k, this.tx));
    this.ty = Math.min(0, Math.max(this.h - this.h * this.k, this.ty));
  }

  zoomAt(x, y, factor) {
    const k = Math.min(MAX_ZOOM, Math.max(1, this.k * factor));
    const f = k / this.k;
    this.tx = x - (x - this.tx) * f; this.ty = y - (y - this.ty) * f; this.k = k;
    this.clampPan();
    this.relayout();
  }

  bindPointer() {
    const c = this.canvas;
    let down = null;
    c.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, tx: this.tx, ty: this.ty, moved: false }; c.setPointerCapture?.(e.pointerId); });
    c.addEventListener('pointermove', e => {
      if (!down) return;
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (Math.hypot(dx, dy) > 5) down.moved = true;
      if (down.moved && this.k > 1) { this.tx = down.tx + dx; this.ty = down.ty + dy; this.clampPan(); this.relayout(); }
    });
    c.addEventListener('pointerup', e => {
      const d = down; down = null;
      if (!d || d.moved) return;
      const r = c.getBoundingClientRect();
      this.pick(e.clientX - r.left, e.clientY - r.top);
    });
    c.addEventListener('wheel', e => {
      e.preventDefault();
      const r = c.getBoundingClientRect();
      this.zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015));
    }, { passive: false });
  }

  pick(x, y) {
    let best = null, bestD = 9;
    for (const arc of this.arcs.values()) {
      if (!this.visible(arc) || arc.alpha <= 0.05 || !arc.mid) continue;
      if (arc.local) {
        const d = Math.hypot(arc.p[0] - x, arc.p[1] - y);
        if (d < bestD) { bestD = d; best = arc; }
        continue;
      }
      for (let i = 0; i <= 32; i++) {
        const p = this.bez(arc, i / 32);
        const d = Math.hypot(p[0] - x, p[1] - y);
        if (d < bestD) { bestD = d; best = arc; }
      }
    }
    if (best) { this.emitSelect(best.id); return; }
    if (this.selected) this.emitSelect(null);
    const ll = this.projection?.invert?.([(x - this.tx) / this.k, (y - this.ty) / this.k]);
    const back = ll && this.projection(ll);
    const ok = ll && Number.isFinite(ll[0]) && Math.abs(ll[1]) <= 90 && Math.abs(ll[0]) <= 180 && back && Math.hypot(back[0] - (x - this.tx) / this.k, back[1] - (y - this.ty) / this.k) < 1;
    for (const fn of this.listeners.country) fn(ok ? { lat: ll[1], lon: ll[0] } : null);
  }

  paintBase() {
    const t = THEMES[this.theme];
    const ctx = this.base.getContext('2d');
    const dpr = this.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.base.width, this.base.height);
    ctx.setTransform(dpr * this.k, 0, 0, dpr * this.k, dpr * this.tx, dpr * this.ty);
    const path = geoPath(this.projection, ctx);
    const lw = 1 / this.k;
    ctx.beginPath(); path({ type: 'Sphere' }); ctx.fillStyle = t.sea; ctx.fill();
    ctx.lineWidth = 1.5 * lw; ctx.strokeStyle = t.outline; ctx.stroke();
    ctx.beginPath(); path(geoGraticule10()); ctx.lineWidth = lw; ctx.strokeStyle = t.grat; ctx.stroke();
    if (this.countries) {
      ctx.beginPath(); for (const c of this.countries) path(c); ctx.fillStyle = t.land; ctx.fill();
      ctx.lineWidth = 0.6 * lw; ctx.strokeStyle = t.border; ctx.stroke();
    }
    if (this.sun) {
      nightShapes(this.sun).forEach((c, i) => { ctx.beginPath(); path(c); ctx.fillStyle = t.night[i]; ctx.fill(); });
      for (const [lat, lon] of CITY_LIGHTS) {
        if (!isNight(this.sun, lat, lon)) continue;
        const p = this.projection([lon, lat]);
        if (!p) continue;
        const r = 5 / this.k;
        const g = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], r);
        g.addColorStop(0, t.light); g.addColorStop(0.3, t.lightMid); g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g; ctx.fillRect(p[0] - r, p[1] - r, r * 2, r * 2);
      }
    }
    if (this.highlight) {
      ctx.beginPath(); path(this.highlight); ctx.fillStyle = t.hiFill; ctx.fill();
      ctx.lineWidth = 1.6 * lw; ctx.strokeStyle = t.hiLine; ctx.stroke();
    }
    if (this.paintExtra) this.paintExtra(ctx, path, lw);
    this.dirty = false;
  }

  loop(now) {
    requestAnimationFrame(this.loop);
    if (!this.active || !this.w) return;
    const dt = Math.min(0.1, (now - (this.last ?? now)) / 1000);
    this.last = now;
    const t = (now - this.t0) / 1000;
    if (this.dirty) this.paintBase();
    const ctx = this.ctx, dpr = this.dpr, th = THEMES[this.theme];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.drawImage(this.base, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const motion = this.reducedMotion ? 0 : 1;
    for (const arc of this.arcs.values()) {
      const target = (this.visible(arc) ? 1 : 0) * (this.selected && this.selected !== arc.id ? 0.12 : 1) * arc.alpha;
      arc.shown += (target - arc.shown) * Math.min(1, dt * (this.reducedMotion ? 30 : 8));
      if (arc.shown < 0.01 || !arc.mid) continue;
      const color = colorFor(arc.flow.app, this.theme);
      if (arc.local) {
        const pulse = 1 + 0.25 * Math.sin(t * 3 * motion + arc.index);
        ctx.globalAlpha = 0.9 * arc.shown;
        ctx.beginPath(); ctx.arc(arc.p[0], arc.p[1], (3 + arc.level * 0.6) * pulse, 0, Math.PI * 2);
        ctx.lineWidth = 1.6; ctx.strokeStyle = color; ctx.stroke();
        continue;
      }
      const grow = arc.born === -Infinity ? 1 : Math.min(1, (now - arc.born) / 900);
      if (grow >= 1 && !arc.rippled) { arc.rippled = true; if (this.visible(arc)) this.ripples.push({ id: arc.id, t0: now, color: colorFor(arc.flow.app, this.theme) }); }
      const w = 1 + arc.level * 0.55;
      ctx.lineCap = 'round';
      ctx.globalCompositeOperation = th.additive ? 'lighter' : 'source-over';
      ctx.globalAlpha = th.glow * arc.shown;
      this.strokeArc(arc, grow, w * 4, color);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.85 * arc.shown;
      this.strokeArc(arc, grow, w, color);
      const n = 2 + arc.level * 2, speed = 0.12 + 0.05 * arc.level;
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = arc.shown;
      for (let j = 0; j < n; j++) {
        const s = ((j / n) + t * speed * motion) % 1;
        if (s > grow) continue;
        const p = this.bez(arc, s);
        ctx.beginPath(); ctx.arc(p[0], p[1], 1.2 + arc.level * 0.25, 0, Math.PI * 2); ctx.fill();
      }
    }
    this.ripples = this.ripples.filter(r => {
      const k = (now - r.t0) / 1400;
      const arc = this.arcs.get(r.id);
      if (k >= 1 || !arc?.b) return false;
      ctx.globalAlpha = (1 - k) * 0.9;
      ctx.lineWidth = 1.6; ctx.strokeStyle = r.color;
      ctx.beginPath(); ctx.arc(arc.b[0], arc.b[1], 3 + k * 26, 0, Math.PI * 2); ctx.stroke();
      return true;
    });
    ctx.globalAlpha = 1;
    if (this.o) {
      ctx.fillStyle = th.origin;
      ctx.beginPath(); ctx.arc(this.o[0], this.o[1], 4, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 3; i++) {
        const k = this.reducedMotion ? i / 3 : (t * 0.5 + i / 3) % 1;
        ctx.globalAlpha = (1 - k) * 0.7;
        ctx.beginPath(); ctx.arc(this.o[0], this.o[1], 4 + k * 18, 0, Math.PI * 2); ctx.lineWidth = 1.2; ctx.strokeStyle = th.origin; ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    if (this.paintOverlay) this.paintOverlay(ctx, now);
    for (const fn of this.frameHooks) fn();
  }

  strokeArc(arc, grow, width, color) {
    const ctx = this.ctx;
    ctx.lineWidth = width; ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(arc.a[0], arc.a[1]);
    if (grow >= 1) ctx.quadraticCurveTo(arc.c[0], arc.c[1], arc.b[0], arc.b[1]);
    else for (let i = 1; i <= 24; i++) { const p = this.bez(arc, (i / 24) * grow); ctx.lineTo(p[0], p[1]); }
    ctx.stroke();
  }
}
