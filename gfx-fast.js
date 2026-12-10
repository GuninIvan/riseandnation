// Стратег Гейм · gfx-fast.js — Быстрая отрисовка: дым и значки (точки-картинки), пачки зданий, тревожные значки, отряды.
import './ground.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import * as THREE from 'three';
import { clamp, N, HALF, BUILD, ihash, lerp } from './data.js';
import { S } from './mapgen.js';
import { renderer, MOBILE, fx, camera, controls, M, MAT, hAt } from './gfx.js';
import { mat4, setCount, CTX_TEX, shadowsDirty, colOf, world, V, boxGeo } from './gfx-world.js';
import { MX, ICON } from './models.js';
import { available } from './core.js';
import { UNITS, ownerColor, tileOf } from './army.js';
import { JOB } from './finance.js';

// ======================= БЫСТРАЯ ОТРИСОВКА: дым, значки, здания, отряды =======================
// ----- дым и значки над повозками: одна пачка точек-картинок вместо сотни отдельных спрайтов -----
const BB_CELLS = 8, BB_CAP = 320, BB_K = 0.75, BB_ATTR = [['position', 3], ['psize', 1], ['alpha', 1], ['cell', 1]], _bbv = new THREE.Vector2();
const BBA = { t: null, cv: null, x: null, cell: {}, n: 0 };
function bbAtlas() { if (BBA.t) return BBA.t; const cv = document.createElement('canvas'); cv.width = cv.height = 64 * BB_CELLS; const x = cv.getContext('2d'); BBA.cv = cv; BBA.x = x;
  x.save(); x.translate(32, 32); x.scale(BB_K, BB_K); const gr = x.createRadialGradient(0, 0, 1, 0, 0, 31); gr.addColorStop(0, 'rgba(238,238,234,0.9)'); gr.addColorStop(0.5, 'rgba(222,222,216,0.42)'); gr.addColorStop(1, 'rgba(215,215,210,0)'); x.fillStyle = gr; x.fillRect(-32, -32, 64, 64); x.restore();
  BBA.cell.smoke = 0; BBA.n = 1; const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; CTX_TEX.push(t); return (BBA.t = t); }
function bbCell(r) { const C = BBA.cell; if (C[r] != null) return C[r]; bbAtlas(); const n = BBA.n; if (n >= BB_CELLS * BB_CELLS) return 0; BBA.n++; const x = BBA.x;
  x.save(); x.translate((n % BB_CELLS) * 64 + 32, Math.floor(n / BB_CELLS) * 64 + 32); x.scale(BB_K, BB_K); x.fillStyle = 'rgba(20,26,23,.85)'; x.beginPath(); x.arc(0, 0, 30, 0, Math.PI * 2); x.fill(); x.font = '38px serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(ICON[r] || '📦', 0, 3); x.restore();
  BBA.t.needsUpdate = true; return (C[r] = n); }
let BBM = null;
function bbWorld() { if (!BBM) { BBM = new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null }, scale: { value: 1 } }]), transparent: true, depthWrite: false, fog: true,
    vertexShader: `attribute float psize; attribute float alpha; attribute float cell; uniform float scale; varying float vA; varying vec2 vCell;
#include <common>
#include <fog_pars_vertex>
void main() { vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition; gl_PointSize = psize * scale / max(0.05, -mvPosition.z); vA = alpha; vCell = vec2(mod(cell, ${BB_CELLS}.0), floor(cell / ${BB_CELLS}.0));
#include <fog_vertex>
}`,
    fragmentShader: `uniform sampler2D map; varying float vA; varying vec2 vCell;
#include <common>
#include <fog_pars_fragment>
void main() { vec4 c = texture2D(map, vec2((vCell.x + gl_PointCoord.x) / ${BB_CELLS}.0, 1.0 - (vCell.y + gl_PointCoord.y) / ${BB_CELLS}.0)); c.a *= vA; if (c.a < 0.004) discard; gl_FragColor = c;
#include <tonemapping_fragment>
#include <colorspace_fragment>
#include <fog_fragment>
}` }); BBM.uniforms.map.value = bbAtlas(); }
  const g = new THREE.BufferGeometry(); for (const [k, w] of BB_ATTR) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(BB_CAP * w), w).setUsage(THREE.DynamicDrawUsage)); g.setDrawRange(0, 0);
  V.bb = new THREE.Points(g, BBM); V.bb.frustumCulled = false; V.bb.n = 0; fx.add(V.bb); }
