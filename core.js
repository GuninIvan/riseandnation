// Стратег Гейм · core.js — Состояние игры: выбор и режимы, сообщения, поиск пути, разведка, владения, проверка места, постановка постройки.
import './gfx-fast.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import { ihash, clamp, N, RES_NAME, GOLD_VEINS, BUILD, FINITE, RES_LABEL } from './data.js';
import { S, NET, tilesIn } from './mapgen.js';
import { wx, wz, hAt } from './gfx.js';
import { V, recolor, treesDirty, updateBorder } from './gfx-world.js';
import { makeDistrict, makeBuilding } from './models.js';
import { spanOf, bigOf, maxWOf, cityOf, canPlaceCity, drawRoad, recomputeConn } from './city.js';
import { has, unlocked } from './science.js';
import { renderAdv } from './ui.js';
import { feedPush } from './ui-panels.js';

// ======================= СОСТОЯНИЕ ИГРЫ =======================
// Состояние интерфейса. Его меняют разные файлы, поэтому это поля общего объекта UI, а не отдельные переменные:
// импортированную переменную другой файл переписать не может, а поле объекта — может.
const UI = {
  layer: 0, // слой карты (0 — обычный)
  speed: 1, // скорость игры: 0 — пауза, 1, 2, 4
  mode: null, // что строим сейчас (тип постройки или null)
  selected: null, // что выделено: постройка, город, панель
  buildCat: null, // открытая категория меню строительства
  pending: null, // место постройки, ждущее второго нажатия
  fly: null, // полёт камеры к месту (flyTo)
  hoverAt: null, // где мышь — обрабатывается в кадре
  stageRect: null, // размеры холста, сбрасываются при смене окна
  rates: {}, // прирост ресурсов в минуту (полоса ресурсов)
  prevRes: {}, // ресурсы на прошлом замере прироста
};
let toastT = 0;
function msg(text, cls = '', at = null) { S.msgs.unshift({ t: S.time, text, cls, at }); if (S.msgs.length > 40) S.msgs.pop(); renderAdv();
  if (S.started) feedPush(S.msgs[0]); }
function fmtT(t) { const m = Math.floor(t / 60), s = Math.floor(t % 60); return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0'); }
function storages() { return S.buildings.filter((b) => (b.type === 'center' || b.type === 'outpost' || b.type === 'city') && b.done); }
function cities() { return S.buildings.filter((b) => (b.type === 'center' || b.type === 'city') && b.done); }
function storageDist(i, j) { let d = 1e9; for (const b of storages()) d = Math.min(d, Math.hypot(b.i - i, b.j - j)); return d; }
function effAt(i, j, b) { if (b && b.path) { const L = b.path.length * (has('paved') ? 0.6 : 1); return clamp(1 - Math.max(0, L - 6) / 70, 0.5, 1); } let d = 1e9; for (const s of storages()) d = Math.min(d, Math.hypot(s.i - i, s.j - j)); return clamp(1 - Math.max(0, d - 5) / 40, 0.5, 1); }
// цена шага по клетке: дорога быстрее всего, бездорожье медленнее, море непроходимо
function stepCost(k) { if (S.road[k]) return has('paved') ? 0.6 : 1; const t = S.type[k]; if (t === 0) return Infinity; if (t === 1) return 12; if (t === 4) return 7; let c = t === 3 ? 3.5 : 2.2; if (S.woodCap[k] > 0 && S.wood[k] > S.woodCap[k] * 0.3) c += 1; return c; }
const FP_D = new Float64Array(N * N), FP_P = new Int32Array(N * N), FP_HF = new Float64Array(8 * N * N + 16), FP_HK = new Int32Array(8 * N * N + 16), FP_HD = new Float64Array(8 * N * N + 16);
const FP_DI = [1, -1, 0, 0, 1, 1, -1, -1], FP_DJ = [0, 0, 1, -1, 1, -1, 1, -1];
function findPath(from, to) {
  if (from === to) return [from]; const dist = FP_D.fill(Infinity), prev = FP_P.fill(-1), HF = FP_HF, HK = FP_HK, HD = FP_HD; let n = 0; dist[from] = 0;
  const swap = (a, b) => { let t = HF[a]; HF[a] = HF[b]; HF[b] = t; t = HD[a]; HD[a] = HD[b]; HD[b] = t; const u = HK[a]; HK[a] = HK[b]; HK[b] = u; };
  const push = (f, k, g) => { if (n >= HF.length) return; HF[n] = f; HK[n] = k; HD[n] = g; let c = n++; while (c > 0) { const p = (c - 1) >> 1; if (HF[p] <= HF[c]) break; swap(p, c); c = p; } };
  push(0, from, 0);
  const ti0 = to % N, tj0 = (to / N) | 0; let guard = 0;
  while (n && guard++ < 500000) { const k = HK[0], dk = HD[0]; n--; if (n) { HF[0] = HF[n]; HK[0] = HK[n]; HD[0] = HD[n]; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < n && HF[l] < HF[m]) m = l; if (r < n && HF[r] < HF[m]) m = r; if (m === c) break; swap(m, c); c = m; } }
    if (k === to) break; if (dk > dist[k]) continue; const i = k % N, j = (k / N) | 0;
    for (let q = 0; q < 8; q++) { const di = FP_DI[q], dj = FP_DJ[q], ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue; const kk = jj * N + ii, c = stepCost(kk); if (c === Infinity) continue;
      const nd = dk + c * (di && dj ? 1.41 : 1); if (nd < dist[kk]) { dist[kk] = nd; prev[kk] = k; push(nd + Math.hypot(ii - ti0, jj - tj0) * 0.6, kk, nd); } } }
  if (prev[to] < 0) return null; const path = [to]; let k = to; while (k !== from && prev[k] >= 0) { k = prev[k]; path.push(k); } return path.reverse(); }
