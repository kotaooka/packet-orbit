import { sankey, sankeyLinkHorizontal } from 'd3-sankey';
import { colorFor } from './palette.js';
import { sankeyData } from './model.js';
import { fmtRate, escapeHtml as h } from './format.js';
import { t } from './i18n.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (name, attrs = {}) => {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};

export class FlowView {
  constructor(container, { theme = 'dark', reducedMotion = false } = {}) {
    this.el = container;
    this.theme = theme;
    this.reducedMotion = reducedMotion;
    this.filter = null;
    this.selected = null;
    this.dir = 'down';
    this.active = false;
    this.flows = [];
    this.arcs = new Map();
    this.listeners = { select: [], country: [], app: [] };
    this.frameHooks = [];
    this.nodes = new Map();
    this.links = new Map();
    this.svg = el('svg', { class: 'flow-svg', role: 'img', 'aria-label': t('stage.flow') });
    this.gLinks = el('g', { class: 'f-links' });
    this.gNodes = el('g', { class: 'f-nodes' });
    this.svg.append(this.gLinks, this.gNodes);
    this.el.appendChild(this.svg);
    this.empty = document.createElement('p');
    this.empty.className = 'flow-empty';
    this.empty.textContent = t('flow.empty');
    this.empty.hidden = true;
    this.el.appendChild(this.empty);
    this.tip = document.createElement('div');
    this.tip.className = 'flow-tip panel';
    this.tip.hidden = true;
    this.el.appendChild(this.tip);
    this.ready = Promise.resolve();
    this.bind();
    new ResizeObserver(() => this.render()).observe(this.el);
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  on(type, fn) { (this.listeners[type] ||= []).push(fn); }

  emit(type, v) { for (const fn of this.listeners[type] || []) fn(v); }

  onFrame(fn) { this.frameHooks.push(fn); }

  setActive(v) { this.active = v; if (v) this.render(); }

  setTheme(t) { this.theme = t; this.render(); }

  setReducedMotion(v) { this.reducedMotion = v; this.svg.classList.toggle('still', v); }

  setOrigin() {}

  highlightCountry(c) { this.highlightName = c?.flowsName ?? null; }

  relabel() {
    this.svg.setAttribute('aria-label', t('stage.flow'));
    this.empty.textContent = t('flow.empty');
  }

  setDir(d) { this.dir = d; this.render(); }

  setFilter(pred) {
    this.filter = typeof pred === 'function' ? pred : typeof pred === 'string' ? (f => f.app === pred) : null;
    if (this.selected && this.filter) {
      const f = this.flows.find(x => x.id === this.selected);
      if (f && !this.filter(f)) this.emitSelect(null);
    }
    this.render();
  }

  visible(arc) { return !this.filter || this.filter(arc.flow); }

  select(id, { silent = false } = {}) {
    const next = id && this.arcs.has(id) ? id : null;
    if (silent) { this.selected = next; this.paintSelection(); return; }
    this.emitSelect(next);
  }

  emitSelect(id) {
    this.selected = id;
    this.paintSelection();
    this.emit('select', id ? this.arcs.get(id).flow : null);
  }

  update(flows) {
    this.flows = flows;
    this.arcs = new Map(flows.map(f => [f.id, { id: f.id, flow: f }]));
    if (this.selected && !this.arcs.has(this.selected)) this.emitSelect(null);
    this.render();
  }

  screenPos(id) {
    const n = this.nodes.get(`p:${id}`);
    if (!n?.box) return null;
    const r = this.svg.getBoundingClientRect();
    return { x: r.left + n.box.x0, y: r.top + (n.box.y0 + n.box.y1) / 2, facing: true };
  }

  bind() {
    this.svg.addEventListener('click', e => {
      const n = e.target.closest('[data-node]');
      if (!n) { if (this.selected) this.emitSelect(null); return; }
      const node = this.nodes.get(n.dataset.node)?.data;
      if (!node) return;
      if (node.kind === 'app') this.emit('app', node.app);
      else if (node.kind === 'country') this.emit('country', { name: node.country, flow: node.flow });
      else if (node.kind === 'peer') this.emitSelect(node.flowId);
    });
    this.svg.addEventListener('pointermove', e => {
      const l = e.target.closest('[data-link]');
      if (!l) { this.tip.hidden = true; return; }
      const link = this.links.get(l.dataset.link)?.data;
      if (!link) return;
      const [n, u] = fmtRate(link.value);
      const r = this.el.getBoundingClientRect();
      this.tip.innerHTML = `${h(link.source.label)} → ${h(link.target.label)}<b class="num">${n}</b><span class="unit">${u}</span>`;
      this.tip.hidden = false;
      this.tip.style.transform = `translate(${e.clientX - r.left + 14}px, ${e.clientY - r.top + 14}px)`;
    });
    this.svg.addEventListener('pointerleave', () => { this.tip.hidden = true; });
  }

  render() {
    if (!this.active) return;
    const w = this.el.clientWidth, hgt = this.el.clientHeight;
    if (!w || !hgt) return;
    this.svg.setAttribute('viewBox', `0 0 ${w} ${hgt}`);
    const visible = this.filter ? this.flows.filter(this.filter) : this.flows;
    const data = sankeyData(visible, this.dir, 15);
    this.empty.hidden = data.nodes.length > 0;
    const left = 40, right = Math.max(left + 300, w - 600), top = 132, bottom = hgt - 120;
    let graph = { nodes: [], links: [] };
    if (data.nodes.length) {
      graph = sankey().nodeId(d => d.id).nodeWidth(12).nodePadding(Math.max(6, Math.min(16, (bottom - top) / 40)))
        .nodeSort((a, b) => b.value - a.value).linkSort(null)
        .extent([[left, top], [right, bottom]])({ nodes: data.nodes.map(n => ({ ...n })), links: data.links.map(l => ({ ...l })) });
    }
    const path = sankeyLinkHorizontal();
    const seenL = new Set();
    for (const l of graph.links) {
      const key = `${l.source.id}>${l.target.id}`;
      seenL.add(key);
      let rec = this.links.get(key);
      if (!rec) {
        const p = el('path', { 'data-link': key, class: 'f-link' });
        p.style.d = `path("${path(l)}")`;
        p.style.strokeWidth = '0';
        this.gLinks.appendChild(p);
        rec = { p };
        this.links.set(key, rec);
      }
      rec.data = l;
      const color = l.app ? colorFor(l.app, this.theme) : 'var(--ink-2)';
      rec.p.style.stroke = color;
      rec.p.style.d = `path("${path(l)}")`;
      rec.p.style.strokeWidth = `${Math.max(1, l.width)}`;
      rec.p.dataset.app = l.app ?? '';
    }
    for (const [k, rec] of this.links) if (!seenL.has(k)) { rec.p.remove(); this.links.delete(k); }
    const seenN = new Set();
    for (const n of graph.nodes) {
      seenN.add(n.id);
      let rec = this.nodes.get(n.id);
      if (!rec) {
        const g = el('g', { 'data-node': n.id, class: `f-node f-${n.kind}`, tabindex: '0', role: 'button' });
        const r = el('rect');
        const t = el('text');
        g.append(r, t);
        this.gNodes.appendChild(g);
        rec = { g, r, t };
        this.nodes.set(n.id, rec);
      }
      rec.data = n;
      rec.box = { x0: n.x0, x1: n.x1, y0: n.y0, y1: n.y1 };
      const color = n.kind === 'app' || n.kind === 'peer' ? colorFor(n.app, this.theme) : n.kind === 'other' ? 'var(--ink-2)' : 'var(--accent)';
      Object.assign(rec.r.style, { x: `${n.x0}px`, y: `${n.y0}px`, width: `${n.x1 - n.x0}px`, height: `${Math.max(1, n.y1 - n.y0)}px`, fill: color });
      const [num, unit] = fmtRate(n.value);
      rec.t.setAttribute('text-anchor', 'start');
      rec.t.style.transform = `translate(${n.x1 + 8}px, ${(n.y0 + n.y1) / 2}px)`;
      rec.t.innerHTML = `<tspan class="f-lbl">${h(n.label)}</tspan><tspan class="f-val" dx="8">${num} ${unit}</tspan>`;
      rec.g.setAttribute('aria-label', `${n.label} ${num} ${unit}`);
    }
    for (const [k, rec] of this.nodes) if (!seenN.has(k)) { rec.g.remove(); this.nodes.delete(k); }
    this.paintSelection();
  }

  paintSelection() {
    const sel = this.selected;
    for (const [k, rec] of this.nodes) rec.g.classList.toggle('on', !!sel && k === `p:${sel}`);
    this.svg.classList.toggle('has-sel', !!sel);
    const app = sel ? this.flows.find(f => f.id === sel)?.app : null;
    for (const rec of this.links.values()) rec.p.classList.toggle('on', !!app && (rec.data.target.id === `p:${sel}` || (rec.data.source.id === `a:${app}` && this.flows.some(f => f.id === sel && `c:${f.country || '場所不明'}` === rec.data.target.id))));
  }

  loop() {
    requestAnimationFrame(this.loop);
    if (!this.active) return;
    for (const fn of this.frameHooks) fn();
  }
}