function bbBegin() { if (V && V.bb) V.bb.n = 0; }
function bbPush(x, y, z, s, a, cell) { const b = V.bb; if (!b || b.n >= BB_CAP) return; const A = b.geometry.attributes, n = b.n++; A.position.array[n * 3] = x; A.position.array[n * 3 + 1] = y; A.position.array[n * 3 + 2] = z; A.psize.array[n] = s; A.alpha.array[n] = a; A.cell.array[n] = cell; }
function bbEnd() { const b = V && V.bb; if (!b) return; const n = b.n, A = b.geometry.attributes; b.geometry.setDrawRange(0, n);
  if (n) for (const [k, w] of BB_ATTR) { const at = A[k]; at.clearUpdateRanges(); at.addUpdateRange(0, n * w); at.needsUpdate = true; }
  BBM.uniforms.scale.value = camera.projectionMatrix.elements[5] * renderer.getDrawingBufferSize(_bbv).y / 2; }
// дым из труб и очагов: клубы поднимаются, сносятся ветром и тают
const SMK = { list: [], t: 0 };
function smokeTick(dt) { if (!S || !S.started) return;
  if (dt) { SMK.t += dt; const tg = controls.target, cap = MOBILE ? 40 : 100;
    if (SMK.t > 0.3) { SMK.t = 0; for (const L of [S.buildings, S.others]) for (const b of L) { const sm = b.mesh && b.mesh.userData.smoke; if (!sm || !b.done || !b.mesh.visible || SMK.list.length >= cap) continue; if (Math.abs(b.mesh.position.x - tg.x) > 40 || Math.abs(b.mesh.position.z - tg.z) > 40) continue;
      for (const pt of sm) { if (Math.random() > 0.3) continue; const p = new THREE.Vector3().copy(pt).applyMatrix4(b.mesh.matrixWorld); SMK.list.push({ x: p.x, y: p.y, z: p.z, life: 0, max: 2.6 + Math.random() * 2, vx: 0.14 + Math.random() * 0.1, vz: (Math.random() - 0.5) * 0.08 }); } } }
    for (let q = SMK.list.length - 1; q >= 0; q--) { const p = SMK.list[q]; p.life += dt; const f = p.life / p.max; if (f >= 1) { SMK.list[q] = SMK.list[SMK.list.length - 1]; SMK.list.pop(); continue; }
      p.y += dt * (0.5 - f * 0.2); p.x += dt * p.vx * (0.4 + f); p.z += dt * p.vz; } }
  for (const p of SMK.list) { const f = p.life / p.max; bbPush(p.x, p.y, p.z, (0.22 + f * 0.85) / BB_K, Math.min(1, f * 6) * (1 - f) * 0.5, 0); } }

// ----- здания: все готовые здания рисуются общими пачками по материалам (BatchedMesh) — десятки вызовов вместо тысяч -----
const PROTO = new Map();
function instProto(key, make) { let p = PROTO.get(key); if (!p) { p = make(); PROTO.set(key, p); }
  const g = new THREE.Group();
  for (const c of p.children) { if (c === p.userData.spin) { const s = c.clone(); g.add(s); g.userData.spin = s; continue; } if (!c.isMesh) continue;
    const m = new THREE.Mesh(c.geometry, c.material); m.position.copy(c.position); m.quaternion.copy(c.quaternion); m.scale.copy(c.scale); m.castShadow = c.castShadow; m.receiveShadow = c.receiveShadow; g.add(m); }
  if (p.userData.smoke) g.userData.smoke = p.userData.smoke; return g; }
const BAT_MAT = new Map(), BAT_VMAX = 65536, _I4 = new THREE.Matrix4(), _bm4 = new THREE.Matrix4();
// пачка начинается маленькой и растёт вдвое, когда места не хватает (память — по делу, а не с запасом на всю игру)
function batCap(n) { let c = 2048; while (c < n && c < BAT_VMAX) c *= 2; return c; }
const SPIN_M = { plank: MX.plank.clone(), timber: MAT.timber.clone() }, SCOUT_M = { timber: MAT.timber.clone(), gold: MAT.gold.clone() };
function batWorld() { V.bat = { pools: new Map(), groups: new Set(), root: new THREE.Group() }; world.add(V.bat.root);
  // пустые пачки двух основных видов: их программы для видеокарты соберутся сразу, а не на первом здании
  batNew(batPool(MAT.wall), 2048, 64); batNew(batPool(MAT.dark), 2048, 64); }