// шаг вдоль пути: скорость зависит от клетки, по дороге — быстрее всего
function walk(u, base, dt) { if (!u.path || u.pi >= u.path.length - 1) { u.path = null; return true; } let left = dt;
  while (left > 0 && u.pi < u.path.length - 1) { const nk = u.path[u.pi + 1], nx = nk % N, nz = (nk / N) | 0, dx = nx - u.x, dz = nz - u.z, L = Math.hypot(dx, dz), sp = base / stepCost(nk);
    if (!isFinite(sp) || sp <= 0) { u.path = null; return true; } const can = sp * left; if (can >= L) { u.x = nx; u.z = nz; u.pi++; left -= L / sp; } else { u.x += dx / L * can; u.z += dz / L * can; left = 0; } }
  if (u.pi >= u.path.length - 1) { u.path = null; return true; } return false; }
function reveal(i0, j0, R) { let ch = false; for (const k of tilesIn(i0, j0, R)) if (!S.explored[k]) { S.explored[k] = 1; ch = true; discover(k); } if (ch && V) { V.envDirty = true; V.borderDirty = true; } return ch; }
function discover(k) { if (!S.started) return;
  if (S.gold0[k] > 0 && !S.foundGold) { S.foundGold = new Set(); }
  if (S.gold0[k] > 0) { const vein = GOLD_VEINS.findIndex(([gx, gy, r]) => Math.hypot(k % N - gx, ((k / N) | 0) - gy) <= r); if (vein >= 0 && !S.foundGold.has(vein)) { S.foundGold.add(vein); msg('Найдена золотая жила. Золото в мире есть только в таких жилах.', 'good', k); } }
  if (S.copperAcc0[k] > 0 && !S.foundCopper) { S.foundCopper = true; msg('Найдена медная руда.', 'good', k); } }
function recomputeOwned() {
  S.owned.fill(0);
  if (NET.mp && NET.role === 'host') ownMine();
  for (const b of S.others) { if (b.type === 'ruin' || !S.nat[b.owner] || !S.nat[b.owner].alive) continue; const v = b.owner + 1, R = b.type === 'center' ? S.nat[b.owner].borderR : b.type === 'city' && b.done ? b.r : b.type === 'outpost' && b.done ? 6 : 0; if (R) for (const k of tilesIn(b.i, b.j, R)) if (!S.owned[k] || S.owned[k] === v) S.owned[k] = v; }
  if (!(NET.mp && NET.role === 'host')) ownMine();
  updateBorder(); }
