// Стратег Гейм · models.js — Модели зданий из деталей: kit(), дома, хижины, мелочи; makeBuilding / makeDistrict.
import './gfx-terrain.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import * as THREE from 'three';
import { ihash } from './data.js';
import { TM, M, MAT } from './gfx.js';
import { boxGeo, MC, flag, ERA_WALL, ERA_ROOF } from './gfx-world.js';
import { instProto, SPIN_M } from './gfx-fast.js';

// ======================= НАБОР ДЕТАЛЕЙ ДЛЯ ЗДАНИЙ =======================
// Детали одного здания сливаются в несколько мешей — по одному на материал, чтобы не плодить вызовов отрисовки.
const _km = new THREE.Matrix4(), _kq = new THREE.Quaternion(), _ke = new THREE.Euler(), _kv = new THREE.Vector3(), _ks = new THREE.Vector3();
const MX = { door: TM('wood', { color: 0x6a4a32, roughness: 0.85 }), win: M(0x26323a, { roughness: 0.25, metalness: 0.2 }), hay: TM('thatch', { color: 0xf0dc90 }), cow: M(0x7a4b2a), cowW: M(0xe8e2d4),
  wool: M(0xe9e4d8, { roughness: 1 }), plank: TM('wood', { color: 0xd9b88a }), barn: TM('wood', { color: 0xa0583c }), soil: TM('dirt', { color: 0x9a7f62 }), brick: M(0xa5583a), ember: M(0xff7a2a, { emissive: 0xff5a10, emissiveIntensity: 1.4 }),
  pot: M(0xb86a45), iron: M(0x5a5f66, { metalness: 0.6, roughness: 0.45 }), vine: TM('leaves', { color: 0x9cc07a }), water: M(0x2a4a55, { roughness: 0.15 }), paving: TM('stonewall', { color: 0xc8c0b0 }),
  grape: M(0x5a2a5a), cloth: [M(0xb8402e), M(0x3e6bb0), M(0xd8a83c), M(0x4e8a4a), M(0xe9e2cf)], hide: M(0x9a6a40), berry: MAT.berry, leaf: MAT.leaf };
