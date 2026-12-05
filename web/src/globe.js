import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { feature } from 'topojson-client';
import { geoEquirectangular, geoPath, geoGraticule10 } from 'd3-geo';
import { colorFor } from './palette.js';
import { subsolar, nightShapes, isNight, CITY_LIGHTS } from './sun.js';
import { cloudAlpha } from './clouds.js';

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
    atmosphere: '#8E9BFF', atmoK: 0.75, ambient: 0.9, key: 1.6, origin: '#FFFFFF', additive: true, glow: 0.14, realAmbient: 0.05, rimK: 0.55, realAtmo: '#5E9BFF', realAtmoK: 0.5, night: ['rgba(3,2,20,.16)', 'rgba(3,2,20,.2)', 'rgba(3,2,20,.22)'], light: 'rgba(255,236,170,1)', lightMid: 'rgba(255,214,120,.45)', hiFill: 'rgba(124,140,255,.35)', hiLine: '#C9CFFF',
  },
  light: {
    sea: ['#E4E0F8', '#F4F2FD'], landGlow: 'rgba(138,124,255,.18)', land: '#CDC6EE', coast: 'rgba(110,96,220,.5)', grat: 'rgba(90,76,200,.08)',
    atmosphere: '#8A7CFF', atmoK: 0.55, ambient: 1.6, key: 1.1, origin: '#2A2370', additive: false, glow: 0.1, realAmbient: 0.1, rimK: 0.35, realAtmo: '#6E8CFF', realAtmoK: 0.45, night: ['rgba(40,30,110,.05)', 'rgba(40,30,110,.07)', 'rgba(40,30,110,.08)'], light: 'rgba(255,190,90,1)', lightMid: 'rgba(255,170,60,.4)', hiFill: 'rgba(138,124,255,.3)', hiLine: '#5B4BE0',
  },
};

