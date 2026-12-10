// Стратег Гейм · gfx-world.js — Отрисовка мира: buildWorld, тени по запросу, лес кусками, залежи, мосты, граница, слои карты.
import './gfx.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ihash, clamp, lerp, N, HALF, RICH, BUILD } from './data.js';
import { S, tilesIn } from './mapgen.js';
import { renderer, MOBILE, scene, fx, camera, controls, tex, TM, QUAL, M, MAT, inst, wx, wz, hAt } from './gfx.js';
import { buildTerrain, buildWater } from './gfx-terrain.js';
import { ALARM_GEO } from './models.js';
import { buildDecor } from './ground.js';
import { bbWorld, SMK, SCOUT_M, batWorld, unitGfx } from './gfx-fast.js';
import { UI } from './core.js';
import { spanOf, setField, FIELD_T } from './city.js';
import { homes } from './people.js';
import { PLAYER_COLOR } from './army.js';
import { MONUMENT } from './science.js';

// ======================= БЫСТРАЯ ОТРИСОВКА: общие помощники =======================
// матрица «сдвиг + поворот вокруг вертикали + масштаб» прямо в массив, без промежуточных объектов
function mat4(a, o, x, y, z, sx, sy, sz, ry) { const c = Math.cos(ry), s = Math.sin(ry); a[o] = c * sx; a[o + 1] = 0; a[o + 2] = -s * sx; a[o + 3] = 0; a[o + 4] = 0; a[o + 5] = sy; a[o + 6] = 0; a[o + 7] = 0; a[o + 8] = s * sz; a[o + 9] = 0; a[o + 10] = c * sz; a[o + 11] = 0; a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1; }
// рисуются только первые n экземпляров, и на видеокарту уходят только они
function setCount(m, n, col, keep) { m.count = n; m.visible = !!keep || n > 0; if (!n) return; const im = m.instanceMatrix; im.clearUpdateRanges(); im.addUpdateRange(0, n * 16); im.needsUpdate = true;
  if (col && m.instanceColor) { const ic = m.instanceColor; ic.clearUpdateRanges(); ic.addUpdateRange(0, n * 3); ic.needsUpdate = true; } }
const CTX_TEX = []; // наши текстуры, которые надо заново отдать видеокарте после сброса
// Тени: карта теней перерисовывается не каждый кадр, а только когда что-то поменялось (срочно — новое здание; не срочно — рост леса, стройка).
renderer.shadowMap.autoUpdate = false;
const SHD = { want: false, urgent: false, last: -1e9 };
function shadowsDirty(urgent) { SHD.want = true; if (urgent) SHD.urgent = true; }
function shadowTick(t) { if (SHD.want && (SHD.urgent || t - SHD.last > 2500)) { renderer.shadowMap.needsUpdate = true; SHD.want = SHD.urgent = false; SHD.last = t; } }
const NATC = new Map(); function colOf(s) { let c = NATC.get(s); if (!c) { c = new THREE.Color(s); NATC.set(s, c); } return c; }
function natCol(id) { return colOf(S.nat[id].color); }

