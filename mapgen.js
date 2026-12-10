// Стратег Гейм · mapgen.js — Генерация карты: generate(seed) создаёт состояние партии S, честность стартов, клетки в радиусе.
import './data.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import { ihash, fbm, clamp, lerp, sstep, bump, dist, distSeg, N, RICH, GAMECAP, STARTS, MT_C, SMALL_HILL, MED_HILL, GOLD_VEINS, RIVER } from './data.js';

// ======================= ГЕНЕРАЦИЯ КАРТЫ =======================
let S; // состояние партии
function setS(v) { return (S = v); } // S задаётся только через setS: другой файл не может переписать импортированную переменную
const NET = { mp: false, lobby: false, role: null, room: null, peer: null, conn: null, status: 'off', text: '', name: '', peerName: '', peerStart: -1, myStart: -1, lastRx: 0, peerTime: null, peerTimeAt: 0, peerSpeed: 1, solo: false,
  form: { give: 'wood', ga: 30, want: 'food', wa: 30, gift: 'food', gn: 20, chat: '' }, chat: [], mirrorsU: new Map(), pubSig: '', pubForceT: 0, pubT: 0, uT: 0, wT: 0, hbT: 0, evT: 0, spT: 0, woodSent: null, uEmpty: false, retryT: null, waitT: 0 };
function riverDist(u, v) { let d = 1e9; for (let i = 0; i < RIVER.length - 1; i++) d = Math.min(d, distSeg(u, v, ...RIVER[i], ...RIVER[i + 1])); return d; }
function heightAt(u, v, seed) {
  let h = 0.55 + 0.9 * fbm(u * 0.07, v * 0.07, seed);
  h += 9.5 * bump(dist(u, v, ...MT_C), 15) * (0.75 + 0.5 * fbm(u * 0.25, v * 0.25, seed + 5));
  h += 3.0 * bump(dist(u, v, ...SMALL_HILL), 5);
  h += 4.8 * bump(dist(u, v, ...MED_HILL), 7.5);
  h += 2.2 * Math.max(0, fbm(u * 0.05, v * 0.05, seed + 9) - 0.6) * 6;
  for (const s of STARTS) { const d = dist(u, v, ...s.at); if (d < 5) h = lerp(h, 0.85, 1 - sstep(3, 5, d)); }
  const coast = 85 + 4 * fbm(u * 0.08, 3, seed + 2); if (v > coast) h = lerp(h, -2.6, sstep(0, 4, v - coast));
  const rd = riverDist(u, v); if (rd < 2.4 && v < coast + 2) h = lerp(h, -0.75, 1 - sstep(0.9, 2.4, rd));
  return h; }

