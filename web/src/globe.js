import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { feature } from 'topojson-client';
import { geoEquirectangular, geoPath, geoGraticule10 } from 'd3-geo';
import { colorFor } from './palette.js';
import { subsolar, nightShapes, isNight, CITY_LIGHTS } from './sun.js';

const D = Math.PI / 180;
const FADE_AFTER = 10;
const WIDTH_LEVELS = 6;

export function ll2v(lat, lon, r = 1) {
  const phi = (90 - lat) * D, th = (lon + 180) * D;
  return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(th), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(th));
}

const THEMES = {
  dark: {
    sea: ['#191A4C', '#121238'], landGlow: 'rgba(124,140,255,.25)', land: '#2F3170', coast: 'rgba(170,176,255,.55)', grat: 'rgba(170,176,255,.08)',
    atmosphere: '#8E9BFF', atmoK: 0.75, ambient: 0.9, key: 1.6, origin: '#FFFFFF', additive: true, glow: 0.14, night: ['rgba(3,2,20,.16)', 'rgba(3,2,20,.2)', 'rgba(3,2,20,.22)'], light: 'rgba(255,236,170,1)', lightMid: 'rgba(255,214,120,.45)', hiFill: 'rgba(124,140,255,.35)', hiLine: '#C9CFFF',
  },
  light: {
    sea: ['#E4E0F8', '#F4F2FD'], landGlow: 'rgba(138,124,255,.18)', land: '#CDC6EE', coast: 'rgba(110,96,220,.5)', grat: 'rgba(90,76,200,.08)',
    atmosphere: '#8A7CFF', atmoK: 0.55, ambient: 1.6, key: 1.1, origin: '#2A2370', additive: false, glow: 0.1, night: ['rgba(40,30,110,.05)', 'rgba(40,30,110,.07)', 'rgba(40,30,110,.08)'], light: 'rgba(255,190,90,1)', lightMid: 'rgba(255,170,60,.4)', hiFill: 'rgba(138,124,255,.3)', hiLine: '#5B4BE0',
  },
};

function dotTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.35, 'rgba(255,255,255,.9)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class Globe {
  constructor(container, { theme = 'dark', reducedMotion = false, landUrl = './land.json', viewOffsetX = 0.12, interactive = true, zoom = true, daylight = false, effects = false } = {}) {
    this.daylight = daylight;
    this.effects = effects;
    this.ripples = [];
    this.seenIds = new Set();
    this.pulse = 0;
    this.pulseTarget = 0;
    this.el = container;
    this.theme = theme;
    this.reducedMotion = reducedMotion;
    this.viewOffsetX = viewOffsetX;
    this.arcs = new Map();
    this.filter = null;
    this.selected = null;
    this.origin = null;
    this.listeners = { select: [], country: [] };
    this.dot = dotTexture();
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.el.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    this.camera.position.set(0, 0, 4.9);
    this.scene.add(this.camera);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.08, enablePan: false, minDistance: 2.2, maxDistance: 8, rotateSpeed: 0.5 });
    this.controls.addEventListener('start', () => { this.fly = null; });
    this.controls.enabled = interactive;
    this.controls.enableZoom = zoom;
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.arcGroup = new THREE.Group();
    this.group.add(this.arcGroup);
    this.ambient = new THREE.AmbientLight(0xffffff, 1);
    this.keyLight = new THREE.DirectionalLight(0xffffff, 1);
    this.keyLight.position.set(-3, 2, 4);
    this.camera.add(this.keyLight);
    this.scene.add(this.ambient);
    this.sun = daylight ? subsolar() : null;
    this.ready = this.loadLand(landUrl).then(() => { this.buildEarth(); this.applyTheme(); });
    if (daylight) setInterval(() => this.setSunTime(new Date()), 60000);
    this.raycaster = new THREE.Raycaster();
    this.clock = new THREE.Clock();
    this.tmp = new THREE.Vector3();
    this.bindPointer();
    new ResizeObserver(() => this.resize()).observe(this.el);
    this.resize();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  on(type, fn) { this.listeners[type].push(fn); }

  async loadLand(url) {
    const topo = await (await fetch(url)).json();
    this.land = feature(topo, topo.objects.land);
  }

  buildEarth() {
    this.earthMat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
    this.earth = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), this.earthMat);
    this.group.add(this.earth);
    this.atmoMat = new THREE.ShaderMaterial({
      uniforms: { c: { value: new THREE.Color() }, p: { value: 2.2 }, k: { value: 0.75 } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
      fragmentShader: 'uniform vec3 c; uniform float p; uniform float k; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(clamp(abs(dot(vN, vV)) / 0.52, 0.0, 1.0), p); gl_FragColor = vec4(c, f*k); }',
      transparent: true, side: THREE.BackSide, depthWrite: false,
    });
    this.group.add(new THREE.Mesh(new THREE.SphereGeometry(1.16, 96, 64), this.atmoMat));
    this.originGroup = new THREE.Group();
    this.group.add(this.originGroup);
  }

  paintTexture(t) {
    const W = 4096, H = 2048;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    const path = geoPath(geoEquirectangular().scale(W / (2 * Math.PI)).translate([W / 2, H / 2]), ctx);
    const sea = ctx.createLinearGradient(0, 0, 0, H);
    sea.addColorStop(0, t.sea[0]); sea.addColorStop(0.5, t.sea[1]); sea.addColorStop(1, t.sea[0]);
    ctx.fillStyle = sea; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.filter = 'blur(18px)'; ctx.beginPath(); path(this.land); ctx.fillStyle = t.landGlow; ctx.fill(); ctx.restore();
    ctx.beginPath(); path(this.land); ctx.fillStyle = t.land; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = t.coast; ctx.stroke();
    ctx.beginPath(); path(geoGraticule10()); ctx.lineWidth = 1.2; ctx.strokeStyle = t.grat; ctx.stroke();
    if (this.sun) {
      nightShapes(this.sun).forEach((c, i) => { ctx.beginPath(); path(c); ctx.fillStyle = t.night[i]; ctx.fill(); });
      for (const [lat, lon] of CITY_LIGHTS) {
        if (!isNight(this.sun, lat, lon)) continue;
        const x = (lon + 180) / 360 * W, y = (90 - lat) / 180 * H;
        const g = ctx.createRadialGradient(x, y, 0, x, y, 14);
        g.addColorStop(0, t.light); g.addColorStop(0.25, t.lightMid); g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g; ctx.fillRect(x - 14, y - 14, 28, 28);
      }
    }
    if (this.highlight) {
      ctx.save(); ctx.beginPath(); path(this.highlight); ctx.fillStyle = t.hiFill; ctx.fill();
      ctx.filter = 'blur(6px)'; ctx.lineWidth = 10; ctx.strokeStyle = t.hiLine; ctx.stroke();
      ctx.filter = 'none'; ctx.lineWidth = 3; ctx.stroke(); ctx.restore();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    return tex;
  }

  setTheme(theme) {
    if (theme === this.theme) return;
    this.theme = theme;
    this.ready.then(() => this.applyTheme());
  }

  applyTheme() {
    const t = THEMES[this.theme];
    this.earthMat.map?.dispose();
    this.earthMat.map = this.paintTexture(t);
    this.earthMat.needsUpdate = true;
    this.ambient.intensity = t.ambient;
    this.keyLight.intensity = t.key;
    this.atmoMat.uniforms.c.value.set(t.atmosphere);
    this.atmoMat.uniforms.k.value = t.atmoK;
    this.atmoBase = t.atmoK;
    this.atmoMat.blending = t.additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    this.atmoMat.needsUpdate = true;
    for (const arc of this.arcs.values()) this.disposeArc(arc);
    this.arcs.clear();
    if (this.origin) this.buildOrigin();
    if (this.lastFlows) this.update(this.lastFlows);
  }

  setReducedMotion(v) { this.reducedMotion = v; }

  setOrigin(origin, { look = true } = {}) {
    const changed = !this.origin || this.origin.id !== origin.id;
    this.origin = origin;
    this.ready.then(() => {
      this.buildOrigin();
      if (changed) {
        for (const arc of this.arcs.values()) this.disposeArc(arc);
        this.arcs.clear();
        if (this.lastFlows) this.update(this.lastFlows);
      }
      if (look && changed) this.lookAt(origin.lat - 6, origin.lon + 22);
    });
  }

  lookAt(lat, lon) {
    const dist = this.camera.position.length();
    this.camera.position.copy(ll2v(lat, lon, dist));
    this.controls.update();
  }

  flyTo(dir, { dist = this.camera.position.length(), instant = false, dur = 2.2 } = {}) {
    const to = dir.clone().normalize().multiplyScalar(dist);
    if (instant) { this.fly = null; this.camera.position.copy(to); this.controls.update(); return; }
    this.fly = { from: this.camera.position.clone(), to, t0: this.clock.elapsedTime, dur };
  }

  flyToArc(id, opts) {
    const arc = this.arcs.get(id);
    if (!arc) return false;
    this.flyTo(arc.mid.clone().applyMatrix4(this.group.matrixWorld), opts);
    return true;
  }

  buildOrigin() {
    for (const c of [...this.originGroup.children]) { this.originGroup.remove(c); c.geometry.dispose(); c.material.dispose(); }
    const t = THEMES[this.theme];
    const o = ll2v(this.origin.lat, this.origin.lon, 1.002);
    const out = o.clone().multiplyScalar(2);
    const dotM = new THREE.Mesh(new THREE.CircleGeometry(0.014, 32), new THREE.MeshBasicMaterial({ color: t.origin }));
    dotM.position.copy(o); dotM.lookAt(out); this.originGroup.add(dotM);
    this.rings = [];
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(new THREE.RingGeometry(0.018, 0.022, 48), new THREE.MeshBasicMaterial({ color: t.origin, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
      r.position.copy(o); r.lookAt(out); r.userData.phase = i / 3; this.originGroup.add(r); this.rings.push(r);
    }
  }

  update(flows) {
    this.lastFlows = flows;
    if (!this.earth || !this.origin) return;
    const t = THEMES[this.theme];
    const max = Math.max(1, ...flows.map(f => f.down + f.up));
    const seen = new Set();
    let localIndex = 0;
    for (const f of flows) {
      const local = f.kind === 'private' || (f.kind === 'public' && this.angleTo(f) < 0.03);
      if (f.kind === 'unknown') continue;
      if (f.kind === 'public' && (f.lat == null || f.lon == null)) continue;
      seen.add(f.id);
      const norm = Math.sqrt((f.down + f.up) / max);
      let level = Math.max(0, Math.min(WIDTH_LEVELS - 1, Math.round(norm * (WIDTH_LEVELS - 1))));
      let arc = this.arcs.get(f.id);
      let prevShown = 0;
      if (arc && arc.local === local && arc.level !== level && Math.abs(norm * (WIDTH_LEVELS - 1) - arc.level) < 0.75) level = arc.level;
      if (arc && (arc.level !== level || arc.local !== local)) { prevShown = arc.shown; this.disposeArc(arc); arc = null; }
      if (!arc) {
        arc = local ? this.buildLocal(f, localIndex, level, t) : this.buildArc(f, level, t);
        arc.shown = prevShown;
        const fresh = !this.seenIds.has(f.id);
        if (this.seenIds.size > 5000) this.seenIds.clear();
        this.seenIds.add(f.id);
        arc.born = !fresh || prevShown > 0 || !this.primed || this.reducedMotion || !this.effects ? -Infinity : this.clock.elapsedTime;
        arc.rippled = arc.born === -Infinity;
        this.arcs.set(f.id, arc);
      }
      if (local) localIndex++;
      arc.flow = f;
      arc.norm = norm;
      arc.alpha = Math.max(0, 1 - f.idle / FADE_AFTER);
    }
    for (const [id, arc] of this.arcs) {
      if (!seen.has(id)) { this.disposeArc(arc); this.arcs.delete(id); }
    }
    if (this.selected && !this.arcs.has(this.selected)) this.emitSelect(null);
    if (this.origin && this.earth) this.primed = true;
    this.pulseTarget = Math.min(1, Math.log10(1 + flows.reduce((a, f) => a + f.down + f.up, 0)) / 7.5);
  }

  setSunTime(date) {
    if (!this.daylight) return;
    this.sun = subsolar(date);
    this.ready.then(() => {
      this.earthMat.map?.dispose();
      this.earthMat.map = this.paintTexture(THEMES[this.theme]);
      this.earthMat.needsUpdate = true;
    });
  }

  addRipple(arc) {
    if (!this.visible(arc)) return;
    const f = arc.flow;
    const p = ll2v(f.lat, f.lon, 1.004);
    const m = new THREE.Mesh(new THREE.RingGeometry(0.008, 0.012, 48), new THREE.MeshBasicMaterial({ color: arc.color, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    m.position.copy(p); m.lookAt(p.clone().multiplyScalar(2));
    this.arcGroup.add(m);
    this.ripples.push({ mesh: m, t0: this.clock.elapsedTime, id: arc.id });
  }

  angleTo(f) {
    return ll2v(this.origin.lat, this.origin.lon).angleTo(ll2v(f.lat, f.lon));
  }

  buildArc(f, level, t) {
    const color = new THREE.Color(colorFor(f.app, this.theme));
    const a = ll2v(this.origin.lat, this.origin.lon), b = ll2v(f.lat, f.lon);
    const ang = a.angleTo(b);
    const h = Math.max(0.09, 0.46 * ang);
    const sinA = Math.sin(ang);
    const pts = [];
    for (let s = 0; s <= 64; s++) {
      const u = s / 64;
      const q = a.clone().multiplyScalar(Math.sin((1 - u) * ang) / sinA).add(b.clone().multiplyScalar(Math.sin(u * ang) / sinA));
      pts.push(q.multiplyScalar(1 + h * Math.sin(Math.PI * u) + 0.003));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const rad = 0.0018 + (0.0062 - 0.0018) * (level / (WIDTH_LEVELS - 1));
    const blending = t.additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    const core = new THREE.Mesh(new THREE.TubeGeometry(curve, 128, rad, 8), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false }));
    const glow = new THREE.Mesh(new THREE.TubeGeometry(curve, 96, rad * 4, 8), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: t.glow, blending, depthWrite: false }));
    const hit = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, Math.max(0.02, rad * 5), 6), new THREE.MeshBasicMaterial({ visible: false }));
    const n = 2 + level * 2;
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
    const packets = new THREE.Points(pg, new THREE.PointsMaterial({
      color: color.clone().lerp(new THREE.Color('#ffffff'), 0.55), size: 0.05 * (0.7 + 0.12 * level), map: this.dot,
      transparent: true, blending, depthWrite: false,
    }));
    const group = new THREE.Group();
    group.add(glow, core, packets, hit);
    this.arcGroup.add(group);
    return { id: f.id, group, core, glow, packets, hit, curve, level, local: false, n, speed: 0.12 + 0.05 * level, mid: curve.getPoint(0.5), color, alpha: 1, shown: 0 };
  }

  buildLocal(f, i, level, t) {
    const color = new THREE.Color(colorFor(f.app, this.theme));
    const ang = i * 2.39996;
    const r = 0.9 + 0.35 * Math.sqrt(i);
    const p = ll2v(this.origin.lat + r * Math.sin(ang), this.origin.lon + r * 1.25 * Math.cos(ang), 1.003);
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.006, 0.012 + 0.003 * level, 32), new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    mesh.position.copy(p); mesh.lookAt(p.clone().multiplyScalar(2));
    const hit = new THREE.Mesh(new THREE.CircleGeometry(0.035, 16), new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }));
    hit.position.copy(p); hit.lookAt(p.clone().multiplyScalar(2));
    const group = new THREE.Group();
    group.add(mesh, hit);
    this.arcGroup.add(group);
    return { id: f.id, group, mesh, hit, level, local: true, mid: p, color, alpha: 1, shown: 0, phase: i };
  }

  disposeArc(arc) {
    this.arcGroup.remove(arc.group);
    arc.group.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  }

  setFilter(pred) {
    this.filter = typeof pred === 'function' ? pred : typeof pred === 'string' ? (f => f.app === pred) : null;
    const sel = this.selected && this.arcs.get(this.selected);
    if (sel && this.filter && !this.filter(sel.flow)) this.emitSelect(null);
  }

  highlightCountry(country) {
    this.highlight = country || null;
    this.ready.then(() => {
      this.earthMat.map?.dispose();
      this.earthMat.map = this.paintTexture(THEMES[this.theme]);
      this.earthMat.needsUpdate = true;
    });
  }

  select(id, { silent = false } = {}) {
    const next = id && this.arcs.has(id) ? id : null;
    if (silent) { this.selected = next; return; }
    this.emitSelect(next);
  }

  setActive(v) { this.active = v; if (v) this.resize(); }

  emitSelect(id) {
    this.selected = id;
    for (const fn of this.listeners.select) fn(id ? this.arcs.get(id).flow : null);
  }

  visible(arc) { return !this.filter || this.filter(arc.flow); }

  screenPos(id) {
    const arc = this.arcs.get(id);
    if (!arc) return null;
    const p = arc.mid.clone().applyMatrix4(this.group.matrixWorld).project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    const facing = arc.mid.clone().normalize().dot(this.camera.position.clone().normalize()) > -0.1;
    return { x: rect.left + (p.x + 1) / 2 * rect.width, y: rect.top + (1 - p.y) / 2 * rect.height, facing };
  }

  bindPointer() {
    const canvas = this.renderer.domElement;
    let down = null;
    canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
    canvas.addEventListener('pointerup', e => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
      const rect = canvas.getBoundingClientRect();
      this.raycaster.setFromCamera(new THREE.Vector2((e.clientX - rect.left) / rect.width * 2 - 1, -(e.clientY - rect.top) / rect.height * 2 + 1), this.camera);
      const targets = [...this.arcs.values()].filter(a => this.visible(a) && a.alpha > 0.05);
      const hits = this.raycaster.intersectObjects(targets.map(a => a.hit), false);
      const earthHit = this.earth ? this.raycaster.intersectObject(this.earth, false)[0] : null;
      const hit = hits.find(h => !earthHit || h.distance <= earthHit.distance + 0.001);
      if (hit) { this.emitSelect(targets.find(a => a.hit === hit.object).id); return; }
      if (this.selected) this.emitSelect(null);
      if (earthHit) {
        const v = this.group.worldToLocal(earthHit.point.clone()).normalize();
        const lat = 90 - Math.acos(Math.max(-1, Math.min(1, v.y))) / D;
        let lon = Math.atan2(v.z, -v.x) / D - 180;
        if (lon < -180) lon += 360;
        for (const fn of this.listeners.country) fn({ lat, lon });
      } else for (const fn of this.listeners.country) fn(null);
    });
  }

  rotateBy(dLon, dLat) {
    const s = new THREE.Spherical().setFromVector3(this.camera.position);
    s.theta += dLon * D;
    s.phi = Math.min(Math.PI - 0.1, Math.max(0.1, s.phi - dLat * D));
    this.camera.position.setFromSpherical(s);
    this.controls.update();
  }

  resize() {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.setViewOffset(w, h, w > 720 ? this.viewOffsetX * w : 0, 0, w, h);
    this.camera.updateProjectionMatrix();
  }

  loop() {
    if (this.active === false) { this.clock.getDelta(); requestAnimationFrame(this.loop); return; }
    const dt = Math.min(0.1, this.clock.getDelta());
    const t = this.clock.elapsedTime;
    if (this.fly) {
      const k = Math.min(1, (t - this.fly.t0) / this.fly.dur);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      const len = this.fly.from.length() + (this.fly.to.length() - this.fly.from.length()) * e;
      this.camera.position.copy(this.fly.from.clone().normalize().lerp(this.fly.to.clone().normalize(), e).normalize().multiplyScalar(len));
      if (k >= 1) this.fly = null;
    }
    this.controls.update();
    const motion = this.reducedMotion ? 0 : 1;
    if (this.rings) this.rings.forEach(r => {
      const k = this.reducedMotion ? r.userData.phase : (t * 0.5 + r.userData.phase) % 1;
      r.scale.setScalar(1 + k * 3.5); r.material.opacity = (1 - k) * 0.8;
    });
    const theme = THEMES[this.theme];
    for (const arc of this.arcs.values()) {
      const target = (this.visible(arc) ? 1 : 0) * (this.selected && this.selected !== arc.id ? 0.12 : 1) * arc.alpha;
      arc.shown += (target - arc.shown) * Math.min(1, dt * (this.reducedMotion ? 30 : 8));
      arc.group.visible = arc.shown > 0.01;
      if (arc.local) {
        arc.mesh.material.opacity = 0.9 * arc.shown;
        arc.mesh.scale.setScalar(1 + 0.25 * Math.sin(t * 3 * motion + arc.phase));
        continue;
      }
      arc.core.material.opacity = 0.85 * arc.shown;
      arc.glow.material.opacity = theme.glow * arc.shown;
      arc.packets.material.opacity = arc.shown;
      const grow = arc.born === -Infinity ? 1 : Math.min(1, (t - arc.born) / 0.9);
      if (grow < 1 || arc.growing) {
        arc.growing = grow < 1;
        for (const m of [arc.core, arc.glow]) m.geometry.setDrawRange(0, grow >= 1 ? Infinity : Math.ceil(m.geometry.index.count * grow / 6) * 6);
      }
      if (grow >= 1 && !arc.rippled) { arc.rippled = true; this.addRipple(arc); }
      const arr = arc.packets.geometry.attributes.position.array;
      for (let j = 0; j < arc.n; j++) {
        const s = (((j / arc.n) + t * arc.speed * motion) % 1) * grow;
        arc.curve.getPoint(s, this.tmp);
        arr[j * 3] = this.tmp.x; arr[j * 3 + 1] = this.tmp.y; arr[j * 3 + 2] = this.tmp.z;
      }
      arc.packets.geometry.attributes.position.needsUpdate = true;
    }
    this.ripples = this.ripples.filter(r => {
      const k = (t - r.t0) / 1.4;
      if (k >= 1) { this.arcGroup.remove(r.mesh); r.mesh.geometry.dispose(); r.mesh.material.dispose(); return false; }
      r.mesh.scale.setScalar(1 + k * 7);
      r.mesh.material.opacity = (1 - k) * 0.9;
      return true;
    });
    if (this.atmoMat && this.effects && !this.reducedMotion) {
      this.pulse += (this.pulseTarget - this.pulse) * Math.min(1, dt * 0.6);
      this.atmoMat.uniforms.k.value = this.atmoBase * (0.78 + 0.5 * this.pulse);
    } else if (this.atmoMat && this.atmoBase != null) this.atmoMat.uniforms.k.value = this.atmoBase;
    for (const fn of this.frameHooks || []) fn();
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame(this.loop);
  }

  onFrame(fn) { (this.frameHooks ||= []).push(fn); }
}