function triGeo(w, rh) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-w / 2, 0, 0, w / 2, 0, 0, 0, rh, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([-w * 0.45, 0, w * 0.45, 0, 0, rh * 0.9], 2)); return g; }
const _kn3 = new THREE.Matrix3(), _kn = new THREE.Vector3(), KTPL = new Map(), BOX1 = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
function ktpl(key, make) { let g = KTPL.get(key); if (!g) { g = make(); KTPL.set(key, g); } return g; }
function kgrow(a, add) { if ((a.c + add) * 3 <= a.p.length) return; let cap = a.p.length / 3; while (cap < a.c + add) cap *= 2; const p = new Float32Array(cap * 3), n = new Float32Array(cap * 3), u = new Float32Array(cap * 2); p.set(a.p); n.set(a.n); u.set(a.u); a.p = p; a.n = n; a.u = u; }
// любая геометрия (с индексом или без) — в массив материала, с поворотом и сдвигом m
function kput(a, geo, m) { const P = geo.attributes.position, Nn = geo.attributes.normal, U = geo.attributes.uv, I = geo.index, cnt = I ? I.count : P.count, e = m.elements; kgrow(a, cnt); _kn3.getNormalMatrix(m);
  for (let q = 0; q < cnt; q++) { const v = I ? I.getX(q) : q, x = P.getX(v), y = P.getY(v), z = P.getZ(v), o = a.c * 3, ou = a.c * 2;
    a.p[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; a.p[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; a.p[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    _kn.set(Nn.getX(v), Nn.getY(v), Nn.getZ(v)).applyMatrix3(_kn3).normalize(); a.n[o] = _kn.x; a.n[o + 1] = _kn.y; a.n[o + 2] = _kn.z; a.u[ou] = U ? U.getX(v) : 0; a.u[ou + 1] = U ? U.getY(v) : 0; a.c++; } }
// брусок w×h×d — самая частая деталь: те же вершины и развёртка, что у boxGeo, но без создания геометрии
function kbox(a, w, h, d, m) { kgrow(a, 36); _kn3.getNormalMatrix(m); const e = m.elements, P = BOX1.attributes.position.array, Nn = BOX1.attributes.normal.array;
  for (let q = 0; q < 36; q++) { const x = P[q * 3] * w, y = P[q * 3 + 1] * h, z = P[q * 3 + 2] * d, nx = Nn[q * 3], ny = Nn[q * 3 + 1], nz = Nn[q * 3 + 2], o = a.c * 3, ou = a.c * 2;
    a.u[ou] = (Math.abs(nx) > 0.5 ? z : x) * 0.9; a.u[ou + 1] = (Math.abs(ny) > 0.5 ? z : y) * 0.9;
    a.p[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; a.p[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; a.p[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    _kn.set(nx, ny, nz).applyMatrix3(_kn3).normalize(); a.n[o] = _kn.x; a.n[o + 1] = _kn.y; a.n[o + 2] = _kn.z; a.c++; } }
function kit() { const parts = new Map(), stack = []; let T = new THREE.Matrix4();
  const acc = (mat) => { let a = parts.get(mat); if (!a) { a = { p: new Float32Array(3 * 256), n: new Float32Array(3 * 256), u: new Float32Array(2 * 256), c: 0 }; parts.set(mat, a); } return a; };
  const place = (x, y, z, ry, rx, rz, sx, sy, sz) => { _ke.set(rx, ry, rz); _kq.setFromEuler(_ke); return _km.compose(_kv.set(x, y, z), _kq, _ks.set(sx, sy, sz)).premultiply(T); };
  const K = { smoke: [],
    push(x = 0, y = 0, z = 0, ry = 0, s = 1) { stack.push(T); _ke.set(0, ry, 0); T = T.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(_ke), new THREE.Vector3(s, s, s))); return K; },
    pop() { T = stack.pop(); return K; },
    at(x, y, z) { return new THREE.Vector3(x, y, z).applyMatrix4(T); },
    add(geo, mat, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) { kput(acc(mat), geo, place(x, y, z, ry, rx, rz, sx, sy, sz)); return K; },
    box(w, h, d, mat, x = 0, y = 0, z = 0, ry = 0) { kbox(acc(mat), w, h, d, place(x, y + h / 2, z, ry, 0, 0, 1, 1, 1)); return K; },
    cyl(rt, rb, h, seg, mat, x = 0, y = 0, z = 0) { return K.add(ktpl('c' + rt + '|' + rb + '|' + h + '|' + seg, () => new THREE.CylinderGeometry(rt, rb, h, seg)), mat, x, y + h / 2, z); },
    cone(r, h, seg, mat, x = 0, y = 0, z = 0, ry = 0) { return K.add(ktpl('o' + r + '|' + h + '|' + seg, () => new THREE.ConeGeometry(r, h, seg)), mat, x, y + h / 2, z, ry); },
    build(g, cast = true) { for (const [mat, a] of parts) { if (!a.c) continue; const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(a.p.slice(0, a.c * 3), 3)); geo.setAttribute('normal', new THREE.BufferAttribute(a.n.slice(0, a.c * 3), 3)); geo.setAttribute('uv', new THREE.BufferAttribute(a.u.slice(0, a.c * 2), 2));
        const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; g.add(m); }
      parts.clear(); if (K.smoke.length) g.userData.smoke = K.smoke.slice(); return g; } };
  return K; }
// дом: стены w×d (конёк вдоль z), высота h, крыша rh; дверь на +x, окна по длинным сторонам
function house(K, o) { const w = o.w, d = o.d, h = o.h, rh = o.rh ?? w * 0.45, wall = o.wall || MAT.wall, roofM = o.roof || MAT.terra, ov = o.ov ?? 0.06, t = 0.045, dz = o.doorZ ?? 0;
  K.push(o.x || 0, o.y || 0, o.z || 0, o.ry || 0, o.s || 1);
  if (o.base !== false) K.box(w + 0.05, 0.08, d + 0.05, o.base || MAT.stone, 0, -0.03, 0);
  if (!o.roofOnly) K.box(w, h, d, wall); K.add(triGeo(w, rh), wall, 0, h, d / 2); K.add(triGeo(w, rh), wall, 0, h, -d / 2, Math.PI);
  const s = w / 2 + ov, L = Math.hypot(s, rh) + 0.03, a = Math.atan2(rh, s);
  K.add(boxGeo(L, t, d + ov * 2), roofM, s / 2, h + rh / 2 + t * 0.55, 0, 0, 0, -a); K.add(boxGeo(L, t, d + ov * 2), roofM, -s / 2, h + rh / 2 + t * 0.55, 0, 0, 0, a);
  K.box(0.05, 0.05, d + ov * 2 + 0.02, MAT.timber, 0, h + rh, 0);
  if (o.roofOnly) { K.pop(); return; }
  const dh = Math.min(0.26, h * 0.62), dw = Math.min(0.15, d * 0.22); K.box(0.025, dh, dw, MX.door, w / 2 + 0.008, 0, dz);
  const nw = Math.max(1, Math.round(d / 0.3)), two = o.floors === 2;
  for (const sd of [-1, 1]) for (let q = 0; q < nw; q++) { const z = -d / 2 + d * (q + 0.5) / nw; for (const fy of two ? [0.27, 0.68] : [0.52]) { if (sd === 1 && fy < 0.6 && Math.abs(z - dz) < dw * 0.9) continue; K.box(0.02, 0.1, 0.085, MX.win, sd * (w / 2 + 0.006), h * fy, z); } }
  K.box(0.085, 0.1, 0.02, MX.win, 0, h + rh * 0.22, d / 2 + 0.006);
  if (o.frame) { for (const sd of [-1, 1]) { for (let q = 0; q <= 2; q++) K.box(0.03, h, 0.03, MAT.timber, sd * (w / 2 + 0.012), 0, -d / 2 + d * q / 2); K.box(0.032, 0.03, d + 0.02, MAT.timber, sd * (w / 2 + 0.012), h * 0.5, 0); }
    for (const sd of [-1, 1]) { K.box(w + 0.02, 0.03, 0.03, MAT.timber, 0, h * 0.5, sd * (d / 2 + 0.012)); K.box(w + 0.02, 0.03, 0.03, MAT.timber, 0, h - 0.03, sd * (d / 2 + 0.012)); } }
  if (o.chimney) { K.box(0.11, rh + 0.22, 0.11, MAT.stone, -w * 0.2, h + rh * 0.1, d * 0.28); K.smoke.push(K.at(-w * 0.2, h + rh * 1.1 + 0.26, d * 0.28)); }
  K.pop(); }
function hut(K, o) { const r = o.r || 0.24, h = o.h || 0.24, rh = o.rh || 0.34; K.push(o.x || 0, o.y || 0, o.z || 0, o.ry || 0, o.s || 1);
  K.cyl(r, r * 1.05, h, 10, o.wall || MAT.timber); K.add(new THREE.ConeGeometry(r * 1.42, rh, 10), o.roof || MAT.thatch, 0, h + rh / 2 - 0.035); K.box(0.03, h * 0.78, 0.1, MX.door, r * 0.97, 0, 0); K.pop(); }
function fence(K, pts, closed, hgt = 0.2, mat = MAT.timber) { const P = closed ? [...pts, pts[0]] : pts;
  for (let q = 0; q < P.length - 1; q++) { const [x1, z1] = P[q], [x2, z2] = P[q + 1], len = Math.hypot(x2 - x1, z2 - z1), n = Math.max(1, Math.round(len / 0.32)), ang = Math.atan2(z2 - z1, x2 - x1);
    for (let s = 0; s < n; s++) { const t = s / n; K.box(0.03, hgt, 0.03, mat, x1 + (x2 - x1) * t, 0, z1 + (z2 - z1) * t); }
    for (const yy of [hgt * 0.42, hgt * 0.82]) K.add(boxGeo(len, 0.022, 0.018), mat, (x1 + x2) / 2, yy, (z1 + z2) / 2, -ang); }
  if (!closed) { const [x, z] = P[P.length - 1]; K.box(0.03, hgt, 0.03, mat, x, 0, z); } }
function palisade(K, r, n, gap = 0) { for (let q = 0; q < n; q++) { const a = q / n * Math.PI * 2; if (gap && Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2))) < gap) continue; const x = Math.cos(a) * r, z = Math.sin(a) * r, hh = 0.36 + ihash(q, n, 4) * 0.08;
  K.cyl(0.045, 0.05, hh, 6, MAT.bark, x, 0, z); K.cone(0.045, 0.08, 6, MAT.timber, x, hh, z); } }