function generate(seed) {
  const T = N * N, f32 = () => new Float32Array(T), u8 = () => new Uint8Array(T);
  const s = { seed, H: new Float32Array((N + 1) * (N + 1)), h: f32(), type: u8(), fert0: f32(), soil: f32().fill(1), wood: f32(), woodCap: f32(), cut: u8(),
    stone: f32(), stoneAcc: f32(), stoneAcc0: f32(), copper: f32(), copperAcc: f32(), copperAcc0: f32(), gold: f32(), gold0: f32(),
    game: f32(), fish: f32(), fishCap: f32(), berries: f32(), berriesCap: f32(), clay: u8(), river: u8(), explored: u8(), owned: u8(), occ: new Int16Array(T).fill(-1),
    res: { food: 260, wood: 220, stone: 60, clay: 20, copper: 0, gold: 0, knowledge: 0, tools: 0 }, road: u8(), roadBy: u8(), conn: u8(), popT: 0, goods: { flour: 0, bread: 0, livestock: 0, meat: 0, grapes: 0, wine: 0, wool: 0, cloth: 0, leather: 0, clothes: 0, planks: 0, furniture: 0, pottery: 0, jewelry: 0, weapons: 0 }, gstat: {}, sat: {}, others: [], units: [], unitSeq: 0, soldiers: 0, nat: {}, offers: [], offerSeq: 0, diff: 'medium', selUnits: [], warT: 0, era: 0, focus: 'econ', br: { econ: 0, soc: 0, war: 0, sci: 0 }, tech: {}, works: 0, ration: 1, mood: 60, P: { food: 120, wood: 60, stone: 0, clay: 20, copper: 0, gold: 0 }, tax: { food: 20, wood: 30, stone: 50, clay: 40, copper: 50, gold: 100 }, headTax: 0, tradeTax: 0, nobleTax: 0,
    wage: { extract: { food: 0, gold: 0 }, farm: { food: 0, gold: 0 }, craft: { food: 0, gold: 0 }, science: { food: 0, gold: 0 }, army: { food: 0, gold: 0 } }, unpaid: {}, laws: {}, loan: null, finAcc: {}, fin: {}, goldMined: 0, unrest: 0, unrestT: 0, riotT: 0, prodMul: 1, classes: { peasants: 30, crafts: 0, nobles: 0 }, classMood: { peasants: 60, crafts: 60, nobles: 60 }, pop: 10, time: 0, buildings: [], msgs: [], starving: false, borderR: 8, startIdx: -1, scout: null };
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) s.H[j * (N + 1) + i] = heightAt(i, j, seed);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, u = i + 0.5, v = j + 0.5;
    const hh = (s.H[j * (N + 1) + i] + s.H[j * (N + 1) + i + 1] + s.H[(j + 1) * (N + 1) + i] + s.H[(j + 1) * (N + 1) + i + 1]) / 4; s.h[k] = hh;
    const rd = riverDist(u, v);
    s.type[k] = hh < 0.05 ? (rd < 2.6 && v < 88 ? 1 : 0) : hh > 4.5 ? 4 : hh > 2.1 ? 3 : 2;
    if (s.type[k] === 1) s.river[k] = 1;
  }
  const dF = (u, v) => dist(u, v, ...STARTS[0].at), dM = (u, v) => dist(u, v, ...STARTS[1].at), dP = (u, v) => dist(u, v, ...STARTS[2].at);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, u = i + 0.5, v = j + 0.5, t = s.type[k], hh = s.h[k], rd = riverDist(u, v);
    const nearStart = Math.min(dF(u, v), dM(u, v), dP(u, v)) < 3.4;
    if (t >= 2) {
      let f = 0.2 + 0.32 * fbm(u * 0.09, v * 0.09, seed + 7) + 0.45 * bump(rd, 9) + 0.4 * bump(dP(u, v), 16) - 0.4 * bump(dist(u, v, ...MT_C), 30);
      if (t === 3) f *= 0.55; if (t === 4) f = 0; s.fert0[k] = clamp(f);
      const n = fbm(u * 0.12, v * 0.12, seed + 100), th = 0.52 - 0.24 * bump(dF(u, v), 32) + 0.22 * bump(dP(u, v), 24) - 0.08 * bump(dM(u, v), 20);
      if (n > th && t <= 3 && !nearStart) { const cap = 50 * RICH * clamp((n - th) * 5 + 0.55, 0.55, 1); s.woodCap[k] = cap; s.wood[k] = cap; }
      if (hh > 2.0) { const st = Math.round(90 * RICH * (hh - 1.6) ** 1.3); s.stone[k] = st; s.stoneAcc[k] = s.stoneAcc0[k] = st * 0.2; }
      const cn = fbm(u * 0.3, v * 0.3, seed + 33);
      if (hh > 2.2 && (dist(u, v, ...MT_C) < 15 && cn > 0.6 || dist(u, v, ...MED_HILL) < 2.2)) { s.copper[k] = 160 * RICH; s.copperAcc[k] = s.copperAcc0[k] = 48 * RICH; }
    }
  }
  for (const [gx, gy, r] of GOLD_VEINS) for (let j = gy - r; j <= gy + r; j++) for (let i = gx - r; i <= gx + r; i++) { const d = dist(i, j, gx, gy); if (d <= r * 0.8) { const k = j * N + i; s.gold[k] = s.gold0[k] = Math.round(110 * RICH * (1 - d / (r + 0.5))); } }
  // берега, рыба, ягоды, дичь
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, t = s.type[k];
    if (t >= 2) { for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = i + di, jj = j + dj; if (ii >= 0 && jj >= 0 && ii < N && jj < N && s.river[jj * N + ii]) s.clay[k] = 1; } }
    if (t <= 1) { let land = 99; for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) { const ii = i + di, jj = j + dj; if (ii >= 0 && jj >= 0 && ii < N && jj < N && s.type[jj * N + ii] >= 2) land = Math.min(land, Math.hypot(di, dj)); }
      if (land < 99) { const cap = (t === 1 ? 6 : 8 * (1 - land / 4)) * RICH; s.fishCap[k] = cap; s.fish[k] = cap; } }
    if (s.woodCap[k] > 0) {
      s.game[k] = GAMECAP * s.wood[k] / s.woodCap[k];
      let edge = false; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + di, jj = j + dj; if (ii >= 0 && jj >= 0 && ii < N && jj < N && s.woodCap[jj * N + ii] === 0 && s.type[jj * N + ii] >= 2) edge = true; }
      if (edge && ihash(i, j, seed + 77) < 0.7) { s.berriesCap[k] = 6 * RICH; s.berries[k] = 6 * RICH; } }
  }
  s.forestList = []; for (let k = 0; k < T; k++) if (s.woodCap[k] > 0) s.forestList.push(k);
  s.fishList = []; for (let k = 0; k < T; k++) if (s.fishCap[k] > 0) s.fishList.push(k);
  s.startStats = STARTS.map((st) => startStats(s, st.at));
  return s; }

