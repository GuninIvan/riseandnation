// Стратег Гейм · gfx.js — Графика: рендерер, сцена, камера, небо, солнце и тени, фактуры, постобработка, качество (Авто/быстрая/красивая), материалы.
import './mapgen.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { clamp, HALF } from './data.js';
import { S } from './mapgen.js';
import { CTX_TEX, shadowsDirty, world, V } from './gfx-world.js';

// ======================= ГРАФИКА =======================
const stage = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
const MOBILE = matchMedia('(max-width:760px),(pointer:coarse) and (max-width:1100px)').matches;
renderer.setPixelRatio(Math.min(devicePixelRatio, MOBILE ? 1.5 : 2)); renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.68;
stage.appendChild(renderer.domElement);
const scene = new THREE.Scene(), fx = new THREE.Scene(); scene.fog = new THREE.FogExp2(0xc4d0d8, 0.0026); fx.fog = scene.fog;
const camera = new THREE.PerspectiveCamera(34, innerWidth / innerHeight, 0.5, 400);
const CAM_OFF = new THREE.Vector3(0, 52, 44);
camera.position.copy(CAM_OFF).multiplyScalar(1.9);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableRotate = false; controls.screenSpacePanning = false; controls.enableDamping = true; controls.minDistance = 16; controls.maxDistance = 170;
controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x5a5236, 0.55));
const sun = new THREE.DirectionalLight(0xfff0d8, 3.2); sun.castShadow = true;
sun.shadow.mapSize.set(MOBILE ? 1792 : 4096, MOBILE ? 1792 : 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
// небо с солнцем и отражения от него
const SUN_DIR = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 42), THREE.MathUtils.degToRad(312));
// Солнце стоит на месте, а карта теней накрывает всю доску: её не нужно перерисовывать, когда двигается камера.
sun.position.copy(SUN_DIR).multiplyScalar(160); sun.target.position.set(0, 0, 0); sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
{ const c = sun.shadow.camera, o = new THREE.OrthographicCamera(); o.position.copy(sun.position); o.lookAt(0, 0, 0); o.updateMatrixWorld(); const inv = o.matrixWorld.clone().invert(), v = new THREE.Vector3(); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const x of [-HALF - 1, HALF + 1]) for (const y of [-4, 17]) for (const z of [-HALF - 1, HALF + 1]) { v.set(x, y, z).applyMatrix4(inv); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
  Object.assign(c, { left: x0, right: x1, bottom: y0, top: y1, near: 1, far: 300 }); c.updateProjectionMatrix(); }
const sky = new Sky(); sky.scale.setScalar(4000); { const u = sky.material.uniforms; u.turbidity.value = 6; u.rayleigh.value = 1.6; u.mieCoefficient.value = 0.006; u.mieDirectionalG.value = 0.82; u.sunPosition.value.copy(SUN_DIR); } scene.add(sky);
function makeEnv() { const pm = new THREE.PMREMGenerator(renderer), sc = new THREE.Scene(), s2 = new Sky(); s2.scale.setScalar(4000); for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG', 'sunPosition']) s2.material.uniforms[k].value = sky.material.uniforms[k].value; sc.add(s2); const old = scene.environment; scene.environment = pm.fromScene(sc).texture; pm.dispose(); if (old) old.dispose(); }
makeEnv();
// телефон может сбросить видеокарту (свернули Телеграм) — после возврата всё пересоздаём
renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); }, false);
renderer.domElement.addEventListener('webglcontextrestored', () => { makeEnv(); for (const t of Object.values(texCache)) t.needsUpdate = true; for (const t of CTX_TEX) t.needsUpdate = true; if (V && V.mask) { V.mask.needsUpdate = true; V.over.needsUpdate = true; } if (V && V.wdep) V.wdep.needsUpdate = true; shadowsDirty(true); }, false);
// фотофактуры
const texCache = {};
// картинки фактур (файлы tex-*.webp) грузит index.html параллельно с кодом; здесь ждём, пока они раскодируются
const TEXIMG = await (window.TEXLOAD || Promise.resolve({}));
function tex(name, srgb = true) { const k = name + srgb; if (texCache[k]) return texCache[k]; let t;
  if (TEXIMG[name]) { t = new THREE.Texture(TEXIMG[name]); t.needsUpdate = true; } else { t = new THREE.DataTexture(new Uint8Array(name.endsWith('_n') ? [128, 128, 255, 255] : [150, 140, 120, 255]), 1, 1); t.needsUpdate = true; } t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = MOBILE ? 2 : 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return (texCache[k] = t); }