function logs(K, x, z, n = 6, len = 0.5, r = 0.05, ry = 0) { K.push(x, 0, z, ry); let q = 0; for (let row = 0; q < n; row++) for (let c = 0; c < 3 - row && q < n; c++, q++) K.add(new THREE.CylinderGeometry(r, r, len, 7), MAT.bark, (c - (2 - row) / 2) * r * 2.05, r + row * r * 1.72, 0, 0, Math.PI / 2, 0); K.pop(); }
function hay(K, x, z, s = 1) { K.cyl(0.12 * s, 0.14 * s, 0.14 * s, 9, MX.hay, x, 0, z); K.cone(0.13 * s, 0.11 * s, 9, MX.hay, x, 0.14 * s, z); }
function barrel(K, x, z, y = 0) { K.cyl(0.05, 0.055, 0.13, 8, MAT.timber, x, y, z); }
function crate(K, x, z, ry = 0, y = 0) { K.box(0.12, 0.11, 0.12, MX.plank, x, y, z, ry); }
function sack(K, x, z) { K.add(new THREE.SphereGeometry(0.06, 7, 5), MX.hay, x, 0.045, z, 0, 0, 0, 1, 0.8, 1); }
function animal(K, x, z, ry, sheep) { K.push(x, 0, z, ry);
  if (sheep) { K.add(new THREE.IcosahedronGeometry(0.085, 1), MX.wool, 0, 0.13, 0, 0, 0, 0, 1.3, 0.9, 1); K.box(0.06, 0.07, 0.065, MAT.dark, 0.13, 0.1, 0); for (const [lx, lz] of [[-0.06, -0.04], [0.06, -0.04], [-0.06, 0.04], [0.06, 0.04]]) K.box(0.02, 0.07, 0.02, MAT.dark, lx, 0, lz); }
  else { K.box(0.27, 0.12, 0.12, MX.cow, 0, 0.09, 0); K.box(0.1, 0.06, 0.13, MX.cowW, -0.02, 0.15, 0); K.box(0.09, 0.08, 0.08, MX.cow, 0.17, 0.14, 0); for (const [lx, lz] of [[-0.09, -0.04], [0.09, -0.04], [-0.09, 0.04], [0.09, 0.04]]) K.box(0.026, 0.09, 0.026, MX.cow, lx, 0, lz); }
  K.pop(); }
function bushK(K, x, z, s = 1, berries = false) { for (let q = 0; q < 3; q++) K.add(new THREE.IcosahedronGeometry(0.09 * s, 1), MX.leaf, x + Math.cos(q * 2.1) * 0.06 * s, 0.08 * s, z + Math.sin(q * 2.1) * 0.06 * s);
  if (berries) for (let q = 0; q < 5; q++) K.add(new THREE.IcosahedronGeometry(0.018, 0), MX.berry, x + Math.cos(q * 1.3) * 0.1 * s, 0.1 * s + (q % 2) * 0.04, z + Math.sin(q * 1.3) * 0.1 * s); }
function column(K, x, z, h, r = 0.06, y = 0) { K.box(r * 2.6, 0.04, r * 2.6, MAT.white, x, y, z); K.cyl(r * 0.9, r, h, 10, MAT.white, x, y + 0.04, z); K.box(r * 2.5, 0.04, r * 2.5, MAT.white, x, y + 0.04 + h, z); }
function tower(K, x, z, w, h, roofM = MAT.slate, y = 0) { K.box(w, h, w, MAT.stone, x, y, z); for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]) K.box(w * 0.2, w * 0.2, w * 0.2, MAT.stone, x + dx * w * 0.4, y + h, z + dz * w * 0.4);
  K.add(new THREE.ConeGeometry(w * 0.62, w * 0.9, 4), roofM, x, y + h + w * 0.2 + w * 0.45, z, Math.PI / 4); K.box(0.02, 0.12, 0.08, MX.win, x + w / 2 + 0.006, y + h * 0.7, z); }
