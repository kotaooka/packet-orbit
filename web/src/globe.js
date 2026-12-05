import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { feature } from 'topojson-client';
import { geoEquirectangular, geoPath, geoGraticule10 } from 'd3-geo';
import { colorFor } from './palette.js';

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
    atmosphere: '#8E9BFF', atmoK: 0.75, ambient: 0.9, key: 1.6, origin: '#FFFFFF', additive: true, glow: 0.14, hiFill: 'rgba(124,140,255,.35)', hiLine: '#C9CFFF',
  },
  light: {
    sea: ['#E4E0F8', '#F4F2FD'], landGlow: 'rgba(138,124,255,.18)', land: '#CDC6EE', coast: 'rgba(110,96,220,.5)', grat: 'rgba(90,76,200,.08)',
    atmosphere: '#8A7CFF', atmoK: 0.55, ambient: 1.6, key: 1.1, origin: '#2A2370', additive: false, glow: 0.1, hiFill: 'rgba(138,124,255,.3)', hiLine: '#5B4BE0',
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
  constructor(container, { theme = 'dark', reducedMotion = false, landUrl = './land.json', viewOffsetX = 0.12, interactive = true, zoom = true } = {}) {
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
    this.ready = this.loadLand(landUrl).then(() => { this.buildEarth(); this.applyTheme(); });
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
      const arr = arc.packets.geometry.attributes.position.array;
      for (let j = 0; j < arc.n; j++) {
        const s = ((j / arc.n) + t * arc.speed * motion) % 1;
        arc.curve.getPoint(s, this.tmp);
        arr[j * 3] = this.tmp.x; arr[j * 3 + 1] = this.tmp.y; arr[j * 3 + 2] = this.tmp.z;
      }
      arc.packets.geometry.attributes.position.needsUpdate = true;
    }
    for (const fn of this.frameHooks || []) fn();
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame(this.loop);
  }

  onFrame(fn) { (this.frameHooks ||= []).push(fn); }
}