function TM(name, o = {}) { return new THREE.MeshStandardMaterial(Object.assign({ map: tex(name), normalMap: tex(name + '_n', false), roughness: 0.92, metalness: 0 }, o)); }
// постобработка: мягкие тени в углах только на компьютере
let composer = null;
const QQ = new URLSearchParams(location.search).get('q'), HIGHQ = QQ ? QQ === 'high' : !MOBILE;
let gtao = null;
// дым и значки рисуются сразу после сцены (с её глубиной — не просвечивают сквозь дома), потом мягкие тени в углах
// Код постобработки качается только на компьютере (HIGHQ), на телефоне его нет вовсе. Пока он грузится, кадр рисуется без неё.
// Сглаживание краёв: при постобработке встроенное сглаживание холста не работает, поэтому промежуточная картинка — с MSAA (на чёткости < 1,5).
async function setupPost() { if (!HIGHQ) return;
  const [{ EffectComposer }, { RenderPass }, { GTAOPass }, { OutputPass }] = await Promise.all(['EffectComposer', 'RenderPass', 'GTAOPass', 'OutputPass'].map((n) => import('three/addons/postprocessing/' + n + '.js')));
  const pr = renderer.getPixelRatio(), rt = new THREE.WebGLRenderTarget(innerWidth * pr, innerHeight * pr, { type: THREE.HalfFloatType, samples: QUAL.levels[0].dpr < 1.5 ? 4 : 0 });
  composer = new EffectComposer(renderer, rt); composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight); composer.addPass(new RenderPass(scene, camera)); const fp = new RenderPass(fx, camera); fp.clear = false; composer.addPass(fp);
  const ao = new GTAOPass(scene, camera, innerWidth, innerHeight); ao.blendIntensity = 0.8; ao.updateGtaoMaterial({ radius: 0.7, distanceExponent: 1.5, thickness: 1.2, scale: 1.1 });
  const ov = ao.overrideVisibility.bind(ao); ao.overrideVisibility = () => { ov(); if (V && V.up) V.up.blob.m.visible = false; };
  composer.addPass(ao); composer.addPass(new OutputPass()); gtao = ao; }
renderer.autoClear = false;
// без мягких теней в углах (телефон или «авто» решило, что тяжело) — рисуем сразу на экран, без промежуточных картинок
function render() { if (composer && QUAL.ao) composer.render(); else { renderer.setRenderTarget(null); renderer.clear(); renderer.render(scene, camera); renderer.render(fx, camera); } }
// Качество графики. «Авто»: если кадров мало, игра сама снижает чёткость и выключает мягкие тени в углах, а когда снова легко — возвращает.
const DPR = window.devicePixelRatio || 1;
const QUAL = { mode: 'auto', lvl: 0, ao: !!HIGHQ, levels: [], acc: 0, n: 0, low: 0, good: 0, hold: 0, fails: {}, upAt: 0, lastT: 0, fps: 0 };
try { const m = localStorage.getItem('strateg-gfx'); if (m === 'fast' || m === 'best' || m === 'auto') QUAL.mode = m; } catch (e) {}
{ const B = Math.min(DPR, MOBILE ? 1.5 : 2); if (HIGHQ) QUAL.levels.push({ dpr: B, ao: 1 }); QUAL.levels.push({ dpr: B, ao: 0 }); for (const x of MOBILE ? [1.25, 1] : [1.5, 1]) if (x < B - 0.01) QUAL.levels.push({ dpr: x, ao: 0 }); }
function applyQuality(l) { QUAL.lvl = clamp(l, 0, QUAL.levels.length - 1); const L = QUAL.levels[QUAL.lvl]; QUAL.ao = !!(HIGHQ && L.ao);
  if (renderer.getPixelRatio() !== L.dpr) { renderer.setPixelRatio(L.dpr); renderer.setSize(innerWidth, innerHeight); if (composer) { composer.setPixelRatio(L.dpr); composer.setSize(innerWidth, innerHeight); } }
  QUAL.hold = performance.now() + 3000; QUAL.acc = 0; QUAL.n = 0; QUAL.low = 0; QUAL.good = 0; }
function qualityTick(ms) { if (ms > 0 && ms < 1000) { QUAL.fpsAcc = (QUAL.fpsAcc || 0) + ms; QUAL.fpsN = (QUAL.fpsN || 0) + 1; if (QUAL.fpsAcc > 1000) { QUAL.fps = QUAL.fpsN * 1000 / QUAL.fpsAcc; QUAL.fpsAcc = 0; QUAL.fpsN = 0; } }
  if (QUAL.mode !== 'auto' || document.hidden) return; const now = performance.now(); if (now < QUAL.hold || ms > 1000) return;
  QUAL.acc += ms; QUAL.n++; if (QUAL.acc < 2000) return; const fps = QUAL.n * 1000 / QUAL.acc; QUAL.acc = 0; QUAL.n = 0;
  if (fps < 42) { QUAL.good = 0; if (++QUAL.low >= 2 && QUAL.lvl < QUAL.levels.length - 1) { if (QUAL.upAt && now - QUAL.upAt < 20000) QUAL.fails[QUAL.lvl] = (QUAL.fails[QUAL.lvl] || 0) + 1; applyQuality(QUAL.lvl + 1); } }
  else { QUAL.low = 0; if (fps > 57 && QUAL.lvl > 0 && (QUAL.fails[QUAL.lvl - 1] || 0) < 2) { if (++QUAL.good >= 15) { QUAL.upAt = now; applyQuality(QUAL.lvl - 1); } } else QUAL.good = 0; } }