let world, V; // V — визуальные объекты
function buildWorld() {
  fx.clear(); SMK.list.length = 0; if (world) { scene.remove(world); world.traverse((o) => { if (o.isBatchedMesh) o.dispose(); else if (o.geometry) o.geometry.dispose(); }); }
  world = new THREE.Group(); scene.add(world); V = {}; shadowsDirty(true);
  // рельеф: сглаженная сетка, фактуры смешиваются по высоте, склону и данным клеток
  buildTerrain();
  // бока доски
  const sk = TM('dirt', { side: THREE.DoubleSide, color: 0x8a7a66 }), pts = [];
  const edge = [(t) => [t, 0], (t) => [N, t], (t) => [t, N], (t) => [0, t]];
  for (const f of edge) for (let q = 0; q < N; q++) { const [i1, j1] = f(q), [i2, j2] = f(q + 1), y1 = S.H[j1 * (N + 1) + i1], y2 = S.H[j2 * (N + 1) + i2], x1 = i1 - HALF, z1 = j1 - HALF, x2 = i2 - HALF, z2 = j2 - HALF;
    pts.push(x1, -4, z1, x2, -4, z2, x2, y2, z2, x1, -4, z1, x2, y2, z2, x1, y1, z1); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); sg.computeVertexNormals(); world.add(new THREE.Mesh(sg, sk));
  buildWater();
  // деревья: по 2 места на лесную клетку; рисуются только видимые, кусками 24×24 клетки — куски вне экрана не рисуются вовсе
  buildTrees();
  // камни, руда, золото
  V.rockList = []; V.oreList = []; V.goldList = [];
  for (let k = 0; k < N * N; k++) { if (S.stoneAcc0[k] > 0 && ihash(k, 3, S.seed) < 0.55) V.rockList.push(k); if (S.copperAcc0[k] > 0) V.oreList.push(k); if (S.gold0[k] > 0 && ihash(k, 8, S.seed) < 0.5) V.goldList.push(k); }
  buildDecor();
  V.rock = inst((() => { const a = new THREE.DodecahedronGeometry(0.42, 0); jitter(a, 0.16, 9); const b = new THREE.DodecahedronGeometry(0.26, 0); jitter(b, 0.1, 11); b.translate(0.42, -0.06, 0.18); const c = new THREE.DodecahedronGeometry(0.18, 0); jitter(c, 0.06, 13); c.translate(-0.3, -0.1, 0.32); return mergeGeometries([a.toNonIndexed ? a : a, b, c]); })(), MAT.rock, V.rockList.length);
  V.ore = inst(new THREE.OctahedronGeometry(0.28, 0), MAT.copper, V.oreList.length);
  V.goldM = inst(new THREE.OctahedronGeometry(0.3, 0), MAT.gold, V.goldList.length, false);
  V.deerList = S.forestList.filter((k) => ihash(k, 9, S.seed) < 0.1); V.deer = inst(new THREE.BoxGeometry(0.55, 0.32, 0.22), MAT.deer, V.deerList.length, false);
  V.berryList = []; for (let k = 0; k < N * N; k++) if (S.berriesCap[k] > 0 && ihash(k, 13, S.seed) < 0.45) V.berryList.push(k);
  V.berry = inst(new THREE.IcosahedronGeometry(0.22, 0), MAT.berry, V.berryList.length, false);
  for (const m of [V.rock, V.ore, V.goldM, V.deer, V.berry]) setCount(m, 0); V.depQ = null;
  V.border = new THREE.InstancedMesh(new THREE.BoxGeometry(1.02, 0.05, 0.07), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false }), 6000); V.border.count = 0; V.border.frustumCulled = false; world.add(V.border);
  V.bld = new THREE.Group(); world.add(V.bld);
  V.roads = null;
  V.bridges = inst(new THREE.BoxGeometry(1.0, 0.14, 0.9), MAT.timber, N * N, false); setCount(V.bridges, 0); V.bridgeSet = new Set(); V.bridgeDirty = false;
  V.carriers = inst(new THREE.BoxGeometry(0.75, 0.28, 0.48), MAT.timber, 96, false); V.loads = inst(new THREE.BoxGeometry(0.55, 0.26, 0.38), M(0xffffff), 96, false); V.wheels = inst(new THREE.CylinderGeometry(0.17, 0.17, 0.6, 8), MAT.dark, 96, false);
  for (const m of [V.carriers, V.loads, V.wheels]) setCount(m, 0);
  V.alarms = new THREE.InstancedMesh(ALARM_GEO, MAT.alarm, 512); V.alarms.frustumCulled = false; V.alarms.instanceMatrix.setUsage(THREE.DynamicDrawUsage); setCount(V.alarms, 0, false, true); world.add(V.alarms);
  bbWorld(); unitGfx(); batWorld();
  V.ring = new THREE.Mesh(new THREE.RingGeometry(1, 1.15, 48), new THREE.MeshBasicMaterial({ color: 0xe2b54e, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide })); V.ring.rotation.x = -Math.PI / 2; V.ring.visible = false; world.add(V.ring);
  V.ghost = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), MAT.ghostOk); V.ghost.visible = false; world.add(V.ghost);
  V.ghostRing = new THREE.Mesh(new THREE.RingGeometry(1, 1.12, 48), MAT.ghostOk); V.ghostRing.rotation.x = -Math.PI / 2; V.ghostRing.visible = false; world.add(V.ghostRing);
  V.scout = new THREE.Group(); const sb = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.8, 6), M(0x3e6bb0)); sb.position.y = 0.4; const sh = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), M(0xe8c9a6)); sh.position.y = 0.95;
  const sf = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.6, 0.04), SCOUT_M.timber); sf.position.set(0.3, 0.8, 0); const sfl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.26, 0.03), SCOUT_M.gold); sfl.position.set(0.5, 1.45, 0);
  V.scout.add(sb, sh, sf, sfl); V.scout.visible = false; world.add(V.scout);
  recolor(); }