function batPool(mat) { const P = V.bat.pools; let p = P.get(mat); if (!p) { let c = BAT_MAT.get(mat); if (!c) { c = mat.clone(); BAT_MAT.set(mat, c); } p = { mat: c, list: [] }; P.set(mat, p); } return p; }
function batNew(p, cap, gmin) { const gcap = clamp(Math.max(cap >> 5, gmin), 64, 1024), bm = new THREE.BatchedMesh(gcap, cap, 0, p.mat); bm.perObjectFrustumCulled = false; bm.sortObjects = false; bm.frustumCulled = false; bm.castShadow = true; bm.receiveShadow = true; bm.userData = { used: 0, live: 0, liveN: 0, ents: [], cap, gcap }; V.bat.root.add(bm); p.list.push(bm); return bm; }
function batAdd(mat, geo) { const p = batPool(mat), nv = geo.attributes.position.count; if (nv > BAT_VMAX) return null;
  let bm = p.list.find((b) => b.userData.used + nv <= b.userData.cap && b._geometryCount < b.userData.gcap);
  if (!bm) { const old = p.list.find((b) => b.userData.live + nv <= BAT_VMAX * 0.75 && b.userData.liveN < 500); bm = old ? batPack(p, old, batCap((old.userData.live + nv) * 2), old.userData.liveN * 2 + 16) : batNew(p, batCap(nv * 2), 64); }
  const id = bm.addGeometry(geo), r = bm._reservedRanges[id], e = { bm, id, nv, dead: false }; batRange(bm, r); bm.userData.used += nv; bm.userData.live += nv; bm.userData.liveN++; bm.userData.ents.push(e); return e; }
