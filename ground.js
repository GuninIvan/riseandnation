// Стратег Гейм · ground.js — Земля вокруг: трава, цветы, кусты, камешки, камыш, вытоптанная земля.
import './models.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ihash, N, HALF } from './data.js';
import { S, tilesIn } from './mapgen.js';
import { MOBILE, MAT, hAt, windify } from './gfx.js';
import { mat4, setCount, shadowsDirty, world, V, jitter } from './gfx-world.js';
import { spanOf } from './city.js';

// ======================= ЗЕМЛЯ ВОКРУГ: трава, цветы, кусты, камешки, камыш; вытоптанная земля; дым =======================
function groundY(x, z) { const i = Math.max(0, Math.min(N - 1, Math.floor(x))), j = Math.max(0, Math.min(N - 1, Math.floor(z))), fx = x - i, fz = z - j, H = (a, b) => S.H[b * (N + 1) + a];
  return H(i, j) * (1 - fx) * (1 - fz) + H(i + 1, j) * fx * (1 - fz) + H(i, j + 1) * (1 - fx) * fz + H(i + 1, j + 1) * fx * fz; }
function bladesGeo(n, hMin, hMax, spread, lean, cb, ct, seed, heads) { const pos = [], col = [], nor = [], uv = [];
  for (let b = 0; b < n; b++) { const a = (b / n) * Math.PI * 2 + ihash(b, seed, 1) * 0.8, r0 = ihash(b, seed, 2) * spread, h = hMin + (hMax - hMin) * ihash(b, seed, 3), bw = 0.016 + ihash(b, seed, 4) * 0.012;
    const cx = Math.cos(a) * r0, cz = Math.sin(a) * r0, px = -Math.sin(a) * bw, pz = Math.cos(a) * bw, tx = cx + Math.cos(a) * lean * h, tz = cz + Math.sin(a) * lean * h;
    pos.push(cx - px, 0, cz - pz, cx + px, 0, cz + pz, tx, h, tz); col.push(...cb, ...cb, ...ct); nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0); uv.push(0, 0, 1, 0, 0.5, 1);
    if (heads) { const r = 0.024; for (const [ox, oz] of [[r, 0], [0, r], [-r, 0], [0, -r]]) { pos.push(tx, h + 0.012, tz, tx + ox, h, tz + oz, tx + oz, h + 0.02, tz - ox); col.push(1, 1, 1, 1, 1, 1, 1, 1, 1); nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0); uv.push(0.5, 0.5, 1, 0, 0, 1); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g; }
function bushGeo(detail = 0) { const parts = []; for (let q = 0; q < 4; q++) { const g = new THREE.IcosahedronGeometry(0.5 + ihash(q, 3, 8) * 0.25, detail), a = q * 1.9; g.translate(Math.cos(a) * (q ? 0.42 : 0), 0.42 + ihash(q, 4, 8) * 0.2 + (q ? 0 : 0.18), Math.sin(a) * (q ? 0.42 : 0)); jitter(g, 0.1, 30 + q); parts.push(g); }
  const g = mergeGeometries(parts), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * 0.9 + p.getZ(i) * 0.4, p.getY(i) * 0.9); return g; }