function tileColor(k, out) {
  const t = S.type[k], h = S.h[k]; let r, g, b;
  if (t === 0) { r = 0.78; g = 0.72; b = 0.55; } else if (t === 1) { r = 0.62; g = 0.55; b = 0.42; }
  else if (t === 4) { if (h > 10.5) { r = 0.8; g = 0.8; b = 0.78; } else { r = 0.4 + h * 0.005; g = 0.38 + h * 0.005; b = 0.35 + h * 0.004; } }
  else { const f = S.fert0[k] * S.soil[k]; if (t === 3) { r = 0.62 + 0.1 * f; g = 0.62 + 0.08 * f; b = 0.43; } else { r = 0.6 - 0.15 * f; g = 0.66 + 0.06 * f; b = 0.36 - 0.06 * f; }
    if (S.woodCap[k] > 0) { const w = S.wood[k] / S.woodCap[k]; r = lerp(r, 0.36, w * 0.7); g = lerp(g, 0.5, w * 0.7); b = lerp(b, 0.27, w * 0.7); if (S.cut[k] && S.wood[k] < 1) { r = 0.58; g = 0.52; b = 0.38; } }
    if (S.clay[k]) { r = 0.66; g = 0.48; b = 0.34; } }
  const jt = (ihash(k, 1, S.seed) - 0.5) * 0.04; r += jt; g += jt; b += jt;
  if (UI.layer === 1 && t >= 2) { const f = S.fert0[k] * S.soil[k]; r = lerp(0.55, 0.25, f); g = lerp(0.45, 0.8, f); b = 0.2; }
  if (UI.layer === 2) { const gg = (r + g + b) / 3 * 0.55; r = g = b = gg;
    if (S.stoneAcc[k] > 0.5) { r = 0.85; g = 0.85; b = 0.8; } else if (S.stone[k] > 0.5) { r = 0.5; g = 0.5; b = 0.55; }
    if (S.copperAcc[k] > 0.5) { r = 0.86; g = 0.5; b = 0.22; } if (S.gold[k] > 0.5) { r = 1; g = 0.82; b = 0.2; }
    if (S.clay[k]) { r = 0.72; g = 0.4; b = 0.3; } if (S.fish[k] > 0.5) { r = 0.3; g = 0.6; b = 0.9; } }
  if (UI.layer >= 3) { const gg = (r + g + b) / 3 * 0.6; r = g = b = gg; if (S.moodTile) { const m = S.moodTile[k]; if (m >= 0) { const mc = moodColor(m); r = mc[0]; g = mc[1]; b = mc[2]; } } }
  if (S.owned[k] === 1 && UI.layer === 0) { r = r * 1.04 + 0.015; g = g * 1.04 + 0.015; b = b * 1.04 + 0.015; }
  if (S.owned[k] > 1 && UI.layer === 0 && S.nat[S.owned[k] - 1]) { const nc = natCol(S.owned[k] - 1); r = lerp(r, nc.r, 0.18); g = lerp(g, nc.g, 0.18); b = lerp(b, nc.b, 0.18); }
  if (!S.explored[k]) { const gg = (r + g + b) / 3; r = gg * 0.1 + 0.03; g = gg * 0.1 + 0.04; b = gg * 0.1 + 0.05; }
  out[0] = r; out[1] = g; out[2] = b; }
const _c = [0, 0, 0];
function moodColor(m) { const t = clamp(m / 100); return t < 0.5 ? [0.85, lerp(0.3, 0.8, t * 2), 0.25] : [lerp(0.85, 0.35, (t - 0.5) * 2), 0.8, 0.3]; }
function moodTiles() { if (!S.moodTile) S.moodTile = new Float32Array(N * N); S.moodTile.fill(-1); for (const h of homes()) for (const k of tilesIn(h.i, h.j, h.type === 'res' ? 3 : 4)) S.moodTile[k] = Math.max(S.moodTile[k], h.mood ?? 50); }
function goodsTiles() { if (!S.moodTile) S.moodTile = new Float32Array(N * N); S.moodTile.fill(-1);
  for (const m of S.buildings) if (m.done && (m.type === 'market' || m.type === 'center' || m.type === 'city')) for (const k of tilesIn(m.i, m.j, m.type === 'market' ? 10 : 7)) S.moodTile[k] = Math.max(S.moodTile[k], 70);
  for (const h of homes()) if (!h.market) for (const k of tilesIn(h.i, h.j, 2)) S.moodTile[k] = 10;
  for (const b of S.buildings) if (b.done && BUILD[b.type] && BUILD[b.type].recipe && (b.missing || !b.conn || b.w === 0)) for (const k of tilesIn(b.i, b.j, 1.5)) S.moodTile[k] = 0; }