// на видеокарту уходят только новые вершины, а не вся пачка
function batRange(bm, r) { const A = bm.geometry.attributes; for (const k in A) A[k].addUpdateRange(r.vertexStart * A[k].itemSize, r.vertexCount * A[k].itemSize); }
function batDel(e) { if (e.dead) return; e.dead = true; e.bm.setVisibleAt(e.id, false); e.bm.deleteGeometry(e.id); e.bm.userData.live -= e.nv; e.bm.userData.liveN--; }
// пачка заполнилась «мёртвыми» местами от снесённых и перестроенных зданий — переливаем живые в новую
function batPack(p, old, cap, gmin) { const nb = batNew(p, cap, gmin), A = old.geometry.attributes;
  for (const e of old.userData.ents) { if (e.dead) continue; const r = old._reservedRanges[e.id], s = r.vertexStart, c = r.vertexCount, g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(A.position.array.slice(s * 3, (s + c) * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(A.normal.array.slice(s * 3, (s + c) * 3), 3)); g.setAttribute('uv', new THREE.BufferAttribute(A.uv.array.slice(s * 2, (s + c) * 2), 2));
    const vis = old._visibility[e.id]; old.getMatrixAt(e.id, _bm4); const id = nb.addGeometry(g); nb.setMatrixAt(id, _bm4); nb.setVisibleAt(id, vis); e.bm = nb; e.id = id; nb.userData.used += c; nb.userData.live += c; nb.userData.liveN++; nb.userData.ents.push(e); }
  p.list.splice(p.list.indexOf(old), 1); V.bat.root.remove(old); old.dispose(); return nb; }
// забираем детали здания в пачки; в группе остаются только крутящиеся крылья мельницы
function batAbsorb(g) { const ud = g.userData; if (!ud.bat) ud.bat = [];
  for (const c of g.children.slice()) { if (!c.isMesh || c === ud.spin) continue;
    let geo = c.geometry; c.updateMatrix(); const ident = c.matrix.equals(_I4), keys = Object.keys(geo.attributes);
    if (geo.index || !ident || keys.length !== 3 || !geo.attributes.normal || !geo.attributes.uv) { geo = geo.index ? geo.toNonIndexed() : geo.clone(); for (const n of Object.keys(geo.attributes)) if (n !== 'position' && n !== 'normal' && n !== 'uv') geo.deleteAttribute(n); if (!ident) geo.applyMatrix4(c.matrix); }
    if (!geo.attributes.normal || !geo.attributes.uv) continue;
    let e = null; try { e = batAdd(c.material, geo); } catch (err) { e = null; } if (!e) continue; ud.bat.push(e); g.remove(c); }
  ud.batN = g.children.length; ud.bk = null; ud.batVis = null; V.bat.groups.add(g); }
// каждый кадр: новые здания — в пачки, снесённые — из пачек, сдвиг/рост/видимость — в пачки
function batSync() { const B = V.bat, bld = V.bld;
  for (const g of bld.children) if (!g.userData.bat) { batAbsorb(g); shadowsDirty(true); }
  for (const g of B.groups) { const ud = g.userData;
    if (g.parent !== bld) { for (const e of ud.bat) batDel(e); ud.bat = []; B.groups.delete(g); shadowsDirty(true); continue; }
    if (g.children.length !== ud.batN) { batAbsorb(g); shadowsDirty(true); }
    const p = g.position, s = g.scale, k = ud.bk;
    if (!k || k[0] !== p.x || k[1] !== p.y || k[2] !== p.z || k[3] !== s.x || k[4] !== s.y || k[5] !== g.rotation.y) { const first = !k; ud.bk = [p.x, p.y, p.z, s.x, s.y, g.rotation.y]; g.updateMatrix(); for (const e of ud.bat) e.bm.setMatrixAt(e.id, g.matrix); shadowsDirty(first); }
    if (g.visible !== ud.batVis) { ud.batVis = g.visible; for (const e of ud.bat) e.bm.setVisibleAt(e.id, g.visible); shadowsDirty(true); } } }

// ----- тревожные значки над зданиями: все одной пачкой -----
function alarmsTick() { for (const b of S.buildings) { if (!b.mesh || b.type === 'ruin') { b._alarm = false; b._idle = false; continue; } const d = BUILD[b.type];
    const idle = !!(b.done && d && d.res && b.w > 0 && d.res !== 'clay' && d.res !== 'fert' && available(d.res, b.tiles) < 0.5); b._idle = idle;
    b._alarm = !!((b.done && b.farHome && JOB[b.type]) || (d && d.recipe && b.done && (b.missing || b.w === 0 || !b.conn)) || idle || (b.done && d && (d.res || d.out) && (b.w === 0 || !b.conn)) || (b.done && d && d.dist && b.badT > 5)); } }
function drawAlarms(now) { const m = V.alarms, a = m.instanceMatrix.array, y0 = 2.2 + Math.sin(now * 3) * 0.1; let n = 0;
  for (const b of S.buildings) { if (!b._alarm || !b.mesh || n >= 512) continue; const g = b.mesh, s = g.scale.x; mat4(a, n * 16, g.position.x, g.position.y + y0 * g.scale.y, g.position.z, s, s, s, g.rotation.y + now); n++; }
  setCount(m, n, false, true); }

// ----- отряды: все фигурки всех отрядов — общими пачками (по одному вызову на вид детали) -----
const UGEO = {}, UMAT = { col: new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.85 }), skin: M(0xe8c9a6), timber: MAT.timber.clone(), dark: MAT.dark.clone(), horse: MAT.deer.clone(), field: MAT.field.clone(),
  hp: new THREE.MeshBasicMaterial({ color: 0xffffff }), sel: new THREE.MeshBasicMaterial({ color: 0xe2b54e, side: THREE.DoubleSide }), blob: null };
