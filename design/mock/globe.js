// 3 案で共有する地球儀の描画（モックアップ用）
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import * as topojson from 'https://esm.sh/topojson-client@3';
import { geoContains, geoEquirectangular, geoPath, geoGraticule10 } from 'https://esm.sh/d3-geo@3';
import { ORIGIN, CONNS } from './data.js';

const D = Math.PI / 180;
export function ll2v(lat, lon, r = 1) {
  const phi = (90 - lat) * D, th = (lon + 180) * D;
  return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(th), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(th));
}

let landCache;
async function loadLand() {
  if (!landCache) {
    const topo = await (await fetch('https://unpkg.com/world-atlas@2/land-110m.json')).json();
    landCache = topojson.feature(topo, topo.objects.land);
  }
  return landCache;
}

function dotTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.35, 'rgba(255,255,255,.9)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export async function createGlobe(cfg) {
  const el = cfg.container;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  el.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  const v = cfg.view || { lat: 32, lon: 160, dist: 3.4 };
  camera.position.copy(ll2v(v.lat, v.lon, v.dist));
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.enablePan = false; controls.minDistance = 2.0; controls.maxDistance = 6;
  controls.rotateSpeed = 0.5;
  controls.autoRotate = !!cfg.autoRotate; controls.autoRotateSpeed = 0.25;

  const C = cfg.colors;
  const globeGroup = new THREE.Group(); scene.add(globeGroup);
  const land = await loadLand();

  // 地球本体
  if (cfg.landStyle === 'dots') {
    const base = new THREE.Mesh(new THREE.SphereGeometry(0.995, 96, 64),
      new THREE.MeshBasicMaterial({ color: C.ocean }));
    globeGroup.add(base);
    const pos = [];
    const step = 1.25;
    for (let lat = -84; lat <= 84; lat += step) {
      const n = Math.max(1, Math.round(360 * Math.cos(lat * D) / step));
      for (let i = 0; i < n; i++) {
        const lon = -180 + (i * 360) / n;
        if (geoContains(land, [lon, lat])) { const p = ll2v(lat, lon, 1.001); pos.push(p.x, p.y, p.z); }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const landPts = new THREE.Points(g, new THREE.PointsMaterial({
      color: C.land, size: cfg.dotSize ?? 0.011, map: dotTexture(), transparent: true, depthWrite: false, alphaTest: 0.05,
    }));
    landPts.renderOrder = 1; globeGroup.add(landPts);
  } else {
    const W = 4096, H = 2048;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    const proj = geoEquirectangular().scale(W / (2 * Math.PI)).translate([W / 2, H / 2]);
    const path = geoPath(proj, ctx);
    cfg.paintTexture(ctx, W, H, path, land, geoGraticule10());
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const mat = cfg.lit
      ? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0 })
      : new THREE.MeshBasicMaterial({ map: tex });
    globeGroup.add(new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), mat));
    if (cfg.lit) {
      scene.add(new THREE.AmbientLight(0xffffff, cfg.lit.ambient));
      const dl = new THREE.DirectionalLight(0xffffff, cfg.lit.key);
      dl.position.set(-3, 2, 4); camera.add(dl); scene.add(camera);
    }
  }

  // 大気の光
  if (cfg.atmosphere) {
    const a = cfg.atmosphere;
    const mat = new THREE.ShaderMaterial({
      uniforms: { c: { value: new THREE.Color(a.color) }, p: { value: a.power }, k: { value: a.intensity } },
      vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 c; uniform float p; uniform float k; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(clamp(abs(dot(vN, vV)) / 0.52, 0.0, 1.0), p); gl_FragColor = vec4(c, f*k); }`,
      transparent: true, blending: a.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending, side: THREE.BackSide, depthWrite: false,
    });
    globeGroup.add(new THREE.Mesh(new THREE.SphereGeometry(1.16, 96, 64), mat));
  }

  // 走査光（A 案）
  let sweep;
  if (cfg.sweep) {
    sweep = new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 }, c: { value: new THREE.Color(cfg.sweep.color) }, k: { value: cfg.sweep.intensity ?? 0.5 } },
      vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform float t; uniform vec3 c; uniform float k; varying vec3 vP; void main(){ float a = atan(vP.z, -vP.x); float d = mod(t - a, 6.2831853); float trail = exp(-d*3.2); float edge = smoothstep(0.03,0.0,d); gl_FragColor = vec4(c, (trail*0.55 + edge)*k); }`,
      transparent: true, blending: cfg.sweep.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending, depthWrite: false,
    });
    globeGroup.add(new THREE.Mesh(new THREE.SphereGeometry(1.004, 96, 64), sweep));
  }

  // 出発点
  const o = ll2v(ORIGIN.lat, ORIGIN.lon, 1.002);
  const originDot = new THREE.Mesh(new THREE.CircleGeometry(0.014, 32), new THREE.MeshBasicMaterial({ color: C.origin }));
  originDot.position.copy(o); originDot.lookAt(o.clone().multiplyScalar(2)); globeGroup.add(originDot);
  const rings = [];
  for (let i = 0; i < 3; i++) {
    const r = new THREE.Mesh(new THREE.RingGeometry(0.018, 0.022, 48),
      new THREE.MeshBasicMaterial({ color: C.origin, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    r.position.copy(o); r.lookAt(o.clone().multiplyScalar(2)); r.userData.phase = i / 3; globeGroup.add(r); rings.push(r);
  }

  // 弧
  const maxRate = Math.max(...CONNS.map(c => c.down + c.up));
  const arcs = [];
  const dotTex = dotTexture();
  CONNS.forEach((c, i) => {
    const color = new THREE.Color(C.apps[c.app]);
    const rate = c.down + c.up, norm = Math.sqrt(rate / maxRate);
    const a = ll2v(ORIGIN.lat, ORIGIN.lon), b = ll2v(c.lat, c.lon);
    const ang = a.angleTo(b);
    const rec = { conn: c, i, color, norm, visible: true };
    if (ang < 0.03) {
      // 近い相手（同じ都市）は出発点まわりの光の輪で表す
      const off = ll2v(ORIGIN.lat + 0.9 * Math.sin(i * 2.4), ORIGIN.lon + 1.1 * Math.cos(i * 2.4), 1.003);
      const m = new THREE.Mesh(new THREE.RingGeometry(0.006, 0.006 + 0.01 * (0.5 + norm), 32),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
      m.position.copy(off); m.lookAt(off.clone().multiplyScalar(2)); globeGroup.add(m);
      rec.mesh = m; rec.local = true; rec.mid = off; rec.hit = m;
      arcs.push(rec); return;
    }
    const h = (cfg.arcHeight ?? 0.35) * ang;
    const pts = [];
    for (let s = 0; s <= 64; s++) {
      const t = s / 64;
      const p = new THREE.Vector3().copy(a).lerp(b, t).normalize();
      // 球面線形補間
      const sinA = Math.sin(ang);
      const q = a.clone().multiplyScalar(Math.sin((1 - t) * ang) / sinA).add(b.clone().multiplyScalar(Math.sin(t * ang) / sinA));
      pts.push(q.multiplyScalar(1 + h * Math.sin(Math.PI * t) + 0.003));
      void p;
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const [w0, w1] = cfg.arcWidth ?? [0.0025, 0.009];
    const rad = w0 + (w1 - w0) * norm;
    const core = new THREE.Mesh(new THREE.TubeGeometry(curve, 128, rad, 8),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: cfg.arcOpacity ?? 0.9, depthWrite: false }));
    const glow = new THREE.Mesh(new THREE.TubeGeometry(curve, 128, rad * (cfg.glowScale ?? 3.2), 8),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: cfg.glowOpacity ?? 0.16, blending: cfg.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending, depthWrite: false }));
    globeGroup.add(glow); globeGroup.add(core);
    rec.core = core; rec.glow = glow; rec.curve = curve; rec.mid = curve.getPoint(0.5); rec.hit = glow;
    // 流れる粒
    if (cfg.packets !== 'dash') {
      const n = Math.max(2, Math.round(2 + 10 * norm));
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
      const pm = new THREE.Points(g, new THREE.PointsMaterial({ color: cfg.packetColor ? new THREE.Color(cfg.packetColor) : color.clone().lerp(new THREE.Color('#ffffff'), 0.55), size: (cfg.packetSize ?? 0.035) * (0.7 + norm * 0.6), map: dotTex, transparent: true, blending: cfg.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending, depthWrite: false }));
      pm.userData = { n, speed: 0.12 + 0.25 * norm, offs: Array.from({ length: n }, (_, k) => k / n) };
      globeGroup.add(pm); rec.packets = pm;
    } else {
      // 破線が流れる（C 案）
      const tex = (() => { const cv = document.createElement('canvas'); cv.width = 64; cv.height = 4; const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 30, 4); const t = new THREE.CanvasTexture(cv); t.wrapS = THREE.RepeatWrapping; t.repeat.set(Math.max(4, ang * 30), 1); return t; })();
      core.material.alphaMap = tex; core.material.needsUpdate = true;
      rec.dash = tex;
      const base = new THREE.Mesh(new THREE.TubeGeometry(curve, 128, rad * 0.55, 6),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, depthWrite: false }));
      globeGroup.add(base); rec.base = base;
    }
    arcs.push(rec);
  });

  // 大きさ
  function resize() {
    const w = el.clientWidth, h = el.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    const off = (cfg.viewOffsetX ?? 0) * w;
    camera.setViewOffset(w, h, off, 0, w, h);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(el); resize();

  // 選択
  let selected = -1, filter = null;
  function applyStyle() {
    arcs.forEach(r => {
      const show = !filter || filter === r.conn.app;
      const dim = selected >= 0 && selected !== r.i;
      const op = !show ? 0 : dim ? 0.12 : 1;
      [r.core, r.glow, r.packets, r.mesh, r.base].forEach(m => {
        if (!m) return;
        m.visible = op > 0;
        m.material.userData.k = op;
      });
    });
  }
  const raycaster = new THREE.Raycaster();
  function screenOf(vec) {
    const p = vec.clone().project(camera);
    const rect = renderer.domElement.getBoundingClientRect();
    return { x: rect.left + (p.x + 1) / 2 * rect.width, y: rect.top + (1 - p.y) / 2 * rect.height };
  }
  let down = null;
  renderer.domElement.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
  renderer.domElement.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
    const rect = renderer.domElement.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2((e.clientX - rect.left) / rect.width * 2 - 1, -(e.clientY - rect.top) / rect.height * 2 + 1), camera);
    raycaster.params.Mesh = {};
    const hits = raycaster.intersectObjects(arcs.filter(r => r.hit.visible).map(r => r.hit));
    const r = hits.length ? arcs.find(a => a.hit === hits[0].object) : null;
    select(r ? r.i : -1, r ? { x: e.clientX, y: e.clientY } : null);
  });
  function select(i, at) {
    selected = i; applyStyle();
    cfg.onSelect?.(i >= 0 ? CONNS[i] : null, i, at || (i >= 0 ? screenOf(arcs[i].mid) : null));
  }
  function setFilter(app) { filter = app; if (selected >= 0 && filter && CONNS[selected].app !== filter) select(-1); applyStyle(); }

  // 毎フレーム
  const clock = new THREE.Clock();
  const tmp = new THREE.Vector3();
  function frame() {
    const t = clock.getElapsedTime();
    controls.update();
    if (sweep) sweep.uniforms.t.value = (t * (cfg.sweep.speed ?? 0.9)) % (Math.PI * 2);
    rings.forEach(r => { const k = (t * 0.5 + r.userData.phase) % 1; r.scale.setScalar(1 + k * 3.5); r.material.opacity = (1 - k) * 0.8; });
    arcs.forEach(r => {
      const k = r.core?.material.userData.k ?? r.mesh?.material.userData.k ?? 1;
      if (r.core) { r.core.material.opacity = (cfg.arcOpacity ?? 0.9) * k; r.glow.material.opacity = (cfg.glowOpacity ?? 0.16) * k; }
      if (r.base) r.base.material.opacity = 0.35 * k;
      if (r.mesh) { r.mesh.material.opacity = 0.9 * k; const s = 1 + 0.25 * Math.sin(t * 3 + r.i); r.mesh.scale.setScalar(s); }
      if (r.packets) {
        r.packets.material.opacity = k;
        const arr = r.packets.geometry.attributes.position.array, u = r.packets.userData;
        for (let j = 0; j < u.n; j++) {
          const s = (u.offs[j] + t * u.speed) % 1;
          r.curve.getPoint(s, tmp); arr[j * 3] = tmp.x; arr[j * 3 + 1] = tmp.y; arr[j * 3 + 2] = tmp.z;
        }
        r.packets.geometry.attributes.position.needsUpdate = true;
      }
      if (r.dash) r.dash.offset.x = -t * (0.4 + r.norm * 1.2);
    });
    cfg.onFrame?.(t, { screenOf, selected, arcs });
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  applyStyle(); frame();

  const api = {
    select, setFilter, screenOf: i => screenOf(arcs[i].mid), arcs, camera, controls, scene, globeGroup,
    ready: true,
  };
  window.__po = api;
  return api;
}