function ageTiles() { if (!S.moodTile) S.moodTile = new Float32Array(N * N); S.moodTile.fill(-1);
  for (const b of S.buildings) { if (!b.done || b.type === 'ruin') continue; const v = MONUMENT[b.type] ? 85 : clamp(((b.cond ?? 100) - 30) - 35 * (S.era - (b.era || 0)), 0, 100); for (const k of tilesIn(b.i, b.j, spanOf(b.type) * 1.5 + 0.5)) S.moodTile[k] = v; } }
function overlayAt(k, o) {
  if (!S.explored[k]) { o[3] = 0; return; }
  if (UI.layer > 0) { tileColor(k, o); o[3] = UI.layer === 2 ? 0.75 : 0.68; return; }
  if (S.owned[k] > 1 && S.nat[S.owned[k] - 1]) { const c = natCol(S.owned[k] - 1); o[0] = c.r; o[1] = c.g; o[2] = c.b; o[3] = 0.14; return; }
  o[3] = 0; }
const _o = [0, 0, 0, 0];
function recolor() { if (UI.layer === 3) moodTiles(); if (UI.layer === 4) goodsTiles(); if (UI.layer === 5) ageTiles(); if (!V || !V.over) return; const d = V.over.image.data; const md = V.mask.image.data; for (let k = 0; k < N * N; k++) { md[k * 4 + 1] = 0; md[k * 4 + 3] = S.explored[k] ? 0 : 255; } for (const L of [S.buildings, S.others || []]) for (const b of L) if (b.done && FIELD_T[b.type] && S.explored[b.j * N + b.i]) setField(b, true); V.mask.needsUpdate = true;
  for (let k = 0; k < N * N; k++) { overlayAt(k, _o); d[k * 4] = _o[0] * 255; d[k * 4 + 1] = _o[1] * 255; d[k * 4 + 2] = _o[2] * 255; d[k * 4 + 3] = _o[3] * 255; } V.over.needsUpdate = true; }