function ownMine() { for (const b of S.buildings) { if (b.type === 'center') for (const k of tilesIn(b.i, b.j, S.borderR)) if (S.owned[k] <= 1) S.owned[k] = 1; if (b.type === 'outpost' && b.done) for (const k of tilesIn(b.i, b.j, 6)) if (S.owned[k] <= 1) S.owned[k] = 1; if (b.type === 'city' && b.done) for (const k of tilesIn(b.i, b.j, b.r)) if (S.owned[k] <= 1) S.owned[k] = 1; } }

function canPlace(type, i, j) {
  if (i < 1 || j < 1 || i > N - 2 || j > N - 2) return [false, 'Край карты'];
  const k = j * N + i, d = BUILD[type];
  if (!unlocked(type)) return [false, 'Откроется при ' + d.know + ' знаниях'];
  if (!S.explored[k]) return [false, 'Неразведанная земля'];
  if (type === 'city') return canPlaceCity(i, j);
  if (S.owned[k] !== 1) return [false, S.owned[k] ? 'Это земля соседа' : 'Строить можно только в своих границах'];
  if (S.type[k] <= 1) return [false, 'Здесь вода'];
  if (S.type[k] === 4 && !d.steep) return [false, 'Слишком круто: здесь только каменоломня и рудники'];
  const span = spanOf(type);
  for (const kk of tilesIn(i, j, span * 1.5)) { if (S.occ[kk] !== -1) return [false, 'Место занято'];  if (span && (S.type[kk] < 2 || S.type[kk] > 3 || S.owned[kk] !== 1)) return [false, 'Квартал 3×3 должен целиком стоять на ровной своей земле']; }
  if (S.road[k] && !span) return [false, 'Здесь дорога'];
  for (const [r, v] of Object.entries(d.cost)) if (S.res[r] < v) return [false, 'Не хватает: ' + RES_NAME[r].toLowerCase() + ' ' + Math.floor(S.res[r]) + ' из ' + v];
  if (type === 'wonder' && S.buildings.some((b) => b.type === 'wonder')) return [false, 'Чудо уже есть: одно на нацию'];
  if (type === 'outpost' || type === 'well' || type === 'settle' || type === 'wonder' || d.dist && type !== 'agri') return [true, d.need];
  if (type === 'admin') { const c = cityOf(i, j); if (!c) return [false, 'Только в границах города']; if (S.buildings.some((b) => b.type === 'admin' && b.city === c.id)) return [false, 'В этом городе администрация уже есть']; return [true, 'Город: ' + c.name]; }
  if (d.recipe) return [true, d.need];
  if (d.minFert != null) { const f = farmFert(tilesIn(i, j, 1)); if (f.avg < d.minFert) return [false, 'Земля бедная: ' + Math.round(f.avg * 100) + '%, нужно ' + Math.round(d.minFert * 100) + '%']; return [true, 'Плодородие ' + Math.round(f.avg * 100) + '%']; }
  if (type === 'agri') { const f = farmFert(tilesIn(i, j, 1.5)); if (f.avg < 0.3) return [false, 'Земля бедная: плодородие ' + Math.round(f.avg * 100) + '%']; return [true, 'Плодородие полей ' + Math.round(f.avg * 100) + '%']; }
  const av = available(d.res, tilesIn(i, j, d.R));
  if (type === 'fisher' && !tilesIn(i, j, 1.5).some((kk) => S.type[kk] <= 1)) return [false, 'Рыбак ставится у самой воды'];
  if (type === 'farm') { const f = farmFert(tilesIn(i, j, 1)); if (f.avg < 0.3 || S.woodCap[k] > 0 && S.wood[k] > 1) return [false, 'Земля бедная или занята лесом (плодородие ' + Math.round(f.avg * 100) + '%)']; return [true, 'Плодородие поля ' + Math.round(f.avg * 100) + '%']; }
  if (av <= 0.5) return [false, d.need];
  return [true, RES_LABEL[d.res] + ' в радиусе: ' + Math.round(av) + (FINITE[d.res] ? ' (доступно сейчас)' : '')]; }
