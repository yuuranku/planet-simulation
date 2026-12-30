/* 球体页入口：沿用用户生成器 dev164 的球面与天体显示（globe-celestial / 环境 / 云层 / 星环 / 恒星 / 地形法线），
 * 数据改由主页面通过 postMessage 传入本次推演的自然地表、地形法线与专题纹理。 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createCelestial } from './globe-celestial.js';
import { createNaturalSurface } from './globe-surface.js';
import { sha256Bytes } from './sha256.js';

const SYLLABLES = ['艾', '弥', '洛', '瑟', '诺', '塔', '维', '兰', '伊', '索', '纳', '雅', '卢', '希', '尔', '珀'];
const TEXTURES = ['rock-1', 'rock-2', 'rock-3', 'ice-1', 'ice-2', 'barren-1', 'barren-2', 'gas-1', 'gas-2'];
const SATELLITE_TEXTURES = ['rock-1', 'ice-1', 'barren-1', 'barren-2', 'io', 'europa', 'ganymede', 'callisto'];
const G = 6.67430e-11, SOLAR_GM = 1.3271244e20, SOLAR_RADIUS_KM = 695700, TAU = Math.PI * 2;
async function sha(text) { return sha256Bytes(text); }
const hex = b => [...b].map(v => v.toString(16).padStart(2, '0')).join('');
async function fraction(seed, id, purpose) { const d = await sha(`${seed}:${id}:${purpose}`); let v = 0; for (let k = 0; k < 8; k++) v = v * 256 + d[k]; return v / 2 ** 64; }
async function names(seed) {
  const out = {}, used = new Set();
  for (const id of ['star-1', ...Array.from({ length: 8 }, (_, i) => `moon-${i + 1}`), ...Array.from({ length: 8 }, (_, i) => `planet-${i + 1}`)]) {
    const d = await sha(`${seed}:${id}:name`); let n = 0; for (let i = 0; i < 3; i++) n += (d[i] % 16) * 16 ** (2 - i);
    for (;;) { const label = [2, 1, 0].map(i => SYLLABLES[Math.floor(n / 16 ** i) % 16]).join(''); if (!used.has(label)) { out[id] = label; used.add(label); break; } n = (n + 1) % 4096; }
  }
  return out;
}
async function sortBy(seed, list, key) { const h = await Promise.all(list.map(async t => [hex(await sha(`${seed}:system:${key}:${t}`)), t])); h.sort((a, b) => a[0] < b[0] ? -1 : 1); return h.map(x => x[1]); }
// 原版 astronomy.astronomy_config 的移植
async function astronomyConfig(c) {
  const seed = c.seed >>> 0, choice = { one: 'A', many: 'B', none: 'C', ring: 'D' }[c.moons] || 'A';
  const mainRing = choice === 'D', count = c.moonCount ?? { A: 1, B: 3, C: 0, D: 0 }[choice];
  const radius = c.radius, day = c.day, gravity = c.gravity || 9.81 * radius / 6371, mass = gravity * (radius * 1000) ** 2 / G;
  const nm = await names(seed), satTex = await sortBy(seed, SATELLITE_TEXTURES, 'satellite-textures'), satellites = [];
  for (let i = 0; i < (mainRing ? 0 : count); i++) {
    const id = `moon-${i + 1}`, v = await fraction(seed, id, 'orbit');
    const rk = radius * (count === 1 ? 0.2727 : 0.045 + 0.025 * v), period = count === 1 ? 27.3 : 5.3 + i * 6.1 + v * 2;
    const mm = 4 * Math.PI / 3 * (rk * 1000) ** 3 * 3344;
    const orbit = (G * (mass + mm) * (period * day * 3600 / TAU) ** 2) ** (1 / 3) / 1000;
    satellites.push({ id, name: nm[id], textureId: satTex[i], physicalRadiusKm: rk, physicalOrbitKm: orbit, radiusRatio: count === 1 ? 0.18 : 0.045 + 0.025 * v, orbitRadius: count === 1 ? 2.4 : 1.8 + i * 0.65, periodDays: period, inclinationDeg: count === 1 ? 5.1 : (v - 0.5) * 24, phaseRad: v * TAU });
  }
  const year = c.yearDays, mainOrbit = (SOLAR_GM * (year * day * 3600 / TAU) ** 2) ** (1 / 3) / 1000;
  const planets = [], pc = 5 + Math.floor(await fraction(seed, 'system', 'count') * 4), ptex = await sortBy(seed, TEXTURES, 'planet-textures');
  for (let i = 0; i < pc; i++) {
    const id = `planet-${i + 1}`, v = await fraction(seed, id, 'orbit'), ratioO = [0.4, 0.68, 1.5, 2.3, 3.4, 4.7, 6.1, 7.9][i], tex = ptex[i];
    const ratio = !tex.startsWith('gas') ? 0.3 + v * 0.45 : 2.5 + v * 3, sp = await fraction(seed, id, 'rotation-period');
    planets.push({ id, name: nm[id], textureId: tex, physicalRadiusKm: radius * ratio, physicalOrbitKm: mainOrbit * ratioO, radiusRatio: Math.min(0.65, 0.18 + ratio * 0.08), orbitRadius: 12 * ratioO, periodDays: year * ratioO ** 1.5, inclinationDeg: (v - 0.5) * 8, phaseRad: await fraction(seed, id, 'phase') * TAU, rotationPeriodHours: tex.startsWith('gas') ? 8 + 12 * sp : 10 * 60 ** sp, rotationDirection: await fraction(seed, id, 'rotation-direction') < 0.18 ? 'retrograde' : 'prograde', axialTiltDegrees: 85 * (await fraction(seed, id, 'axial-tilt')) ** 2, spinPhaseRad: await fraction(seed, id, 'spin-phase') * TAU, ring: tex.startsWith('gas') && await fraction(seed, id, 'ring') > 0.45 });
  }
  return { schema: 'world-atlas-astronomy-v1', seed, radiusKm: radius, rotationPeriodHours: day, rotationDirection: c.retro ? 'retrograde' : 'prograde', orbitalPeriodDays: year, axialTiltDegrees: c.tilt,
    star: { id: 'star-1', name: nm['star-1'], physicalRadiusKm: SOLAR_RADIUS_KM, massParameterM3S2: SOLAR_GM, temperatureK: 5772, physicalMainOrbitKm: mainOrbit, radiusRatio: 1.3, orbitRadius: 12 },
    satellites, extraPlanetsEnabled: true, planets, mainRing: { enabled: mainRing, innerRadiusRatio: 1.25, outerRadiusRatio: 1.9 },
    model: { orbits: 'analytic-circular-two-body', displayScale: 'independently-compressed', nominalSolarStar: true, satelliteDensityKgM3: 3344, nBodySimulated: false, coastalTidesSimulated: false, ringImpactsSimulated: false } };
}

const status = document.getElementById('globe-status');
const TARGET_ORIGIN = location.origin === 'null' ? '*' : location.origin;
const isTrustedParent = e => e.source === parent && (TARGET_ORIGIN === '*' || e.origin === location.origin);
// 初始化或 WebGL 恢复期间只保留最后一次主图选择。
let hostVisible = true, pendingView = null, syncHost = null;
window.addEventListener('message', e => {
  if (!isTrustedParent(e) || e.data?.type !== 'globe-visibility') return;
  hostVisible = Boolean(e.data.visible);
  if (e.data.views || e.data.active) pendingView = e.data;
  syncHost?.();
});
async function start(data) {
  hostVisible = data.visible !== false;
  pendingView = { active: data.initialTheme };
  let disposed = false, naturalSurface = null, celestial = null;
  let renderer = null, controls = null, planet = null, material = null, graticule = null;
  let labelLayer = null, themeParams = null, globeMagic = null, resizeObserver = null;
  let queued = false, contextLost = false, rafId = 0;
  let themeTexturesRef = null;
  let cancelThemeRef = () => {};
  const uiAbort = new AbortController();
  let onContextLostRef = null, onContextRestoredRef = null;
  const handleContextLost = e => {
    if (onContextLostRef) { onContextLostRef(e); return; }
    e.preventDefault();
    contextLost = true;
  };
  const handleContextRestored = () => {
    if (onContextRestoredRef) { onContextRestoredRef(); return; }
    contextLost = false;
  };
  const closeIncomingBitmaps = () => {
    for (const k of ['albedo', 'water', 'relief']) {
      if (data[k] && typeof data[k].close === 'function') { try { data[k].close(); } catch (_e) {} }
    }
    if (data.themes) {
      for (const entry of Object.values(data.themes)) {
        if (entry?.bitmap && typeof entry.bitmap.close === 'function') {
          try { entry.bitmap.close(); } catch (_e) {}
          entry.bitmap = null;
        }
      }
    }
  };
  const disposeGlobe = () => {
    if (disposed) return;
    disposed = true;
    globeMagic?.dispose?.();
    globeMagic = null;
    cancelThemeRef();
    uiAbort.abort();
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; queued = false; }
    resizeObserver?.disconnect();
    resizeObserver = null;
    syncHost = pendingView = null;
    if (renderer?.domElement) {
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost, false);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored, false);
    }
    celestial?.dispose?.();
    naturalSurface?.dispose?.();
    if (themeTexturesRef) {
      for (const tex of themeTexturesRef.values()) {
        if (tex.image && typeof tex.image.close === 'function') { try { tex.image.close(); } catch (_e) {} }
        tex.dispose();
      }
      themeTexturesRef.clear();
    }
    closeIncomingBitmaps();
    planet?.geometry.dispose();
    material?.dispose();
    graticule?.geometry.dispose();
    graticule?.material.dispose();
    controls?.dispose();
    labelLayer?.remove();
    themeParams?.remove();
    if (renderer) {
      renderer.dispose();
      renderer.forceContextLoss?.();
      renderer.domElement.remove();
    }
  };
  // 进入往返缓存时文档会被冻结；恢复后继续使用原场景和相机。
  window.addEventListener('pagehide', e => { if (!e.persisted) disposeGlobe(); }, { signal: uiAbort.signal });
  window.addEventListener('pageshow', e => { if (e.persisted) syncHost?.(); }, { signal: uiAbort.signal });
  try {
  const astronomy = await astronomyConfig(data.cfg);
  if (disposed) return;
  const gridDigest = 'world-' + data.cfg.seed;
  const payload = { gridDigest, astronomy,
    naturalSurface: { inMemory: true, schema: 'world-atlas-natural-surface-v1', gridDigest, latitudeOrder: 'north-to-south', width: data.albedo.width, height: data.albedo.height,
      albedo: { bitmap: data.albedo, width: data.albedo.width, height: data.albedo.height }, water: { bitmap: data.water, width: data.water.width, height: data.water.height } },
    relief: data.relief ? { bitmap: data.relief, width: data.relief.width, height: data.relief.height } : null };

  // 侧栏：世界名称、天体清单
  document.getElementById('globe-world-name').textContent = data.name;
  document.title = data.name + ' · 球体';
  const ring = astronomy.mainRing.enabled, moons = astronomy.satellites.length;
  document.querySelector('#celestial-settings .inventory').textContent = ring ? '主世界星环 · 无卫星' : moons ? `${moons} 颗卫星` : '无卫星';
  document.getElementById('globe-moons-note').textContent = moons ? '查看全部卫星及其轨道。' : ring ? '本世界选择主星环，没有卫星。' : '本世界没有卫星。';
  document.getElementById('globe-show-moons').disabled = !moons;
  if (!moons) document.querySelector('#globe-focus [value="moons"]').disabled = true;
  if (ring && !document.getElementById('globe-ring')) document.getElementById('globe-orbits').insertAdjacentHTML('afterend', '<label class="switch-row" for="globe-ring"><span>主世界星环</span><input id="globe-ring" type="checkbox" checked></label>');
  const themeSelect = document.getElementById('globe-theme');
  themeSelect.replaceChildren(new Option('自然地表', 'terrain'), ...Object.entries(data.themes).map(([k, t]) => new Option(t.label, k)));

  const mount = document.getElementById('globe');
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);
  renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored, false);
  mount.appendChild(renderer.domElement);

  const scene = new THREE.Scene(), b0 = mount.getBoundingClientRect();
  const initAspect = b0.width > 0 && b0.height > 0 ? b0.width / b0.height : 16 / 9;
  const camera = new THREE.PerspectiveCamera(38, initAspect, 0.01, 100); camera.position.set(0, 0.25, 3.4);
  controls = new OrbitControls(camera, renderer.domElement); controls.enablePan = false; controls.minDistance = 1.08; controls.maxDistance = 5.5; controls.minPolarAngle = 0.02; controls.maxPolarAngle = Math.PI - 0.02; controls.enableDamping = false;
  material = new THREE.MeshBasicMaterial();
  planet = new THREE.Mesh(new THREE.SphereGeometry(1, 256, 128), material); scene.add(planet);
  naturalSurface = createNaturalSurface({ payload, draw, maxTextureSize: renderer.capabilities.maxTextureSize });
  const globePoint = (lon, lat) => { const a = lat * Math.PI / 180, o = lon * Math.PI / 180; return new THREE.Vector3(Math.cos(a) * Math.cos(o), Math.sin(a), -Math.cos(a) * Math.sin(o)); };
  const gp = []; for (let la = -60; la <= 60; la += 30) for (let lo = -180; lo < 180; lo += 2) gp.push(globePoint(lo, la).multiplyScalar(1.001), globePoint(lo + 2, la).multiplyScalar(1.001));
  for (let lo = -180; lo < 180; lo += 30) for (let la = -90; la < 90; la += 2) gp.push(globePoint(lo, la).multiplyScalar(1.001), globePoint(lo, la + 2).multiplyScalar(1.001));
  graticule = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(gp), new THREE.LineBasicMaterial({ color: 0x34495a, transparent: true, opacity: 0.3 })); graticule.visible = false; scene.add(graticule);
  // 地名（首都与国家），只显示面向镜头的一侧
  labelLayer = document.createElement('div'); labelLayer.id = 'globe-place-labels'; mount.appendChild(labelLayer);
  const places = (data.places || []).map(p => { const el = document.createElement('span'); el.className = 'place ' + p.kind; el.textContent = p.name; labelLayer.appendChild(el); return { ...p, el, v: globePoint(p.lon, p.lat), shown: true, lastTransform: '', lastOpacity: '' }; });
  const tmp = new THREE.Vector3(), camDir = new THREE.Vector3();
  let mountW = b0.width || mount.clientWidth, mountH = b0.height || mount.clientHeight;
  function updatePlaces() {
    if (mount.classList.contains('globe-labels-hidden')) { if (!labelLayer.hidden) labelLayer.hidden = true; return; }
    if (labelLayer.hidden) labelLayer.hidden = false;
    planet.updateWorldMatrix(true, false); const w = mountW || mount.clientWidth, h = mountH || mount.clientHeight, dist = camera.position.length();
    const boxes = [];
    for (const p of places) {
      tmp.copy(p.v).applyMatrix4(planet.matrixWorld); camDir.copy(camera.position).sub(tmp);
      const facing = tmp.dot(camDir.normalize());
      const show = facing > 0.25 && (p.kind === 'state' || dist < 2.6 || p.major) && (!globeMagic || globeMagic.visible(p, dist));
      if (!show) { if (p.shown) { p.el.style.display = 'none'; p.shown = false; } continue; }
      tmp.project(camera); const x = (tmp.x + 1) / 2 * w, y = (1 - tmp.y) / 2 * h + (p.kind === 'wind' ? 17 : p.kind === 'realm' ? 27 : 0);
      const bw = p.name.length * (p.kind === 'state' ? 14 : 12) + 12, bh = 18;
      if (boxes.some(b => x - bw / 2 < b[2] && x + bw / 2 > b[0] && y - bh / 2 < b[3] && y + bh / 2 > b[1])) { if (p.shown) { p.el.style.display = 'none'; p.shown = false; } continue; }
      boxes.push([x - bw / 2, y - bh / 2, x + bw / 2, y + bh / 2]);
      if (!p.shown) { p.el.style.display = ''; p.shown = true; }
      const nextTransform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
      if (p.lastTransform !== nextTransform) { p.el.style.transform = nextTransform; p.lastTransform = nextTransform; }
      const nextOpacity = Math.min(1, (facing - 0.25) * 4).toFixed(2);
      if (p.lastOpacity !== nextOpacity) { p.el.style.opacity = nextOpacity; p.lastOpacity = nextOpacity; }
    }
  }
  function draw() {
    if (queued || !hostVisible || document.hidden || contextLost || disposed) return;
    queued = true;
    rafId = requestAnimationFrame(() => {
      queued = false;
      rafId = 0;
      if (!hostVisible || document.hidden || contextLost || disposed) return;
      celestial?.prepareFrame();
      renderer.render(scene, camera);
      celestial?.updateLabels();
      updatePlaces();
    });
  }
  const mobileGlobe = Boolean(
    typeof window !== 'undefined' && (
      window.AtlasViewport?.mobile ||
      /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(navigator.userAgent || '') ||
      (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1)
    )
  );
  let mountDpr = 0;
  function resize() {
    const { width, height } = mount.getBoundingClientRect();
    if (width <= 0 || height <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, mobileGlobe ? 1.5 : 2);
    if (width === mountW && height === mountH && dpr === mountDpr) return;
    mountW = width; mountH = height; mountDpr = dpr;
    const prev = camera.aspect;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    celestial?.viewportChanged(prev);
    renderer.setDrawingBufferSize(width, height, dpr);
    draw();
  }
  const namesStub = { get: () => undefined, applyLabels() {}, attachEditor() {}, destroy() {} };
  celestial = createCelestial({ scene, planet, camera, controls, mount, payload, names: namesStub, draw, surfaceUniforms: naturalSurface.uniforms, anisotropy: renderer.capabilities.getMaxAnisotropy(), maxTextureSize: renderer.capabilities.maxTextureSize });
  if (celestial) {
    celestial.spin.add(graticule);
    if (!hostVisible) celestial.setHostVisible?.(false);
  }
  const themeTextures = new Map();
  if (typeof themeTexturesRef !== 'undefined') themeTexturesRef = themeTextures;
  let loadEpoch = 0, pendingTheme = null;
  function cancelTheme() {
    ++loadEpoch;
    pendingTheme?.abort();
    pendingTheme = null;
  }
  if (typeof cancelThemeRef !== 'undefined') cancelThemeRef = cancelTheme;
  themeParams = document.createElement('div');
  themeSelect.parentElement.after(themeParams);
  function updateParams(key) {
    const item = data.themes[key];
    themeParams.replaceChildren();
    themeParams.hidden = !item?.fields?.length;
    for (const field of item?.fields || []) {
      const row = document.createElement('label'), select = document.createElement('select');
      row.className = 'field';
      row.append(field.label, select);
      for (const [code, label] of field.choices) select.add(new Option(label, code));
      select.value = String(item.view[field.key]);
      select.addEventListener('change', () => {
        const view = { ...data.themes[key].view, [field.key]: field.key === 'season' ? Number(select.value) : select.value };
        // 改动只作用于球体，主图的视角与筛选保持原值。
        data.themes[key] = { ...item, view, bitmap: null, viewKey: JSON.stringify([key, data.worldGen, data.geoRev, view]) };
        selectTheme(key).catch(err => { status.textContent = '纹理加载失败：' + err.message; });
      }, typeof uiAbort !== 'undefined' ? { signal: uiAbort.signal } : undefined);
      themeParams.append(row);
    }
  }
  async function selectTheme(key) {
    cancelTheme();
    const epoch = loadEpoch;
    if (typeof disposed !== 'undefined' && disposed) return;
    if (key !== 'terrain' && !data.themes[key]) return;
    const cached = key !== 'terrain' ? themeTextures.get(data.themes[key]?.viewKey || key) : null;
    if (cached) data.themes[key].bitmap = cached.image;
    // 取消 Worker 分条任务，保留代数校验，拦下已提交给浏览器而无法中断的 createImageBitmap 回执。
    if (key !== 'terrain' && !data.themes[key].bitmap) {
      pendingTheme = new AbortController();
      data.themeSignal = pendingTheme.signal;
      status.textContent = '正在生成' + data.themes[key].label + '…';
      try { await window.loadAtlasTheme(data, key); }
      catch (err) { if (epoch === loadEpoch) status.textContent = '专题载入失败，请切换后重试'; return; }
      finally { if (epoch === loadEpoch) pendingTheme = null; }
      if (epoch !== loadEpoch) return;
    }
    if (key === 'terrain') { const t = await naturalSurface.load(); if (epoch !== loadEpoch) return; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); material.map = t; naturalSurface.setTheme(key); celestial?.setTheme(key); }
    else {
      const item = data.themes[key];
      if (!item || !item.bitmap) return;
      const cacheKey = item.viewKey || key;
      let t = themeTextures.get(cacheKey);
      if (!t || t.image !== item.bitmap) {
        if (t) { t.image.close(); t.dispose(); }
        t = new THREE.Texture(item.bitmap);
        t.colorSpace = THREE.SRGBColorSpace;
        t.flipY = false;
        t.wrapS = THREE.RepeatWrapping;
        t.anisotropy = renderer.capabilities.getMaxAnisotropy();
        t.needsUpdate = true;
      }
      themeTextures.delete(cacheKey);
      themeTextures.set(cacheKey, t);
      material.map = t;
      naturalSurface.setTheme(key);
      celestial?.setTheme(key);
      // 限制专题占用。只保留最近四张，魔法图层由其自身的更新消息管理。
      for (const [id, old] of themeTextures) {
        if (themeTextures.size <= 4) break;
        if (id === 'magic') continue;
        for (const entry of Object.values(data.themes)) if (entry.bitmap === old.image) entry.bitmap = null;
        old.image.close();
        old.dispose();
        themeTextures.delete(id);
      }
    }
    material.needsUpdate = true; status.textContent = ''; draw();
  }
  controls.addEventListener('change', draw);
  resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(mount);
  document.addEventListener('visibilitychange', draw, { signal: uiAbort.signal });
  const applyHostView = () => {
    celestial?.setHostVisible?.(hostVisible && !contextLost);
    if (!hostVisible) {
      cancelTheme();
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; queued = false; }
    } else if (!contextLost) {
      const previous = data.themes[themeSelect.value];
      for (const [key, next] of Object.entries(pendingView?.views || {})) {
        const old = data.themes[key];
        if (old && old.viewKey !== next.viewKey) data.themes[key] = { ...old, ...next, bitmap: null };
      }
      if (pendingView?.active && data.themes[pendingView.active]) themeSelect.value = pendingView.active;
      pendingView = null;
      // 同一专题切换季节也会换掉请求对象。中止旧请求并同步下拉框，重复可见性消息则复用在途任务。
      const current = data.themes[themeSelect.value];
      if (current && (current !== previous || (!current.bitmap && !pendingTheme))) themeSelect.dispatchEvent(new Event('change'));
      resize();
      draw();
    }
  };
  const onContextLost = e => {
    e.preventDefault();
    contextLost = true;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; queued = false; }
    celestial?.setHostVisible?.(false);
    status.textContent = 'WebGL 图形上下文已断开，正在尝试恢复（如仍黑屏请关闭重开球体）…';
  };
  const onContextRestored = () => {
    contextLost = false;
    mountDpr = 0;
    status.textContent = '';
    for (const tex of themeTextures.values()) tex.needsUpdate = true;
    naturalSurface?.restoreTextures?.();
    celestial?.restoreTextures?.();
    if (material) material.needsUpdate = true;
    syncHost?.();
  };
  onContextLostRef = onContextLost;
  onContextRestoredRef = onContextRestored;
  themeSelect.addEventListener('change', e => {
    updateParams(e.target.value);
    selectTheme(e.target.value).catch(err => status.textContent = '纹理加载失败：' + err.message);
  }, { signal: uiAbort.signal });
  document.getElementById('globe-graticule').addEventListener('change', e => { graticule.visible = e.target.checked; draw(); }, { signal: uiAbort.signal });
  const cloudControl = document.getElementById('globe-clouds');
  cloudControl.addEventListener('change', () => { celestial?.setTheme(themeSelect.value); draw(); }, { signal: uiAbort.signal });
  themeSelect.addEventListener('change', () => { cloudControl.parentElement.hidden = themeSelect.value !== 'terrain'; }, { signal: uiAbort.signal });
  const lt = document.getElementById('globe-labels-toggle');
  lt.addEventListener('click', () => { const hidden = mount.classList.toggle('globe-labels-hidden'); lt.setAttribute('aria-pressed', String(!hidden)); lt.textContent = hidden ? '显示标签' : '隐藏标签'; draw(); }, { signal: uiAbort.signal });
  const coords = document.getElementById('globe-coordinates'), ray = new THREE.Raycaster();
  const activePointers = new Set();
  let ps = null;
  renderer.domElement.addEventListener('pointerdown', e => {
    activePointers.add(e.pointerId);
    if (activePointers.size === 1) ps = { id: e.pointerId, x: e.clientX, y: e.clientY };
    else ps = null;
  }, { signal: uiAbort.signal });
  const clearPointer = e => {
    activePointers.delete(e.pointerId);
    ps = null;
  };
  renderer.domElement.addEventListener('pointercancel', clearPointer, { signal: uiAbort.signal });
  renderer.domElement.addEventListener('lostpointercapture', clearPointer, { signal: uiAbort.signal });
  renderer.domElement.addEventListener('pointerup', e => {
    activePointers.delete(e.pointerId);
    const startPt = ps;
    ps = null;
    if (!startPt || startPt.id !== e.pointerId || activePointers.size > 0 || Math.hypot(e.clientX - startPt.x, e.clientY - startPt.y) > 5) return;
    const b = renderer.domElement.getBoundingClientRect();
    if (!(b.width > 0 && b.height > 0)) return;
    ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), camera);
    const hit = ray.intersectObject(planet)[0]; if (hit) { const la = hit.uv.y * 180 - 90, lo = hit.uv.x * 360 - 180; globeMagic?.pick(lo, la); coords.textContent = `${Math.abs(la).toFixed(2)}° ${la >= 0 ? 'N' : 'S'} · ${Math.abs(lo).toFixed(2)}° ${lo >= 0 ? 'E' : 'W'}`; }
  }, { signal: uiAbort.signal });
  document.getElementById('globe-reset').addEventListener('click', () => { if (celestial) celestial.resetCamera(); }, { signal: uiAbort.signal });
  resize();
  await selectTheme('terrain');
  if (disposed) return;
  if (data.magic) globeMagic = window.mountGlobeMagic({ world: data, places, planet, camera, controls, sky: celestial, draw, textures: themeTextures });
  syncHost = applyHostView;
  syncHost();
  window.WorldAtlasMapLoading?.ready();
  parent.postMessage({ type: 'globe-ready' }, TARGET_ORIGIN);
  } catch (err) {
    disposeGlobe();
    throw err;
  }
}
let globeStarted = false;
document.getElementById('atlas-link').addEventListener('click', e => { e.preventDefault(); parent.postMessage({ type: 'globe-close' }, TARGET_ORIGIN); });
window.addEventListener('message', e => {
  if (!isTrustedParent(e) || !e.data || e.data.type !== 'globe-world' || globeStarted) return;
  globeStarted = true;
  start(e.data).catch(err => {
    globeStarted = false;
    status.textContent = '此设备无法启用 WebGL 球体：' + (err?.message || String(err));
    if (typeof window.WorldAtlasMapLoading?.fail === 'function')
      window.WorldAtlasMapLoading.fail(status.textContent);
    parent.postMessage({ type: 'globe-error', message: err?.message || String(err) }, TARGET_ORIGIN);
    console.error(err);
  });
});
parent.postMessage({ type: 'globe-loaded' }, TARGET_ORIGIN);