// ----- деревья: куски 24×24 клетки, в каждом только видимые деревья -----
const TCH = 24, TNC = N / TCH;
const TREE_GEO = {};
function treeGeos() { if (!TREE_GEO.trunk) { const tg = new THREE.CylinderGeometry(0.09, 0.16, 1.4, 7); tg.translate(0, 0.7, 0); TREE_GEO.trunk = tg; TREE_GEO.pine = canopyGeo(5, true); TREE_GEO.leaf = canopyGeo(2, false, 2); TREE_GEO.leafLo = canopyGeo(2, false, 1); TREE_GEO.stump = new THREE.CylinderGeometry(0.13, 0.16, 0.2, 6); } return TREE_GEO; }
function buildTrees() {
  const L = S.forestList, n2 = L.length * 2, G = treeGeos(), c = new THREE.Color();
  // постоянное у каждого дерева: сдвиг внутри клетки, размер, поворот, порода, оттенок
  const T = V.tree = { q: new Int8Array(L.length).fill(-128), x: new Float32Array(n2), z: new Float32Array(n2), y: new Float32Array(L.length), sc: new Float32Array(n2), ry: new Float32Array(n2), pine: new Uint8Array(n2), col: new Float32Array(n2 * 3), chunk: new Uint8Array(L.length), chunks: [] };
  for (let n = 0; n < L.length; n++) { const k = L[n], i = k % N, j = (k / N) | 0; T.y[n] = hAt(k) - 0.03; T.chunk[n] = Math.min(TNC - 1, (j / TCH) | 0) * TNC + Math.min(TNC - 1, (i / TCH) | 0);
    for (let s = 0; s < 2; s++) { const id = n * 2 + s; T.x[id] = wx(i) + (ihash(k, s * 2, S.seed) - 0.5) * 0.55 + (s ? 0.22 : -0.22); T.z[id] = wz(j) + (ihash(k, s * 2 + 1, S.seed) - 0.5) * 0.6; T.sc[id] = (0.85 + 0.3 * ihash(k, s, 5)) * 0.38; T.ry[id] = ihash(k, s, 1) * 6; T.pine[id] = ihash(k, s + 7, S.seed) < 0.55 ? 1 : 0;
      if (T.pine[id]) c.setHSL(0.3 + (ihash(id, 5, 9) - 0.5) * 0.04, 0.4, 0.85 + ihash(id, 6, 9) * 0.25); else c.setHSL(0.24 + (ihash(id, 3, 9) - 0.5) * 0.06, 0.45, 0.82 + ihash(id, 4, 9) * 0.32); T.col[id * 3] = c.r; T.col[id * 3 + 1] = c.g; T.col[id * 3 + 2] = c.b; } }
  for (let q = 0; q < TNC * TNC; q++) T.chunks.push({ tiles: [], dirty: true });
  for (let n = 0; n < L.length; n++) T.chunks[T.chunk[n]].tiles.push(n);
  for (let q = 0; q < T.chunks.length; q++) { const ch = T.chunks[q], cap = Math.max(1, ch.tiles.length * 2), ci = q % TNC, cj = (q / TNC) | 0; let y0 = 0, y1 = 1; for (const n of ch.tiles) { y0 = Math.min(y0, T.y[n]); y1 = Math.max(y1, T.y[n]); }
    const sph = new THREE.Sphere(new THREE.Vector3((ci + 0.5) * TCH - HALF, (y0 + y1) / 2 + 1.4, (cj + 0.5) * TCH - HALF), Math.hypot(TCH / 2 + 1.5, TCH / 2 + 1.5, (y1 - y0) / 2 + 2.5));
    for (const [kind, geo, mat] of [['trunk', G.trunk, MAT.bark], ['pine', G.pine, MAT.pine], ['leaf', G.leaf, MAT.leaf]]) { const m = new THREE.InstancedMesh(geo, mat, cap); m.castShadow = true; m.receiveShadow = true; m.boundingSphere = sph; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (kind !== 'trunk') m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); setCount(m, 0); world.add(m); ch[kind] = m; }
    // та же листва попроще — для дальних кусков (данные о деревьях общие, на видеокарту уходят один раз)
    { const lo = new THREE.InstancedMesh(G.leafLo, MAT.leaf, 0); lo.instanceMatrix = ch.leaf.instanceMatrix; lo.instanceColor = ch.leaf.instanceColor; lo.castShadow = true; lo.receiveShadow = true; lo.boundingSphere = sph; setCount(lo, 0); world.add(lo); ch.leafLo = lo; } }
  V.stump = new THREE.InstancedMesh(G.stump, MAT.timber, Math.max(1, L.length)); V.stump.frustumCulled = false; V.stump.receiveShadow = true; setCount(V.stump, 0); world.add(V.stump);
  V.treeQ = T.q; }
// дерево видно, сколько в клетке леса (с шагом 1/12) и есть ли пень — всё это в одном числе; поменялось число — перерисовываем его кусок
function updateTrees(force) {
  const T = V.tree; if (!T) return; const L = S.forestList; let any = !!force;
  for (let n = 0; n < L.length; n++) { const k = L[n], w = S.wood[k], cap = S.woodCap[k], vis = S.explored[k] && cap > 0 && !S.road[k];
    const q = vis ? Math.round(w / cap * 12) * 2 + (S.cut[k] && w < cap * 0.25 ? 1 : 0) : (cap > 0 ? -1 : -3);
    if (q !== T.q[n]) { T.q[n] = q; T.chunks[T.chunk[n]].dirty = true; any = true; } }
  if (!any) return;
  for (const ch of T.chunks) if (ch.dirty || force) { ch.dirty = false; fillChunk(ch); }
  fillStumps(); shadowsDirty(false); }