function setGfx(m) { QUAL.mode = m; try { localStorage.setItem('strateg-gfx', m); } catch (e) {} applyQuality(m === 'fast' ? QUAL.levels.length - 1 : 0); gfxLabel(); }
function gfxLabel() { const n = { auto: 'Авто', fast: 'Быстрая', best: 'Красивая' }[QUAL.mode]; const a = document.getElementById('gfxBtn'), b = document.getElementById('gfxBtn2'); if (a) { a.textContent = '🎛️ ' + n; a.title = 'Графика: ' + n.toLowerCase() + ' (нажмите, чтобы сменить)'; } if (b) b.textContent = '🎛️ Графика: ' + n.toLowerCase(); }
applyQuality(QUAL.mode === 'fast' ? QUAL.levels.length - 1 : 0); QUAL.hold = performance.now() + 6000;

// общее время для шейдеров (ветер, вода): обновляется в кадре (main.js)
const UT = { value: 0 };
const M = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, flatShading: true, roughness: 0.85 }, o));
const MAT = { wall: TM('plaster'), white: TM('plaster', { color: 0xf4efe4 }), terra: TM('roof_tile', { roughness: 0.75 }), red: TM('roof_tile', { roughness: 0.75, color: 0xd9b0a0 }), slate: TM('roof_slate', { roughness: 0.6 }), stone: TM('stonewall'), stoneL: TM('stonewall', { color: 0xe8e2d6 }), timber: TM('wood', { roughness: 0.8 }), dark: M(0x3a3f46),
  pine: TM('needles', { roughness: 0.95 }), leaf: TM('leaves', { roughness: 0.95 }), bark: TM('bark'), thatch: TM('thatch'), crop: TM('field', { color: 0xe6d690, roughness: 1 }), gold: M(0xe2b54e, { emissive: 0x6a4a10, emissiveIntensity: 0.5 }), copper: M(0xc77b3e, { emissive: 0x3a1a08, emissiveIntensity: 0.3 }),
  rock: TM('rock', { color: 0xffffff, normalScale: new THREE.Vector2(0.6, 0.6) }), field: TM('field'), deer: M(0x8a5a32), berry: M(0xb8343a), alarm: M(0xe0533d, { emissive: 0x801a10, emissiveIntensity: 0.6 }), ghostOk: new THREE.MeshBasicMaterial({ color: 0x9fd18b, transparent: true, opacity: 0.45, depthWrite: false }), ghostBad: new THREE.MeshBasicMaterial({ color: 0xf08a72, transparent: true, opacity: 0.45, depthWrite: false }) };
// Ветер: верх кроны, травинки и камыш качаются; волна порыва идёт по карте. Работает только у InstancedMesh
// (лес, кусты, трава): сдвиг в вершинном шейдере после матрицы экземпляра. Тень не качается — карта теней
// обновляется редко, а при таком малом размахе разницы не видно. amp — сила, y0 — высота модели, ниже которой не качается.
function windify(mat, amp, y0, key) { const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => { if (prev) prev.call(mat, sh, r); sh.uniforms.uT = UT;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;')
      .replace('#include <project_vertex>', THREE.ShaderChunk.project_vertex.replace('mvPosition = instanceMatrix * mvPosition;', `mvPosition = instanceMatrix * mvPosition;
        { float wh = max(transformed.y - ${y0.toFixed(3)}, 0.0), ph = dot(instanceMatrix[3].xz, vec2(0.37, 0.23));
          mvPosition.xz += vec2(0.86, 0.5) * (${amp.toFixed(5)} * wh * wh * (sin(uT * 1.7 + ph) * 0.6 + sin(uT * 2.9 + ph * 1.8) * 0.4 + 0.35)); }`)); };
  mat.customProgramCacheKey = () => 'wind:' + key; return mat; }
windify(MAT.leaf, 0.008, 0.6, 'leaf'); windify(MAT.pine, 0.006, 0.5, 'pine');
const tmp = new THREE.Object3D();
function inst(geo, mat, n, shadow = true) { const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n)); m.castShadow = shadow; m.receiveShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; world.add(m); for (let i = 0; i < m.count; i++) { tmp.position.set(0, -50, 0); tmp.scale.setScalar(0); tmp.updateMatrix(); m.setMatrixAt(i, tmp.matrix); } return m; }
function setI(m, i, x, y, z, s, ry = 0, sy) { tmp.position.set(x, y, z); tmp.rotation.set(0, ry, 0); tmp.scale.set(s, sy ?? s, s); tmp.updateMatrix(); m.setMatrixAt(i, tmp.matrix); }
const wx = (i) => i - HALF + 0.5, wz = (j) => j - HALF + 0.5;
const ti = (x) => Math.floor(x + HALF), tj = (z) => Math.floor(z + HALF);
const hAt = (k) => Math.max(S.h[k], 0);

export { renderer, MOBILE, scene, fx, camera, CAM_OFF, controls, tex, TM, composer, QQ, gtao, setupPost, render, QUAL, applyQuality, qualityTick, setGfx, gfxLabel, M, MAT, tmp, inst, setI, wx, wz, ti, tj, hAt, UT, windify };