function blobTex() { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'), gr = x.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(0,0,0,0.5)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.28)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; CTX_TEX.push(t); return t; }
function unitGfx() { if (!UGEO.box) { UGEO.box = boxGeo(1, 1, 1); UGEO.body = new THREE.CylinderGeometry(0.1, 0.13, 0.42, 6); UGEO.head = new THREE.SphereGeometry(0.09, 6, 4); UGEO.hp = new THREE.BoxGeometry(0.9, 0.07, 0.07); UGEO.sel = new THREE.RingGeometry(0.6, 0.72, 24); UGEO.blob = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    UMAT.blob = new THREE.MeshBasicMaterial({ map: blobTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); }
  const mk = (geo, mat, cap, col) => { const m = new THREE.InstancedMesh(geo, mat, cap); m.frustumCulled = false; m.receiveShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (col) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage); setCount(m, 0, false, true); world.add(m); return { m, n: 0, cap, col }; };
  V.up = { body: mk(UGEO.body, UMAT.col, 900, true), head: mk(UGEO.head, UMAT.skin, 900), timber: mk(UGEO.box, UMAT.timber, 900), dark: mk(UGEO.box, UMAT.dark, 900), col: mk(UGEO.box, UMAT.col, 600, true), horse: mk(UGEO.box, UMAT.horse, 900), field: mk(UGEO.box, UMAT.field, 300),
    hp: mk(UGEO.hp, UMAT.hp, 300, true), sel: mk(UGEO.sel, UMAT.sel, 300), blob: mk(UGEO.blob, UMAT.blob, 320) }; }
const UNIT_PARTS = {}, _ub = new THREE.Matrix4(), _ul = new THREE.Matrix4(), _um = new THREE.Matrix4(), UHP_OWN = new THREE.Color(0x9fd18b), UHP_FOE = new THREE.Color(0xf08a72);
// детали отряда в его собственных координатах: те же размеры и места, что были у отдельных мешей
function unitParts(t) { if (UNIT_PARTS[t]) return UNIT_PARTS[t]; const P = [], e = new THREE.Euler(), q = new THREE.Quaternion();
  const bx = (kind, w, h, d, x, y, z, rx = 0) => P.push([kind, new THREE.Matrix4().compose(new THREE.Vector3(x, y + h / 2, z), q.setFromEuler(e.set(rx, 0, 0)), new THREE.Vector3(w, h, d))]);
  if (t === 'wagon') { bx('timber', 0.9, 0.35, 0.55, 0, 0.15, 0); bx('field', 0.7, 0.3, 0.45, 0, 0.5, 0); }
  else if (t === 'catapult') { bx('timber', 0.9, 0.2, 0.6, 0, 0.1, 0); P.push(['timber', new THREE.Matrix4().compose(new THREE.Vector3(0, 0.75, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.6, 0, 0)), new THREE.Vector3(0.08, 0.9, 0.08))]); bx('col', 0.2, 0.2, 0.2, 0, 0.3, 0.5); }
  else { const cav = t === 'cavalry' || t === 'knights', y = cav ? 0.28 : 0;
    for (let k = 0; k < 3; k++) { const x = (k - 1) * 0.32, z = (k % 2) * 0.25; if (cav) bx('horse', 0.22, 0.28, 0.55, x, 0, z);
      P.push(['body', new THREE.Matrix4().makeTranslation(x, y + 0.21, z)]); P.push(['head', new THREE.Matrix4().makeTranslation(x, y + 0.5, z)]);
      if (t === 'archers') bx('timber', 0.03, 0.4, 0.03, x + 0.12, y + 0.2, z); else bx('dark', 0.03, 0.7, 0.03, x + 0.12, y + 0.15, z); }
    bx('timber', 0.03, 1.1, 0.03, 0.5, 0, 0); bx('col', 0.32, 0.22, 0.02, 0.67, 0.85, 0); }
  return (UNIT_PARTS[t] = P); }
// Прохожие: на каждой работающей постройке с дорогой до склада один-два работника ходят по этой дороге туда и обратно,
// по правой стороне. Рисуются теми же пачками, что фигурки отрядов (U.body, U.head) — без новых вызовов отрисовки.
const WALK_COL = [0x7a5a3a, 0x4e6b3a, 0x8a3a2e, 0x3e5a80, 0x6a6a5a, 0xa08850, 0x5a4a6a].map((c) => new THREE.Color(c));
function walkersDraw(U, put) { const t = V.wt || 0, cap = MOBILE ? 40 : 90; let n = 0;
  for (const b of S.buildings) { if (n >= cap) break;
    if (b.type === 'ruin' || !b.done || !b.w || !b.conn || b._idle || b.missing || !b.path || b.path.length < 3) continue;
    const P = b.path, L = P.length - 1, cnt = b.w >= 6 ? 2 : 1;
    for (let q = 0; q < cnt && n < cap; q++, n++) {
      const u = (t * 0.42 / L + ihash(b.id, q, 21)) % 1, go = u < 0.5, f = (go ? u * 2 : 2 - u * 2) * L, seg = Math.min(L - 1, Math.floor(f)), fr = f - seg;
      const ka = P[seg], kb = P[seg + 1], ai = ka % N, aj = (ka / N) | 0, bi = kb % N, bj = (kb / N) | 0;
      let dx = bi - ai, dz = bj - aj; if (!go) { dx = -dx; dz = -dz; } const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
      const side = 0.24 + ihash(b.id, q, 22) * 0.1, x = lerp(ai, bi, fr) - HALF + 0.5 - dz * side, z = lerp(aj, bj, fr) - HALF + 0.5 + dx * side;
      const kk = fr < 0.5 ? ka : kb, y = hAt(kk) + (S.road[kk] ? 0.08 : 0) + Math.abs(Math.sin(t * 9 + b.id * 1.7 + q * 2.1)) * 0.035;
      _ub.makeRotationY(Math.atan2(dx, dz)); _ub.setPosition(x, y + 0.26, z); _ul.makeScale(1.05, 1.25, 1.05);
      put(U.body, _um.multiplyMatrices(_ub, _ul), WALK_COL[(b.id * 3 + q) % WALK_COL.length]);
      _ub.setPosition(x, y + 0.6, z); _ul.makeScale(1.25, 1.25, 1.25); put(U.head, _um.multiplyMatrices(_ub, _ul)); } } }