function fillChunk(ch) { const T = V.tree, L = S.forestList, tm = ch.trunk.instanceMatrix.array, pm = ch.pine.instanceMatrix.array, lm = ch.leaf.instanceMatrix.array, pc = ch.pine.instanceColor.array, lc = ch.leaf.instanceColor.array, C = T.col; let nt = 0, np = 0, nl = 0;
  for (const n of ch.tiles) { if (T.q[n] < 0) continue; const k = L[n], w = S.wood[k], cap = S.woodCap[k], y = T.y[n];
    for (let s = 0; s < 2; s++) { const part = s === 0 ? clamp(w / (cap * 0.5)) : clamp((w - cap * 0.5) / (cap * 0.5)); if (part <= 0.02) continue; const id = n * 2 + s, ts = (0.35 + 0.65 * part) * T.sc[id], x = T.x[id], z = T.z[id];
      mat4(tm, nt * 16, x, y, z, ts, ts, ts, 0); nt++;
      if (T.pine[id]) { mat4(pm, np * 16, x, y, z, ts, ts * 1.05, ts, T.ry[id]); pc[np * 3] = C[id * 3]; pc[np * 3 + 1] = C[id * 3 + 1]; pc[np * 3 + 2] = C[id * 3 + 2]; np++; }
      else { mat4(lm, nl * 16, x, y, z, ts, ts, ts, T.ry[id]); lc[nl * 3] = C[id * 3]; lc[nl * 3 + 1] = C[id * 3 + 1]; lc[nl * 3 + 2] = C[id * 3 + 2]; nl++; } } }
  setCount(ch.trunk, nt); setCount(ch.pine, np, true); setCount(ch.leaf, nl, true); setCount(ch.leafLo, nl); }
// подробность по расстоянию: близкие куски леса — подробная листва и кусты, дальние — попроще (на экране не отличить)
function lodTick() { const T = V && V.tree; if (!T) return; const off = QUAL.mode === 'fast' || QUAL.lvl >= 2, near = off ? -1 : MOBILE ? 22 : 28, cp = camera.position;
  for (const ch of T.chunks) { const sp = ch.leaf.boundingSphere, hi = cp.distanceTo(sp.center) - sp.radius < near; ch.leaf.visible = ch.leaf.count > 0 && hi; ch.leafLo.visible = ch.leafLo.count > 0 && !hi; }
  const B = V.decor && V.decor.b; if (B && B.hi) { const hi = !off && cp.distanceTo(controls.target) < (MOBILE ? 30 : 40); B.hi.visible = B.m.count > 0 && hi; B.m.visible = B.m.count > 0 && !hi; } }
function fillStumps() { const T = V.tree, L = S.forestList, a = V.stump.instanceMatrix.array; let c = 0;
  for (let n = 0; n < L.length; n++) { const q = T.q[n]; if (q < 0 || !(q & 1)) continue; const k = L[n]; mat4(a, c * 16, wx(k % N) - 0.1, hAt(k) + 0.1, wz((k / N) | 0), 1, 1, 1, 0); c++; }
  setCount(V.stump, c); }
function treesDirty() { if (V) V.treesSoon = true; }
// ----- камни, руда, ягоды меняются медленно — пересчитываем раз в полсекунды и только изменившееся; золото и олени двигаются каждый кадр -----
function updateDeposits(t) { depStatic(true); depAnim(t); }
function depStatic(force) { if (!V || !V.rock) return; const Q = V.depQ || (V.depQ = { rock: new Int16Array(V.rockList.length).fill(-9), ore: new Int16Array(V.oreList.length).fill(-9), berry: new Int16Array(V.berryList.length).fill(-9) }); let ch = !!force;
  for (let n = 0; n < V.rockList.length; n++) { const k = V.rockList[n], f = S.stoneAcc[k] / S.stoneAcc0[k], q = S.explored[k] && f > 0.01 ? Math.round(f * 40) : -1; if (q !== Q.rock[n]) { Q.rock[n] = q; ch = true; } }
  for (let n = 0; n < V.oreList.length; n++) { const k = V.oreList[n], f = S.copperAcc[k] / S.copperAcc0[k], q = S.explored[k] && f > 0.01 ? Math.round(f * 40) : -1; if (q !== Q.ore[n]) { Q.ore[n] = q; ch = true; } }
  for (let n = 0; n < V.berryList.length; n++) { const k = V.berryList[n], q = S.explored[k] && S.berries[k] > 0.8 * RICH ? Math.round(S.berries[k] / (4 * RICH) * 40) : -1; if (q !== Q.berry[n]) { Q.berry[n] = q; ch = true; } }
  if (!ch) return; let c = 0;
  for (let n = 0; n < V.rockList.length; n++) { if (Q.rock[n] < 0) continue; const k = V.rockList[n], f = S.stoneAcc[k] / S.stoneAcc0[k], i = k % N, j = (k / N) | 0, s = (0.45 + 0.6 * f) * 0.75;
    mat4(V.rock.instanceMatrix.array, c * 16, wx(i) + (ihash(k, 4, 1) - 0.5) * 0.4, hAt(k) + 0.04, wz(j) + (ihash(k, 5, 1) - 0.5) * 0.4, s, (0.4 + 0.6 * f) * 0.5, s, ihash(k, 6, 1) * 6); c++; } setCount(V.rock, c); c = 0;
  for (let n = 0; n < V.oreList.length; n++) { if (Q.ore[n] < 0) continue; const k = V.oreList[n], f = S.copperAcc[k] / S.copperAcc0[k], s = 0.5 + 0.8 * f; mat4(V.ore.instanceMatrix.array, c * 16, wx(k % N) + 0.2, hAt(k) + 0.25, wz((k / N) | 0) - 0.15, s, s, s, k); c++; } setCount(V.ore, c); c = 0;
  for (let n = 0; n < V.berryList.length; n++) { if (Q.berry[n] < 0) continue; const k = V.berryList[n], s = 0.5 + 0.2 * S.berries[k] / (4 * RICH); mat4(V.berry.instanceMatrix.array, c * 16, wx(k % N) + 0.3, hAt(k) + 0.2, wz((k / N) | 0) + 0.3, s, s, s, 0); c++; } setCount(V.berry, c);
  shadowsDirty(false); }