function stall(K, x, z, ry, col) { K.push(x, 0, z, ry); for (const [dx, dz] of [[-0.24, -0.16], [0.24, -0.16], [-0.24, 0.16], [0.24, 0.16]]) K.box(0.03, 0.36, 0.03, MAT.timber, dx, 0, dz);
  K.box(0.5, 0.12, 0.3, MX.plank, 0, 0, 0.02); K.add(boxGeo(0.6, 0.02, 0.42), col, 0, 0.4, 0, 0, 0.18, 0); crate(K, 0.12, -0.05, 0.3, 0.12); sack(K, -0.12, 0.05); K.pop(); }
function mine(K, oreM) { K.add(new THREE.DodecahedronGeometry(0.42, 1), MAT.rock, -0.12, 0.14, -0.12, 0.5, 0, 0, 1.25, 0.75, 1.05); K.box(0.24, 0.27, 0.1, MAT.dark, 0.06, 0, 0.18);
  for (const dx of [-0.14, 0.14]) K.box(0.045, 0.3, 0.045, MAT.timber, 0.06 + dx, 0, 0.24); K.box(0.34, 0.05, 0.06, MAT.timber, 0.06, 0.3, 0.24);
  for (const dx of [-0.05, 0.05]) K.box(0.015, 0.012, 0.5, MX.iron, 0.06 + dx, 0, 0.5); K.box(0.16, 0.08, 0.12, MAT.timber, 0.06, 0.03, 0.55); K.add(new THREE.DodecahedronGeometry(0.06, 0), oreM, 0.06, 0.13, 0.55); K.add(new THREE.DodecahedronGeometry(0.09, 0), oreM, 0.36, 0.05, 0.3); K.add(new THREE.DodecahedronGeometry(0.07, 0), oreM, 0.42, 0.04, 0.16); }
const ALARM_GEO = new THREE.OctahedronGeometry(0.13, 0);