function available(res, tiles) { let s = 0; for (const k of tiles) s += res === 'wood' ? S.wood[k] : res === 'stone' ? S.stoneAcc[k] : res === 'copper' ? S.copperAcc[k] : res === 'gold' ? S.gold[k] : res === 'game' ? S.game[k] : res === 'fish' ? S.fish[k] : res === 'berries' ? S.berries[k] : res === 'clay' ? S.clay[k] * 1000 : 0; return s; }
function farmFert(tiles) { let s = 0, n = 0; for (const k of tiles) if (S.type[k] >= 2 && S.type[k] <= 3 && !(S.wood[k] > 1)) { s += S.fert0[k] * S.soil[k]; n++; } return { avg: n ? s / n : 0, n }; }

function place(type, i, j, free = false) {
  const [ok, why] = free ? [true] : canPlace(type, i, j); if (!ok) return why;
  const d = BUILD[type] || {}; if (!free) for (const [r, v] of Object.entries(d.cost)) S.res[r] -= v;
  const id = S.buildings.length, k = j * N + i;
  const span = spanOf(type);
  V.envDirty = true; for (const kk of tilesIn(i, j, span * 1.5)) { S.occ[kk] = id; if (S.road[kk] && span) { S.road[kk] = 0; S.res.wood += 1; drawRoad(kk); } }
  for (const kk of tilesIn(i, j, span + 1)) if (S.woodCap[kk] > 0) { S.wood[kk] = 0; S.woodCap[kk] = 0; S.game[kk] = 0; S.berriesCap[kk] = 0; S.berries[kk] = 0; }
  const b = { era: S.era, cond: 100, id, type, i, j, k, done: free, prog: free ? 1 : 0, w: 0, rateEma: 0, regen: 0, status: '', flags: {}, tiles: d.dist ? tilesIn(i, j, 1.5) : d.R ? tilesIn(i, j, d.R) : [], ph: ihash(i, j, 3), lvl: 1, goodT: 0, badT: 0, buf: 0, conn: type === 'center' };
  if (type === 'city') { b.r = 6; b.name = ['Озёрск', 'Камнеград', 'Речица', 'Верхолесье', 'Медянка', 'Солнцеград', 'Берёзов', 'Холмогорье', 'Ясногорск', 'Дубравин'][S.buildings.filter((o) => o.type === 'city').length % 10]; b.founded = S.time; b.build = 60; }
  if (type === 'center') b.name = 'Столица';
  if (type === 'admin') b.city = cityOf(i, j).id;
  if (d.res && FINITE[d.res]) b.av0 = available(d.res, b.tiles);
  b.want = Math.min(type === 'farm' || type === 'agri' ? 4 : d.dist ? 2 : 3, maxWOf(b));
  b.mesh = d.dist ? makeDistrict(type, 1, S.era) : makeBuilding(type); if (!bigOf(type)) b.mesh.scale.setScalar(1.45); b.mesh.position.set(wx(i), hAt(k), wz(j)); b.mesh.rotation.y = Math.round(ihash(i, j, 9) * 4) * Math.PI / 2; V.bld.add(b.mesh);
  S.buildings.push(b); S.forestList = S.forestList; treesDirty();
  reveal(i, j, type === 'outpost' ? 8 : type === 'city' ? 10 : 4); recomputeConn(); recolor();
  return null; }
function freeWorkers() { return S.pop - S.buildings.reduce((a, b) => a + b.w, 0); }

export { UI, msg, fmtT, storages, cities, effAt, findPath, walk, reveal, recomputeOwned, canPlace, available, farmFert, place, freeWorkers };