function depAnim(t) { if (!V || !V.goldM) return; let c = 0; const ga = V.goldM.instanceMatrix.array, da = V.deer.instanceMatrix.array;
  for (let n = 0; n < V.goldList.length; n++) { const k = V.goldList[n], f = S.gold[k] / S.gold0[k]; if (!(S.explored[k] && f > 0.01)) continue; const s = 0.6 + 0.9 * f; mat4(ga, c * 16, wx(k % N) - 0.15, hAt(k) + 0.3 + Math.sin(t * 2 + k) * 0.04, wz((k / N) | 0) + 0.2, s, s, s, t * 0.8 + k); c++; } setCount(V.goldM, c); c = 0;
  for (let n = 0; n < V.deerList.length; n++) { const k = V.deerList[n]; if (!(S.explored[k] && S.game[k] > 1.1 * RICH)) continue; const ph = t * 0.35 + k; mat4(da, c * 16, wx(k % N) + Math.sin(ph) * 0.35, hAt(k) + 0.42, wz((k / N) | 0) + Math.cos(ph * 0.8) * 0.35, 1, 1, 1, ph); c++; } setCount(V.deer, c); }
function fillBridges() { V.bridgeDirty = false; const a = V.bridges.instanceMatrix.array; let c = 0; for (const k of V.bridgeSet) { mat4(a, c * 16, wx(k % N), 0.22, wz((k / N) | 0), 1, 1, 1, 0); c++; } setCount(V.bridges, c); }
// граница своей земли: пересчёт, только когда поменялись владения или разведка
function updateBorder() { const m = V.border; if (!m.instanceColor) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(6000 * 3), 3); const a = m.instanceMatrix.array, ca = m.instanceColor.array; let n = 0; V.borderDirty = false;
  const Hc = (x, z) => Math.max(S.H[z * (N + 1) + x], 0) + 0.12;
  const seg = (x1, y1, z1, x2, y2, z2, col) => { if (n >= 6000) return; mat4(a, n * 16, (x1 + x2) / 2, (y1 + y2) / 2 + 0.05, (z1 + z2) / 2, 1, 1, 1, x1 === x2 ? Math.PI / 2 : 0); ca[n * 3] = col.r; ca[n * 3 + 1] = col.g; ca[n * 3 + 2] = col.b; n++; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, o = S.owned[k]; if (!o) continue; if (o > 1 && !S.explored[k]) continue;
    const col = colOf(o === 1 ? PLAYER_COLOR : S.nat[o - 1] ? S.nat[o - 1].color : '#fff'), x0 = i - HALF, z0 = j - HALF;
    if (j === 0 || S.owned[k - N] !== o) seg(x0, Hc(i, j), z0, x0 + 1, Hc(i + 1, j), z0, col);
    if (j === N - 1 || S.owned[k + N] !== o) seg(x0, Hc(i, j + 1), z0 + 1, x0 + 1, Hc(i + 1, j + 1), z0 + 1, col);
    if (i === 0 || S.owned[k - 1] !== o) seg(x0, Hc(i, j), z0, x0, Hc(i, j + 1), z0 + 1, col);
    if (i === N - 1 || S.owned[k + 1] !== o) seg(x0 + 1, Hc(i + 1, j), z0, x0 + 1, Hc(i + 1, j + 1), z0 + 1, col); }
  setCount(m, n, true); }