function makeDistrict(type, lvl, era = 0) { return instProto('d' + type + '|' + lvl + '|' + era, () => makeDistrict0(type, lvl, era)); }
function makeDistrict0(type, lvl, era) {
  const g = new THREE.Group(), K = kit(), R = (a, b, c) => ihash(a + lvl * 7, b + era * 13, c);
  const slots = [[-0.95, -0.95], [0.95, 0.95], [0.95, -0.95], [-0.95, 0.95], [0, 0], [0, -0.95], [0, 0.95], [-0.95, 0], [0.95, 0]];
  if (type === 'res') { const n = [0, 3, 6, 9][lvl], hh = [0, 0.42, 0.52, 0.8][lvl], two = lvl === 3;
    for (let q = 0; q < n; q++) { const [x, z] = slots[q], w = 0.6 + R(q, 1, 3) * 0.12, d = 0.78 + R(q, 2, 3) * 0.12;
      house(K, { x: x + (R(q, 3, 3) - 0.5) * 0.12, z: z + (R(q, 4, 3) - 0.5) * 0.12, ry: (q % 2) * Math.PI / 2 + (R(q, 5, 3) < 0.5 ? Math.PI : 0), w, d, h: hh * (0.92 + R(q, 6, 3) * 0.16), rh: w * (era === 1 ? 0.36 : 0.5), wall: ERA_WALL[era], roof: ERA_ROOF[era][lvl - 1], frame: era === 2, floors: two ? 2 : 1, chimney: q % 2 === 0, base: era ? MAT.stone : false }); }
    if (lvl < 3) { for (let q = n; q < Math.min(9, n + 3); q++) { const [x, z] = slots[q]; if (R(q, 7, 3) < 0.55) { K.box(0.62, 0.03, 0.5, MX.soil, x, 0, z); for (let r = 0; r < 3; r++) K.box(0.56, 0.05, 0.06, MX.leaf, x, 0.03, z - 0.16 + r * 0.16); fence(K, [[x - 0.34, z - 0.29], [x + 0.34, z - 0.29], [x + 0.34, z + 0.29], [x - 0.34, z + 0.29]], true, 0.14); } else { barrel(K, x - 0.1, z); barrel(K, x + 0.04, z + 0.08); crate(K, x + 0.12, z - 0.1, 0.4); } } } }
  if (type === 'agri') { for (let q = 0; q < 6; q++) K.box(2.6, 0.08, 0.2, MAT.crop, 0, -0.02, -1.2 + q * 0.3);
    for (let q = 0; q < lvl; q++) { house(K, { x: -0.95 + q * 0.95, z: 0.95, w: 0.6, d: 0.75, h: 0.42, rh: 0.34, wall: MX.barn, roof: MAT.thatch, ry: Math.PI / 2 }); hay(K, -0.55 + q * 0.95, 0.75); }
    fence(K, [[-1.42, 0.45], [1.42, 0.45]], false, 0.16); }
  if (type === 'craft') { for (let q = 0; q < lvl * 2; q++) { const [x, z] = slots[q]; house(K, { x, z, ry: (q % 2) * Math.PI / 2, w: 0.6, d: 0.8, h: 0.46, rh: 0.3, wall: era === 2 ? MAT.wall : MAT.stone, roof: era ? MAT.slate : MAT.thatch, frame: era === 2, chimney: true }); }
    logs(K, 0.2, 0.35, 5, 0.45, 0.045, 0.6); crate(K, -0.3, 0.25, 0.2); crate(K, -0.45, 0.4, 0.9); K.box(0.14, 0.08, 0.07, MX.iron, 0.35, 0.06, -0.2); K.box(0.06, 0.06, 0.06, MAT.stone, 0.35, 0, -0.2); }
  if (type === 'market') { K.box(2.9, 0.05, 2.9, MX.paving, 0, -0.02, 0); K.cyl(0.16, 0.18, 0.16, 12, MAT.stone, 0, 0.03, 0); K.cyl(0.13, 0.13, 0.02, 12, MX.water, 0, 0.17, 0);
    for (let q = 0; q < lvl * 3; q++) { const [x, z] = slots[q === 4 ? 8 : q]; stall(K, x * 0.95, z * 0.95, (q % 4) * Math.PI / 2, MX.cloth[q % 5]); }
    for (let q = 0; q < 4; q++) { barrel(K, -0.5 + q * 0.3, -0.45 + (q % 2) * 0.1, 0.03); sack(K, 0.45, 0.35 + q * 0.08); } }
  if (type === 'temple') { const sc = [0, 0.8, 1, 1.22][lvl]; K.box(2.9, 0.05, 2.9, MX.paving, 0, -0.02, 0); K.push(0, 0.03, 0, 0, sc);
    K.box(2.0, 0.1, 1.5, MAT.stoneL, 0, 0, 0); K.box(1.85, 0.1, 1.35, MAT.stoneL, 0, 0.1, 0); K.box(1.3, 0.75, 0.9, MAT.white, 0, 0.2, 0);
    for (let q = 0; q < 6; q++) for (const sz of [-1, 1]) column(K, -0.8 + q * 0.32, sz * 0.58, 0.72, 0.055, 0.2); for (const sx of [-1, 1]) for (let q = 1; q < 4; q++) column(K, sx * 0.8, -0.58 + q * 0.29, 0.72, 0.055, 0.2);
    K.box(1.85, 0.08, 1.35, MAT.white, 0, 0.99, 0); house(K, { y: 1.07, w: 1.3, d: 1.8, h: 0, rh: 0.32, wall: MAT.white, roof: MAT.terra, ry: Math.PI / 2, base: false, roofOnly: true });
    K.box(0.4, 0.5, 0.05, MX.door, 0, 0.2, 0.46); K.pop(); K.cyl(0.1, 0.12, 0.3, 8, MAT.stoneL, 1.05, 0, 1.05); K.add(new THREE.SphereGeometry(0.09, 8, 6), MAT.gold, 1.05, 0.38, 1.05); }
  if (type === 'military') { palisade(K, 1.38, 34, 0.3); for (let q = 0; q < lvl; q++) house(K, { x: -0.5 + q * 0.55, z: -0.35, w: 0.48, d: 1.5, h: 0.42, rh: 0.26, wall: MAT.timber, roof: MAT.thatch });
    for (let q = 0; q < 3; q++) { K.box(0.035, 0.32, 0.035, MAT.timber, 0.75, 0, 0.3 + q * 0.3); K.box(0.2, 0.03, 0.03, MAT.timber, 0.75, 0.26, 0.3 + q * 0.3); K.add(new THREE.SphereGeometry(0.05, 6, 4), MX.hay, 0.75, 0.36, 0.3 + q * 0.3); }
    for (let q = 0; q < 2 + lvl; q++) K.box(0.03, 0.5, 0.03, MX.iron, 0.3 + q * 0.08, 0, 0.95); flag(g, '#c8402f', 1.15, 1.15, 2); }
  K.build(g);
  return g; }