const REAL_VS = 'varying vec2 vUv; varying vec3 vN; varying vec3 vP; void main(){ vUv = uv; vN = normalize(mat3(modelMatrix)*normal); vec4 w = modelMatrix*vec4(position,1.); vP = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }';
const REAL_FS = `uniform sampler2D dayMap; uniform sampler2D nightMap; uniform sampler2D maskMap; uniform sampler2D overlay; uniform vec3 lightDir; uniform vec3 atmo; uniform float ambient; uniform float rimK;
varying vec2 vUv; varying vec3 vN; varying vec3 vP;
void main(){
  vec3 n = normalize(vN); vec3 v = normalize(cameraPosition - vP); vec3 l = normalize(lightDir);
  float d = dot(n, l);
  vec3 day = texture2D(dayMap, vUv).rgb;
  vec3 night = texture2D(nightMap, vUv).rgb;
  float ocean = 1.0 - texture2D(maskMap, vUv).r;
  float lit = pow(max(d, 0.0), 0.75);
  vec3 col = day * mix(1.0, 1.9, ocean) * (ambient + 1.75 * lit) + vec3(0.012, 0.03, 0.075) * lit;
  col += pow(night, vec3(1.3)) * 1.8 * (1.0 - smoothstep(-0.15, 0.1, d));
  vec3 h = normalize(l + v);
  float nh = max(dot(n, h), 0.0);
  col += vec3(1.0, 0.95, 0.85) * ocean * smoothstep(0.0, 0.2, d) * pow(nh, 900.0) * 0.22;
  col += atmo * pow(1.0 - max(dot(n, v), 0.0), 3.0) * rimK * (0.15 + 0.85 * smoothstep(-0.2, 0.4, d));
  vec4 o = texture2D(overlay, vUv);
  col = mix(col, o.rgb, o.a);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;
const CLOUD_FS = `uniform sampler2D map; uniform vec3 lightDir; uniform float k;
varying vec2 vUv; varying vec3 vN; varying vec3 vP;
void main(){
  float a = texture2D(map, vec2(vUv.x, 1.0 - vUv.y)).r;
  float lit = smoothstep(-0.15, 0.25, dot(normalize(vN), normalize(lightDir)));
  gl_FragColor = vec4(mix(vec3(0.015, 0.015, 0.03), vec3(1.0), lit), a * k * mix(0.55, 1.0, lit));
  #include <colorspace_fragment>
}`;
const GLOW_FS = `uniform vec3 pole; uniform vec3 center; varying vec3 vP;
void main(){
  vec3 d = normalize(vP);
  float b = asin(clamp(dot(d, pole), -1.0, 1.0));
  float c = dot(normalize(d - pole * dot(d, pole)), center);
  float band = exp(-pow(b / (0.09 + 0.1 * max(c, 0.0)), 2.0)) * (0.35 + 0.65 * pow(0.5 + 0.5 * c, 2.0));
  float rift = 1.0 - 0.55 * exp(-pow(b / 0.02, 2.0)) * smoothstep(0.2, 0.9, c);
  gl_FragColor = vec4(vec3(0.62, 0.66, 0.85) * band * rift * 0.075, 1.0);
}`;
const GAL_POLE = ll2v(27.13, 192.86 - 360).normalize();
const GAL_CENTER = ll2v(-28.94, 266.4 - 360).normalize();

const NO_SUN = new THREE.Vector3(-1, 0.6, 1.6).normalize();

function loadImage(src) {
  return new Promise((ok, ng) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ng(new Error(`load ${src}`)); im.src = src; });
}

function pixels(img, w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  return g.getImageData(0, 0, w, h).data;
}

function dotTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.35, 'rgba(255,255,255,.9)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class Globe {
  constructor(container, { theme = 'dark', reducedMotion = false, landUrl = './land.json', viewOffsetX = 0.12, interactive = true, zoom = true, daylight = false, effects = false, earth = 'art', clouds = 'off', assetBase = './assets/earth/' } = {}) {
    this.daylight = daylight;
    this.earthMode = earth;
    this.cloudMode = clouds;
    this.cloudSrc = null;
    this.assetBase = assetBase;
    this.loadImage = loadImage;
    this.cloudGen = 0;
    this.lightDir = new THREE.Vector3();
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
    this.listeners = { select: [], country: [], earth: [] };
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
    this.earthReady = this.ready.then(() => this.applyEarth());
    this.cloudsReady = this.earthReady.then(() => this.applyClouds());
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
    this.cloudMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: null }, lightDir: { value: this.lightDir }, k: { value: 0.78 } },
      vertexShader: REAL_VS, fragmentShader: CLOUD_FS, transparent: true, depthWrite: false,
    });
    this.clouds = new THREE.Mesh(new THREE.SphereGeometry(1.008, 128, 96), this.cloudMat);
    this.clouds.visible = false;
    this.clouds.renderOrder = 1;
    this.group.add(this.clouds);
    this.buildSpace();
  }

  buildSpace() {
    let seed = 20250320;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
    const e2 = new THREE.Vector3().crossVectors(GAL_POLE, GAL_CENTER).normalize();
    const R = 45;
    const tint = () => { const k = rnd(); return k < 0.12 ? [1, 0.82, 0.62] : k < 0.3 ? [1, 0.94, 0.84] : k < 0.85 ? [0.96, 0.97, 1] : [0.78, 0.85, 1]; };
    const layer = (n, size, pick, bright) => {
      const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const v = pick();
        pos.set([v.x * R, v.y * R, v.z * R], i * 3);
        const k = bright(), c = tint();
        col.set([c[0] * k, c[1] * k, c[2] * k], i * 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const m = new THREE.PointsMaterial({ size: size * this.renderer.getPixelRatio(), sizeAttenuation: false, vertexColors: true, map: this.dot, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      return new THREE.Points(g, m);
    };
    const anywhere = () => new THREE.Vector3(gauss(), gauss(), gauss()).normalize();
    const milky = () => {
      for (;;) {
        const l = (rnd() * 2 - 1) * Math.PI;
        if (rnd() > 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.cos(l), 2)) continue;
        const b = gauss() * (0.05 + 0.07 * Math.max(0, Math.cos(l)));
        if (Math.abs(b) < 0.025 && Math.cos(l) > 0.3 && rnd() < 0.6) continue;
        return GAL_CENTER.clone().multiplyScalar(Math.cos(l)).addScaledVector(e2, Math.sin(l)).multiplyScalar(Math.cos(b)).addScaledVector(GAL_POLE, Math.sin(b)).normalize();
      }
    };
    this.space = new THREE.Group();
    this.space.add(new THREE.Mesh(new THREE.SphereGeometry(R + 2, 64, 32), new THREE.ShaderMaterial({
      uniforms: { pole: { value: GAL_POLE }, center: { value: GAL_CENTER } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: GLOW_FS, side: THREE.BackSide, depthWrite: false, blending: THREE.AdditiveBlending, transparent: true,
    })));
    this.space.add(layer(14000, 1.1, milky, () => 0.12 + rnd() * 0.22));
    this.space.add(layer(3200, 1.3, anywhere, () => 0.3 + Math.pow(rnd(), 3) * 0.6));
    this.space.add(layer(700, 2, anywhere, () => 0.55 + rnd() * 0.45));
    this.space.add(layer(90, 2.8, anywhere, () => 0.8 + rnd() * 0.2));
    this.space.renderOrder = -1;
    this.space.visible = false;
    this.scene.add(this.space);
  }

  applyAtmo() {
    const t = THEMES[this.theme], real = this.earthMode === 'real' && !!this.realMat;
    this.atmoMat.uniforms.c.value.set(real ? t.realAtmo : t.atmosphere);
    this.atmoMat.uniforms.k.value = this.atmoBase = real ? t.realAtmoK : t.atmoK;
  }

  updateSpace() {
    if (!this.space) return;
    this.applyAtmo();
    const on = this.earthMode === 'real' && !!this.realMat && this.theme === 'dark';
    this.space.visible = on;
    this.el.dataset.space = on && this.active !== false ? 'on' : 'off';
  }

  async loadReal() {
    if (this.realMat) return;
    this.realLoading ||= (async () => {
      const loader = new THREE.TextureLoader();
      const [day, night] = await Promise.all(['day.jpg', 'night.jpg'].map(f => loader.loadAsync(this.assetBase + f)));
      for (const t of [day, night]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.renderer.capabilities.getMaxAnisotropy(); }
      const W = 2048, H = 1024;
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
      ctx.beginPath(); geoPath(geoEquirectangular().scale(W / (2 * Math.PI)).translate([W / 2, H / 2]), ctx)(this.land);
      ctx.fillStyle = '#fff'; ctx.fill();
      const mask = new THREE.CanvasTexture(cv);
      this.dayImage = day.image;
      this.realMat = new THREE.ShaderMaterial({
        uniforms: {
          dayMap: { value: day }, nightMap: { value: night }, maskMap: { value: mask }, overlay: { value: this.paintOverlay() },
          lightDir: { value: this.lightDir }, atmo: { value: new THREE.Color() }, ambient: { value: 0.05 }, rimK: { value: 0.5 },
        },
        vertexShader: REAL_VS, fragmentShader: REAL_FS,
      });
      this.applyRealTheme();
    })().catch(e => { this.realLoading = null; throw e; });
    await this.realLoading;
  }

  applyRealTheme() {
    if (!this.realMat) return;
    const t = THEMES[this.theme];
    this.realMat.uniforms.atmo.value.set(t.atmosphere);
    this.realMat.uniforms.ambient.value = t.realAmbient;
    this.realMat.uniforms.rimK.value = t.rimK;
  }

  paintOverlay() {
    const old = this.realMat?.uniforms.overlay.value;
    const t = THEMES[this.theme];
    const W = this.highlight ? 4096 : 2, H = this.highlight ? 2048 : 1;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    if (this.highlight) {
      const ctx = cv.getContext('2d');
      const path = geoPath(geoEquirectangular().scale(W / (2 * Math.PI)).translate([W / 2, H / 2]), ctx);
      ctx.beginPath(); path(this.highlight); ctx.fillStyle = t.hiFill; ctx.fill();
      ctx.filter = 'blur(6px)'; ctx.lineWidth = 10; ctx.strokeStyle = t.hiLine; ctx.stroke();
      ctx.filter = 'none'; ctx.lineWidth = 3; ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    if (this.realMat) { this.realMat.uniforms.overlay.value = tex; old?.dispose(); }
    return tex;
  }

  setEarth(mode) {
    if (mode !== 'real' && mode !== 'art') return;
    this.earthMode = mode;
    this.earthReady = this.ready.then(() => this.applyEarth());
    this.cloudsReady = this.earthReady.then(() => this.applyClouds());
  }

  async applyEarth() {
    const mode = this.earthMode;
    if (mode === 'real') {
      try { await this.loadReal(); } catch (e) {
        console.warn(e);
        if (this.earthMode !== mode) return;
        this.earthMode = 'art';
        for (const fn of this.listeners.earth) fn('art');
        return this.applyEarth();
      }
      if (this.earthMode !== mode) return;
      this.paintOverlay();
      this.applyRealTheme();
      this.earth.material = this.realMat;
      this.earthMat.map?.dispose(); this.earthMat.map = null;
      this.updateSpace();
    } else {
      this.repaint();
      this.earth.material = this.earthMat;
      this.updateSpace();
    }
  }

  setClouds(mode, src = null) {
    if (!['bundled', 'live', 'off'].includes(mode)) return;
    this.cloudMode = mode;
    if (src !== undefined) this.cloudSrc = mode === 'live' ? src : null;
    this.cloudsReady = this.earthReady.then(() => this.applyClouds());
  }

  async applyClouds() {
    const gen = ++this.cloudGen;
    const bundled = this.assetBase + 'clouds.jpg';
    const real = this.earthMode === 'real' && this.realMat;
    const src = this.cloudMode === 'live' && this.cloudSrc ? this.cloudSrc : bundled;
    if (!real || this.cloudMode === 'off') { this.clouds.visible = false; return; }
    if (this.cloudLoaded !== src) {
      try {
        const img = await this.loadImage(src);
        if (gen !== this.cloudGen) return;
        const W = 2048, H = 1024;
        this.dayPixels ||= pixels(this.dayImage, W, H);
        const a = cloudAlpha(pixels(img, W, H), this.dayPixels);
        const tex = new THREE.DataTexture(a, W, H, THREE.RedFormat, THREE.UnsignedByteType);
        Object.assign(tex, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, wrapS: THREE.RepeatWrapping, needsUpdate: true });
        this.cloudMat.uniforms.map.value?.dispose();
        this.cloudMat.uniforms.map.value = tex;
        this.cloudLoaded = src;
      } catch (e) {
        console.warn(e);
        if (gen !== this.cloudGen) return;
        if (src !== bundled) { if (this.cloudSrc === src) this.cloudSrc = null; return this.applyClouds(); }
        this.clouds.visible = false;
        return;
      }
    }
    this.cloudDrift = src === bundled;
    if (!this.cloudDrift) this.clouds.rotation.y = 0;
    this.clouds.visible = this.earthMode === 'real' && this.cloudMode !== 'off';
  }

  repaint() {
    if (this.earthMode === 'real' && this.realMat) { this.paintOverlay(); return; }
    this.earthMat.map?.dispose();
    this.earthMat.map = this.paintTexture(THEMES[this.theme]);
    this.earthMat.needsUpdate = true;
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
    if (this.earthMode !== 'real' || !this.realMat) this.repaint(); else { this.paintOverlay(); this.applyRealTheme(); }
    this.updateSpace();
    this.ambient.intensity = t.ambient;
    this.keyLight.intensity = t.key;
    this.applyAtmo();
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
    if (this.earthMode === 'real') return;
    this.ready.then(() => this.repaint());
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
    this.ready.then(() => this.repaint());
  }

  select(id, { silent = false } = {}) {
    const next = id && this.arcs.has(id) ? id : null;
    if (silent) { this.selected = next; return; }
    this.emitSelect(next);
  }

  setActive(v) { this.active = v; if (v) this.resize(); this.updateSpace(); }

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
    if (this.sun) this.lightDir.copy(ll2v(this.sun.lat, this.sun.lon)).normalize();
    else this.lightDir.copy(NO_SUN).applyQuaternion(this.camera.quaternion);
    if (this.clouds?.visible && this.cloudDrift && !this.reducedMotion) this.clouds.rotation.y += dt * 0.003;
    for (const fn of this.frameHooks || []) fn();
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame(this.loop);
  }

  onFrame(fn) { (this.frameHooks ||= []).push(fn); }
}