// ----- здания -----
function bmesh(geo, mat, x, y, z, g) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; }
function boxGeo(w, h, d) { const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, p = g.attributes.position, nn = g.attributes.normal; for (let i = 0; i < uv.count; i++) { const ax = Math.abs(nn.getX(i)), ay = Math.abs(nn.getY(i)); uv.setXY(i, (ax > 0.5 ? p.getZ(i) : p.getX(i)) * 0.9, (ay > 0.5 ? p.getZ(i) : p.getY(i)) * 0.9); } return g; }
const box = (w, h, d, mat, x, y, z, g) => bmesh(boxGeo(w, h, d), mat, x, y + h / 2, z, g);
function roof(w, d, h, mat, y, g) { const r = bmesh(new THREE.ConeGeometry(Math.max(w, d) * 0.75, h, 4), mat, 0, y + h / 2, 0, g); r.rotation.y = Math.PI / 4; r.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d)); return r; }
const MCACHE = new Map(); function MC(c) { let m = MCACHE.get(c); if (!m) { m = M(c); MCACHE.set(c, m); } return m; }
function flag(g, color, x = 0.45, z = 0.45, hgt = 1.8) { box(0.05, hgt, 0.05, MAT.timber, x, 0, z, g); box(0.45, 0.28, 0.03, MC(color), x + 0.24, hgt - 0.35, z, g); }
const ERA_WALL = [TM('plaster', { color: 0xd8c49a }), TM('plaster'), TM('plaster', { color: 0xf2ece0 })], ERA_ROOF = [[TM('thatch'), TM('thatch'), TM('thatch', { color: 0xe8dcc0 })], [TM('roof_tile', { roughness: 0.75 }), TM('roof_tile', { roughness: 0.75 }), TM('roof_tile', { roughness: 0.75, color: 0xd9b0a0 })], [TM('roof_slate'), TM('roof_slate', { color: 0xcfd6e6 }), TM('roof_slate')]];
// перенесено из раздела «В2: дороги, районы, города»
function jitter(g, a, seed) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = Math.round(p.getX(i) * 50) * 31 + Math.round(p.getY(i) * 50) * 17 + Math.round(p.getZ(i) * 50); p.setXYZ(i, p.getX(i) + (ihash(k, 1, seed) - 0.5) * a, p.getY(i) + (ihash(k, 2, seed) - 0.5) * a, p.getZ(i) + (ihash(k, 3, seed) - 0.5) * a); } g.computeVertexNormals(); }
// перенесено из раздела «В2: дороги, районы, города»
function canopyGeo(seed, pine, detail = 2) {
  if (pine) { const parts = []; for (let q = 0; q < 4; q++) { const c = new THREE.ConeGeometry(0.95 - q * 0.18, 1.1, 9, 2); c.translate(0, 0.9 + q * 0.62, 0); jitter(c, 0.07, seed + q); parts.push(c); } return mergeGeometries(parts); }
  const parts = []; for (let q = 0; q < 5; q++) { const g = new THREE.IcosahedronGeometry(0.62 + ihash(seed, q, 1) * 0.3, detail); const a = q / 5 * 6.28 + ihash(seed, q, 2), r = q ? 0.48 : 0; g.translate(Math.cos(a) * r, 1.55 + ihash(seed, q, 3) * 0.5 + (q ? 0 : 0.35), Math.sin(a) * r); jitter(g, 0.12, seed * 7 + q); parts.push(g); }
  const g = mergeGeometries(parts); const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * 0.9 + p.getZ(i) * 0.4, p.getY(i) * 0.9); return g; }

export { mat4, setCount, CTX_TEX, SHD, shadowsDirty, shadowTick, colOf, world, V, buildWorld, moodColor, recolor, updateTrees, lodTick, treesDirty, updateDeposits, depStatic, depAnim, fillBridges, updateBorder, boxGeo, MC, flag, ERA_WALL, ERA_ROOF, jitter };