function unitsDraw(dt, now) { const U = V.up; if (!U) return; for (const k in U) U[k].n = 0; if (!V.umesh) V.umesh = new Map(); const st = V.umesh, seen = new Set();
  const put = (p, m, c) => { if (p.n >= p.cap) return; m.toArray(p.m.instanceMatrix.array, p.n * 16); if (c && p.col) c.toArray(p.m.instanceColor.array, p.n * 3); p.n++; };
  for (const u of S.units) { const k = tileOf(u); if (!(u.owner === 0 || S.explored[k])) continue; seen.add(u.id); let r = st.get(u.id); if (!r) { r = { x: 0, y: 0, z: 0, ry: 0, placed: false }; st.set(u.id, r); }
    const tx = u.x - HALF + 0.5, ty = hAt(k) + (S.road[k] ? 0.08 : 0), tz = u.z - HALF + 0.5;
    if (u.mirror && r.placed) { const ddx = tx - r.x, ddz = tz - r.z; if (ddx * ddx + ddz * ddz > 0.0004) r.ry = Math.atan2(ddx, ddz); const f = Math.min(1, dt * 6); r.x += (tx - r.x) * f; r.y += (ty - r.y) * f; r.z += (tz - r.z) * f; }
    else { r.x = tx; r.y = ty; r.z = tz; r.placed = true; }
    if (u.path && u.path[u.pi + 1] != null) { const nk = u.path[u.pi + 1]; r.ry = Math.atan2((nk % N) - u.x, ((nk / N) | 0) - u.z); }
    const oc = colOf(ownerColor(u.owner)), bob = u.fighting ? Math.abs(Math.sin(now * 12 + u.id)) * 0.15 : 0;
    _ub.makeRotationY(r.ry).setPosition(r.x, r.y + bob, r.z);
    for (const [kind, L] of unitParts(u.type)) put(U[kind], _um.multiplyMatrices(_ub, L), oc);
    _ub.makeRotationY(r.ry).setPosition(r.x, r.y, r.z);
    _ul.makeScale(Math.max(0.01, u.hp / UNITS[u.type].hp), 1, 1).setPosition(0, 1.25, 0); put(U.hp, _um.multiplyMatrices(_ub, _ul), u.owner ? UHP_FOE : UHP_OWN);
    if (S.selUnits.includes(u.id)) { _ul.makeRotationX(-Math.PI / 2).setPosition(0, 0.05, 0); put(U.sel, _um.multiplyMatrices(_ub, _ul)); }
    if (U.blob.n < U.blob.cap) { mat4(U.blob.m.instanceMatrix.array, U.blob.n * 16, r.x, r.y + 0.05, r.z, 1.5, 1, 1.5, 0); U.blob.n++; } }
  if (V.scout && V.scout.visible && U.blob.n < U.blob.cap) { const p = V.scout.position; mat4(U.blob.m.instanceMatrix.array, U.blob.n * 16, p.x, p.y + 0.05, p.z, 0.8, 1, 0.8, 0); U.blob.n++; }
  for (const id of st.keys()) if (!seen.has(id)) st.delete(id);
  walkersDraw(U, put);
  for (const k in U) setCount(U[k].m, U[k].n, U[k].col, true); }

export { BB_K, bbCell, bbWorld, bbBegin, bbPush, bbEnd, SMK, smokeTick, PROTO, instProto, SPIN_M, SCOUT_M, batWorld, batSync, alarmsTick, drawAlarms, unitGfx, unitsDraw };