let BUSH_HI = null; const DECOR_BASE = { g: 1, f: 1, b: 0.3, p: 1, r: 1 }, FLOWER_C = [[1, 1, 1], [1, 0.78, 0.18], [0.72, 0.5, 1], [1, 0.32, 0.28]];
function buildDecor() {
  const CAP = MOBILE ? { g: 4000, f: 700, b: 700, p: 500, r: 500 } : { g: 12000, f: 2000, b: 1800, p: 1300, r: 1000 }, items = { g: [], f: [], b: [], p: [], r: [] }, off = { g: 0, f: 4, b: 8, p: 10, r: 12 };
  const nearWater = (k) => { const i = k % N, j = (k / N) | 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = i + di, jj = j + dj; if (ii >= 0 && jj >= 0 && ii < N && jj < N && S.type[jj * N + ii] <= 1) return true; } return false; };
  for (let k = 0; k < N * N; k++) { const t = S.type[k]; if (t <= 1 || hAt(k) > 10.2) continue; const forest = S.woodCap[k] > 0, add = (kind, n) => { for (let q = 0; q < n; q++) items[kind].push(k * 16 + off[kind] + q); };
    if (t === 2) { add('g', forest ? 1 : 3); if (!forest && ihash(k, 1, 77) < 0.22) add('f', 1); if (nearWater(k)) add('r', 2); if (ihash(k, 2, 77) < (forest ? 0.45 : 0.06)) add('b', 1); }
    else if (t === 3) { add('g', forest ? 1 : 2); if (ihash(k, 3, 77) < 0.3) add('p', 1); if (ihash(k, 4, 77) < (forest ? 0.4 : 0.08)) add('b', 1); }
    else if (ihash(k, 5, 77) < 0.5) add('p', 2); }
  for (const kind in items) { const L = items[kind]; if (L.length > CAP[kind]) { const keep = CAP[kind] / L.length; items[kind] = L.filter((c) => ihash(c, 9, 31) < keep); } }
  const grassM = windify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), 0.25, 0.0, 'grass'), pebble = new THREE.DodecahedronGeometry(0.07, 0); jitter(pebble, 0.03, 5); pebble.scale(1, 0.6, 1);
  const geos = { g: bladesGeo(7, 0.14, 0.26, 0.05, 0.35, [0.045, 0.08, 0.02], [0.24, 0.3, 0.07], 3), f: bladesGeo(5, 0.12, 0.2, 0.04, 0.2, [0.05, 0.09, 0.02], [0.2, 0.28, 0.06], 5, true), b: bushGeo(), p: pebble, r: bladesGeo(6, 0.3, 0.44, 0.04, 0.1, [0.08, 0.1, 0.03], [0.34, 0.3, 0.12], 7) };
  const mats = { g: grassM, f: grassM, b: MAT.leaf, p: MAT.rock, r: grassM }, c = new THREE.Color(); V.decor = {};
  for (const kind in items) { const L = items[kind], m = new THREE.InstancedMesh(geos[kind], mats[kind], Math.max(1, L.length)); m.castShadow = kind === 'b' || kind === 'p'; m.receiveShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const data = new Float32Array(Math.max(1, L.length) * 5), col = new Float32Array(Math.max(1, L.length) * 3);
    L.forEach((code, n) => { const k = Math.floor(code / 16), q = code % 16, i = k % N, j = (k / N) | 0, fx = i + 0.1 + ihash(k, q, 41) * 0.8, fz = j + 0.1 + ihash(k, q, 42) * 0.8, v = ihash(k, q, 45);
      data.set([fx - HALF, groundY(fx, fz) - 0.01, fz - HALF, ihash(k, q, 43) * 6.28, (0.75 + ihash(k, q, 44) * 0.6) * DECOR_BASE[kind]], n * 5);
      if (kind === 'g') c.setRGB(0.85 + v * 0.35, 0.9 + v * 0.2, 0.7 + v * 0.35); else if (kind === 'f') c.setRGB(...FLOWER_C[(k + q) % 4]); else if (kind === 'b') c.setHSL(0.25 + (v - 0.5) * 0.07, 0.42, 0.72 + v * 0.3); else if (kind === 'p') c.setScalar(0.75 + v * 0.4); else c.setRGB(0.95 + v * 0.15, 0.92, 0.8);
      col[n * 3] = c.r; col[n * 3 + 1] = c.g; col[n * 3 + 2] = c.b; });
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, L.length) * 3), 3); setCount(m, 0);
    world.add(m); V.decor[kind] = { m, L, data, col };
    if (kind === 'b') { const hi = new THREE.InstancedMesh(BUSH_HI || (BUSH_HI = bushGeo(1)), mats.b, 0); hi.instanceMatrix = m.instanceMatrix; hi.instanceColor = m.instanceColor; hi.castShadow = true; hi.receiveShadow = true; hi.frustumCulled = false; setCount(hi, 0); world.add(hi); V.decor.b.hi = hi; } }
  V.envDirty = true; }
function updateDecor() { if (!V.decor) return; const md = V.mask && V.mask.image.data;
  for (const kind in V.decor) { const { m, L, data, col } = V.decor[kind], a = m.instanceMatrix.array, ca = m.instanceColor.array; let c = 0;
    for (let n = 0; n < L.length; n++) { const k = Math.floor(L[n] / 16), y = data[n * 5 + 1];
      const vis = S.explored[k] && !S.road[k] && S.occ[k] === -1 && (kind === 'r' || y > 0.03) && !(md && md[k * 4 + 1] > 100) && !(kind !== 'p' && md && md[k * 4 + 2] > 200);
      if (!vis) continue; const s = data[n * 5 + 4]; mat4(a, c * 16, data[n * 5], y, data[n * 5 + 2], s, s, s, data[n * 5 + 3]); ca[c * 3] = col[n * 3]; ca[c * 3 + 1] = col[n * 3 + 1]; ca[c * 3 + 2] = col[n * 3 + 2]; c++; }
    setCount(m, c, true); if (V.decor[kind].hi) setCount(V.decor[kind].hi, c); }
  shadowsDirty(false); }
const NOWEAR = { farm: 1, agri: 1, vineyard: 1, pasture: 1, sheep: 1 };
function updateWear() { if (!V.mask) return; const md = V.mask.image.data; for (let k = 0; k < N * N; k++) md[k * 4 + 2] = 0;
  const mark = (b) => { if (!b || b.type === 'ruin' || NOWEAR[b.type]) return; const sp = spanOf(b.type) * 1.5, inner = sp + 0.6, outer = sp + 1.6;
    for (const k of tilesIn(b.i, b.j, outer)) { const dd = Math.hypot((k % N) - b.i, ((k / N) | 0) - b.j), v = dd <= inner ? 255 : 150; if (md[k * 4 + 2] < v) md[k * 4 + 2] = v; } };
  for (const b of S.buildings) mark(b); for (const b of S.others) if (S.explored[b.k]) mark(b); V.mask.needsUpdate = true; }

export { buildDecor, updateDecor, updateWear };