const TILES_C = new Map();
function tilesIn(i0, j0, R) { const key = (i0 | 0) === i0 && (j0 | 0) === j0 && i0 > -64 && j0 > -64 && i0 < 190 && j0 < 190 && R >= 0 && R < 40 ? (Math.round(R * 100) * 256 + i0 + 64) * 256 + j0 + 64 : -1; if (key >= 0) { const c = TILES_C.get(key); if (c) return c; }
  const out = []; for (let j = Math.max(0, Math.floor(j0 - R)); j <= Math.min(N - 1, Math.ceil(j0 + R)); j++) for (let i = Math.max(0, Math.floor(i0 - R)); i <= Math.min(N - 1, Math.ceil(i0 + R)); i++) if (Math.hypot(i - i0, j - j0) <= R + 0.01) out.push(j * N + i);
  if (key >= 0) { if (TILES_C.size > 40000) TILES_C.clear(); if (window.__freezeTiles) Object.freeze(out); TILES_C.set(key, out); } return out; }
function startStats(s, at) {
  let wood = 0, stone = 0, food = 0;
  for (const k of tilesIn(at[0], at[1], 13)) { wood += s.woodCap[k]; stone += s.stoneAcc[k] + s.copperAcc[k] + s.gold[k] * 2; if (s.type[k] >= 2 && s.woodCap[k] === 0) food += s.fert0[k] * 10 * RICH; food += s.game[k] * 2 + s.fishCap[k] * 2 + s.berriesCap[k] * 2; }
  return { wood, stone, food }; }
function balance(s) {
  const cats = [['wood', 'лес'], ['stone', 'камень и руда'], ['food', 'еда']];
  const res = STARTS.map(() => ({ plus: [], minus: [] }));
  for (const [c, name] of cats) { const v = s.startStats.map((x) => x[c]); const mx = v.indexOf(Math.max(...v)), mn = v.indexOf(Math.min(...v)); res[mx].plus.push(name); res[mn].minus.push(name); }
  const fair = res.every((r) => r.plus.length === 1 && r.minus.length === 1);
  return { res, fair, cats }; }

export { S, setS, NET, generate, tilesIn, balance };