function makeBuilding(type) { return instProto('b' + type, () => makeBuilding0(type)); }
function makeBuilding0(type) {
  const g = new THREE.Group(), K = kit();
  switch (type) {
    case 'center': case 'city': { const big = type === 'center', P = big ? 1.48 : 1.32;
      K.box(P * 2 + 0.1, 0.12, P * 2 + 0.1, MX.paving, 0, -0.05, 0);
      for (const [x, z, w, d] of [[-P, 0, 0.12, P * 2], [P, 0, 0.12, P * 2], [0, -P, P * 2, 0.12], [-P * 0.64, P, P * 0.75, 0.12], [P * 0.64, P, P * 0.75, 0.12]]) K.box(w, 0.3, d, MAT.stone, x, 0.07, z);
      for (const sx of [-1, 1]) K.box(0.22, 0.5, 0.22, MAT.stone, sx * P * 0.27, 0.07, P);
      house(K, { y: 0.07, x: -0.15, z: -0.35, w: big ? 1.3 : 1.1, d: big ? 1.7 : 1.4, h: big ? 0.95 : 0.8, rh: big ? 0.6 : 0.5, wall: MAT.white, roof: MAT.terra, chimney: true, floors: 2, ry: Math.PI / 2 });
      tower(K, P * 0.58, -P * 0.58, big ? 0.62 : 0.52, big ? 1.65 : 1.3, MAT.slate, 0.07);
      house(K, { y: 0.07, x: 0.75, z: 0.62, w: 0.62, d: 0.85, h: 0.5, rh: 0.32, wall: MAT.wall, roof: MAT.terra, chimney: true });
      K.cyl(0.14, 0.15, 0.18, 10, MAT.stone, -0.95, 0.07, 0.9); K.cyl(0.11, 0.11, 0.02, 10, MX.water, -0.95, 0.24, 0.9); barrel(K, -0.55, 1.0, 0.07); barrel(K, -0.42, 1.12, 0.07); crate(K, -0.62, 1.2, 0.3, 0.07); sack(K, 0.25, 1.15);
      flag(g, '#E2B54E', P * 0.58, -P * 0.58, big ? 2.9 : 2.4); break; }
    case 'lumber': house(K, { x: -0.18, z: -0.1, w: 0.52, d: 0.7, h: 0.36, rh: 0.27, wall: MAT.timber, roof: MAT.thatch, chimney: true }); logs(K, 0.3, 0.16, 6, 0.55, 0.05, 0.25);
      K.cyl(0.075, 0.085, 0.1, 8, MAT.bark, 0.3, 0, -0.3); K.box(0.02, 0.12, 0.02, MAT.timber, 0.31, 0.1, -0.29); K.box(0.06, 0.03, 0.02, MX.iron, 0.33, 0.2, -0.29); break;
    case 'quarry': house(K, { x: -0.22, z: -0.15, w: 0.5, d: 0.6, h: 0.34, rh: 0.25, wall: MAT.stone, roof: MAT.slate });
      for (const [x, y, z, r] of [[0.25, 0, 0.2, 0.2], [0.42, 0, 0.34, -0.3], [0.3, 0.1, 0.27, 0.5], [0.12, 0, 0.4, 0.1], [0.4, 0.1, 0.32, 0.2]]) K.box(0.17, 0.1, 0.12, MAT.stoneL, x, y, z, r);
      K.box(0.04, 0.62, 0.04, MAT.timber, 0.36, 0, -0.3); K.add(boxGeo(0.46, 0.035, 0.035), MAT.timber, 0.24, 0.6, -0.3, 0, 0, 0.3); K.box(0.008, 0.22, 0.008, MAT.dark, 0.04, 0.33, -0.3); K.box(0.11, 0.08, 0.08, MAT.stoneL, 0.04, 0.25, -0.3); break;
    case 'claypit': K.cyl(0.32, 0.28, 0.025, 14, MX.soil, 0.12, 0, 0.12); for (let q = 0; q < 3; q++) for (let r = 0; r < 2; r++) K.box(0.1, 0.05, 0.06, MX.brick, -0.3 + q * 0.12, r * 0.05, 0.38);
      house(K, { x: -0.28, z: -0.25, w: 0.42, d: 0.5, h: 0.32, rh: 0.22, wall: MAT.wall, roof: MAT.terra }); for (const [x, z] of [[0.3, -0.3], [0.5, -0.3], [0.3, -0.1], [0.5, -0.1]]) K.box(0.03, 0.26, 0.03, MAT.timber, x, 0, z); K.box(0.3, 0.03, 0.3, MAT.thatch, 0.4, 0.26, -0.2); break;
    case 'copper': case 'goldmine': mine(K, type === 'copper' ? MAT.copper : MAT.gold); break;
    case 'hunter': house(K, { x: -0.15, z: -0.1, w: 0.5, d: 0.64, h: 0.34, rh: 0.28, wall: MAT.timber, roof: MAT.thatch, chimney: true });
      for (const z of [-0.2, 0.25]) K.box(0.03, 0.34, 0.03, MAT.timber, 0.36, 0, z); K.box(0.03, 0.03, 0.5, MAT.timber, 0.36, 0.33, 0.02); K.box(0.01, 0.18, 0.16, MX.hide, 0.36, 0.13, -0.06); K.box(0.01, 0.16, 0.14, MX.hide, 0.36, 0.15, 0.14); break;
    case 'fisher': house(K, { x: -0.22, z: -0.15, w: 0.48, d: 0.6, h: 0.32, rh: 0.25, wall: MAT.wall, roof: MAT.slate });
      for (let q = 0; q < 4; q++) K.box(0.035, 0.12, 0.035, MAT.timber, 0.15 + q * 0.13, -0.08, 0.38); K.box(0.55, 0.03, 0.16, MX.plank, 0.35, 0.04, 0.38);
      K.push(0.35, 0, 0.12, 0.25); K.box(0.4, 0.05, 0.13, MAT.timber, 0, 0.01, 0); K.box(0.34, 0.04, 0.02, MAT.timber, 0, 0.06, 0.06); K.box(0.34, 0.04, 0.02, MAT.timber, 0, 0.06, -0.06); K.pop();
      for (const x of [0.2, 0.45]) K.box(0.025, 0.28, 0.025, MAT.timber, x, 0, -0.32); K.box(0.27, 0.16, 0.008, MX.hay, 0.325, 0.1, -0.32); break;
    case 'gatherer': hut(K, { x: -0.15, z: -0.12, r: 0.22, h: 0.22, rh: 0.3 }); for (const [x, z] of [[0.28, 0.2], [0.12, 0.34]]) { K.cyl(0.06, 0.045, 0.08, 9, MAT.timber, x, 0, z); K.add(new THREE.IcosahedronGeometry(0.05, 0), MX.berry, x, 0.09, z); }
      bushK(K, 0.3, -0.25, 1.4, true); bushK(K, -0.35, 0.3, 1.2, true); break;
    case 'farm': for (let q = 0; q < 7; q++) K.box(2.55, 0.07, 0.2, MAT.crop, -0.08, -0.02, -1.25 + q * 0.3);
      house(K, { x: 0.85, z: 1.0, w: 0.6, d: 0.85, h: 0.46, rh: 0.36, wall: MX.barn, roof: MAT.thatch, ry: Math.PI / 2, chimney: false }); hay(K, 0.15, 1.05); hay(K, -0.2, 1.15, 0.85);
      fence(K, [[-1.42, 0.72], [-1.42, -1.42], [1.42, -1.42], [1.42, 0.72]], false, 0.17); break;
    case 'admin': K.box(1.2, 0.08, 1.0, MAT.stoneL, 0, -0.02, 0); house(K, { w: 0.75, d: 1.05, h: 0.62, rh: 0.3, wall: MAT.white, roof: MAT.slate, floors: 2, ry: Math.PI / 2, y: 0.06, chimney: true });
      for (let q = 0; q < 4; q++) column(K, -0.36 + q * 0.24, 0.44, 0.5, 0.035, 0.06); K.box(0.95, 0.05, 0.14, MAT.white, 0, 0.6, 0.44); flag(g, '#3e6bb0', 0.45, 0.35, 1.8); break;
    case 'well': K.cyl(0.24, 0.26, 0.22, 12, MAT.stone); K.cyl(0.19, 0.19, 0.02, 12, MX.water, 0, 0.18, 0); for (const dx of [-0.21, 0.21]) K.box(0.04, 0.55, 0.04, MAT.timber, dx, 0.1, 0); K.box(0.5, 0.03, 0.03, MAT.timber, 0, 0.58, 0);
      house(K, { y: 0.62, w: 0.5, d: 0.36, h: 0, rh: 0.14, roof: MAT.thatch, base: false, ry: Math.PI / 2, roofOnly: true, wall: MAT.timber }); K.cyl(0.04, 0.035, 0.06, 8, MAT.timber, 0.05, 0.35, 0); break;
    case 'pasture': case 'sheep': { const sh = type === 'sheep'; fence(K, Array.from({ length: 10 }, (_, q) => [Math.cos(q / 10 * Math.PI * 2) * 0.78, Math.sin(q / 10 * Math.PI * 2) * 0.78]), true, 0.18);
      house(K, { x: -0.35, z: -0.3, w: 0.36, d: 0.46, h: 0.26, rh: 0.18, wall: MX.barn, roof: MAT.thatch, base: false }); hay(K, 0.1, -0.45, 0.8);
      for (let q = 0; q < (sh ? 5 : 3); q++) animal(K, 0.1 + Math.cos(q * 2.3) * 0.38, 0.1 + Math.sin(q * 2.3) * 0.32, q * 1.7, sh); break; }
    case 'vineyard': for (let q = 0; q < 4; q++) { const z = -0.55 + q * 0.37; for (const x of [-0.6, 0, 0.6]) K.box(0.03, 0.3, 0.03, MAT.timber, x, 0, z); K.box(1.25, 0.18, 0.1, MX.vine, 0, 0.12, z); for (let b = 0; b < 4; b++) K.add(new THREE.IcosahedronGeometry(0.035, 0), MX.grape, -0.45 + b * 0.3, 0.12, z + 0.06); }
      house(K, { x: 0.5, z: 0.62, w: 0.36, d: 0.42, h: 0.26, rh: 0.18, wall: MAT.wall, roof: MAT.terra }); break;
    case 'mill': K.cyl(0.3, 0.38, 0.95, 10, MAT.wall); K.cone(0.42, 0.42, 10, MAT.thatch, 0, 0.95); K.box(0.025, 0.24, 0.12, MX.door, 0.37, 0, 0); K.box(0.02, 0.1, 0.08, MX.win, 0.33, 0.55, 0); K.box(0.02, 0.1, 0.08, MX.win, -0.33, 0.55, 0); sack(K, 0.42, 0.2); sack(K, 0.48, 0.32);
      { const bl = new THREE.Group(); bl.position.set(0, 0.95, 0.42); g.add(bl); for (let q = 0; q < 4; q++) { const v = new THREE.Mesh(boxGeo(0.12, 0.62, 0.02), SPIN_M.plank); v.geometry.translate(0, 0.36, 0); v.rotation.z = q * Math.PI / 2; bl.add(v); const sp = new THREE.Mesh(boxGeo(0.025, 0.7, 0.025), SPIN_M.timber); sp.geometry.translate(0, 0.35, 0); sp.rotation.z = q * Math.PI / 2; bl.add(sp); } g.userData.spin = bl; } break;
    case 'bakery': house(K, { x: -0.12, w: 0.55, d: 0.75, h: 0.38, rh: 0.26, wall: MAT.wall, roof: MAT.terra, chimney: true }); K.add(new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), MAT.stone, 0.36, 0, 0.22); K.box(0.06, 0.06, 0.05, MX.ember, 0.36, 0.01, 0.37); sack(K, 0.38, -0.2); sack(K, 0.28, -0.3); break;
    case 'potter': house(K, { x: -0.12, w: 0.55, d: 0.75, h: 0.38, rh: 0.26, wall: MAT.wall, roof: MAT.terra }); K.add(new THREE.SphereGeometry(0.17, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), MX.brick, 0.36, 0, -0.18); K.smoke.push(K.at(0.36, 0.24, -0.18));
      for (let q = 0; q < 4; q++) K.cyl(0.035, 0.05, 0.11, 9, MX.pot, 0.26 + (q % 2) * 0.12, 0, 0.18 + (q >> 1) * 0.12); break;
    case 'smithy': house(K, { x: -0.14, w: 0.56, d: 0.75, h: 0.38, rh: 0.26, wall: MAT.stone, roof: MAT.slate, chimney: true }); K.box(0.14, 0.08, 0.07, MX.iron, 0.36, 0.08, 0.2); K.box(0.06, 0.08, 0.06, MAT.stone, 0.36, 0, 0.2); K.box(0.16, 0.1, 0.16, MAT.stone, 0.36, 0, -0.18); K.box(0.1, 0.02, 0.1, MX.ember, 0.36, 0.1, -0.18); K.smoke.push(K.at(0.36, 0.18, -0.18)); break;
    case 'butcher': case 'weaver': case 'tailor': case 'carpenter': case 'sawmill': case 'winery': case 'jeweler': case 'armory': {
      const col = MC({ butcher: 0x8a3a2e, weaver: 0x6a7fb0, tailor: 0x8a5ab0, carpenter: 0x8a6440, sawmill: 0x6b4a2e, winery: 0x6a2a4a, jeweler: 0xe2b54e, armory: 0x4b5a78 }[type]);
      house(K, { x: -0.12, w: 0.56, d: 0.78, h: 0.4, rh: 0.27, wall: type === 'armory' || type === 'jeweler' ? MAT.stone : MAT.wall, roof: type === 'armory' ? MAT.slate : MAT.terra, frame: type === 'tailor' || type === 'weaver', chimney: type === 'armory' });
      K.add(boxGeo(0.3, 0.015, 0.5), col, 0.27, 0.3, 0, 0, 0, -0.35); for (const z of [-0.22, 0.22]) K.box(0.02, 0.28, 0.02, MAT.timber, 0.4, 0, z);
      if (type === 'sawmill' || type === 'carpenter') { for (let q = 0; q < 4; q++) K.box(0.5, 0.025, 0.09, MX.plank, 0.3, q * 0.026, -0.32, 0.1); logs(K, 0.32, 0.36, 3, 0.4, 0.04, 1.4); }
      else if (type === 'winery') { for (let q = 0; q < 3; q++) barrel(K, 0.3 + q * 0.09, 0.32); barrel(K, 0.34, 0.24, 0.13); }
      else if (type === 'butcher') { K.box(0.25, 0.1, 0.12, MX.plank, 0.3, 0.06, 0.3); K.box(0.05, 0.12, 0.05, MAT.berry, 0.28, 0.17, 0.3); }
      else if (type === 'weaver' || type === 'tailor') { for (let q = 0; q < 3; q++) K.cyl(0.04, 0.04, 0.2, 8, MX.cloth[q], 0.28 + q * 0.09, 0, 0.32); }
      else if (type === 'armory') { for (let q = 0; q < 4; q++) K.box(0.02, 0.4, 0.02, MX.iron, 0.3 + q * 0.06, 0, 0.32); K.box(0.26, 0.03, 0.03, MAT.timber, 0.39, 0.3, 0.32); }
      else { K.box(0.16, 0.1, 0.12, MAT.timber, 0.32, 0, 0.3); K.add(new THREE.SphereGeometry(0.035, 6, 4), MAT.gold, 0.32, 0.12, 0.3); }
      break; }
    case 'wonder': for (let q = 0; q < 5; q++) K.box(2.9 - q * 0.5, 0.38, 2.9 - q * 0.5, MAT.stoneL, 0, q * 0.38, 0); K.box(0.4, 1.9, 0.2, MAT.stone, 0, 0, 1.3); K.box(0.6, 0.5, 0.6, MAT.white, 0, 1.9, 0); K.cone(0.45, 0.7, 4, MAT.gold, 0, 2.4, 0, Math.PI / 4);
      for (const [x, z] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) { K.cyl(0.06, 0.07, 0.6, 8, MAT.white, x, 0, z); K.add(new THREE.SphereGeometry(0.07, 8, 6), MAT.gold, x, 0.66, z); } break;
    case 'settle': for (const [x, z, s] of [[-0.42, -0.3, 1], [0.38, -0.22, 0.9], [-0.05, 0.38, 1.05]]) hut(K, { x, z, s, ry: x * 3, wall: MAT.timber, roof: MAT.thatch });
      fence(K, [[0.2, 0.25], [0.55, 0.25], [0.55, 0.55]], false, 0.14); logs(K, 0.42, 0.42, 3, 0.3, 0.035, 0.6);
      for (let q = 0; q < 7; q++) K.box(0.05, 0.03, 0.05, MAT.stone, 0.05 + Math.cos(q / 7 * 6.28) * 0.1, 0, -0.02 + Math.sin(q / 7 * 6.28) * 0.1, q); K.box(0.06, 0.03, 0.06, MX.ember, 0.05, 0, -0.02); K.smoke.push(K.at(0.05, 0.08, -0.02)); break;
    case 'outpost': palisade(K, 0.62, 20, 0.35); tower(K, 0, 0, 0.5, 1.55, MAT.red); flag(g, '#E2B54E', 0, 0, 2.75); break; }
  K.build(g);
  return g; }

const ICON = { food: '🌾', wood: '🪵', stone: '🪨', clay: '🧱', copper: '🟠', gold: '🪙', knowledge: '📜', tools: '🔨', flour: '🌾', bread: '🍞', livestock: '🐄', meat: '🍖', grapes: '🍇', wine: '🍷', wool: '🐑', cloth: '🧵', leather: '🟤', clothes: '👕', planks: '🪵', furniture: '🪑', pottery: '🏺', jewelry: '💍', weapons: '⚔️' };

export { MX, ALARM_GEO, makeDistrict, makeDistrict0, makeBuilding, makeBuilding0, ICON };
