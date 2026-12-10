// Стратег Гейм · city.js — В2: дороги, мосты, районы, города, связность, рост кварталов.
import './core.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import { clamp, lerp, N, RES_NAME, BUILD, UP, HOUSING, LVL } from './data.js';
import { S, tilesIn } from './mapgen.js';
import { wx, wz, hAt } from './gfx.js';
import { V, treesDirty } from './gfx-world.js';
import { makeDistrict } from './models.js';
import { msg, storages, cities, farmFert } from './core.js';
import { has } from './science.js';
import { totalFood, trimWorkers } from './finance.js';

// ======================= В2: ДОРОГИ, РАЙОНЫ, ГОРОДА =======================
function spanOf(type) { return type === 'center' || type === 'city' || type === 'wonder' || type === 'farm' || (BUILD[type] && BUILD[type].dist) ? 1 : 0; }
function bigOf(type) { return spanOf(type) === 1; }
function maxWOf(b) { const d = BUILD[b.type]; if (!d || !d.maxW) return 0; return Array.isArray(d.maxW) ? d.maxW[b.lvl - 1] : d.maxW; }
function cityOf(i, j) { let best = null, bd = 1e9; for (const c of cities()) { const dd = Math.hypot(c.i - i, c.j - j), R = c.type === 'center' ? S.borderR : c.r; if (dd <= R && dd < bd) { bd = dd; best = c; } } return best; }
function canPlaceCity(i, j) {
  const k = j * N + i;
  if (!S.explored[k]) return [false, 'Неразведанная земля'];
  for (const kk of tilesIn(i, j, 1.5)) { if (S.type[kk] < 2 || S.type[kk] > 3) return [false, 'Городу нужна ровная суша 3×3']; if (S.occ[kk] !== -1 || S.road[kk]) return [false, 'Место занято']; }
  for (const c of S.buildings) if ((c.type === 'center' || c.type === 'city') && Math.hypot(c.i - i, c.j - j) < 12) return [false, 'Слишком близко к другому городу (нужно 12 клеток)'];
  if (S.owned[k] > 1) return [false, 'Это земля соседа'];
  for (const c of S.others) if ((c.type === 'center' || c.type === 'city') && Math.hypot(c.i - i, c.j - j) < 10) return [false, 'Слишком близко к чужому городу'];
  for (const [r, v] of Object.entries(BUILD.city.cost)) if (S.res[r] < v) return [false, 'Не хватает: ' + RES_NAME[r].toLowerCase() + ' ' + Math.floor(S.res[r]) + ' из ' + v];
  const n = cities().length + 1; return [true, n >= 3 ? 'Третий город и дальше стоят 3 еды и 2 дерева в минуту, пока нет администрации' : 'Свой склад и границы']; }
function roadCost(k) { return S.type[k] === 1 ? { wood: 6, stone: 4 } : { wood: 2 }; }
function paintRoad(k, remove) {
  if (k < 0 || k >= N * N || !S.explored[k]) return false;
  if (remove) { if (!S.road[k] || S.roadBy[k] === 2) return false; S.road[k] = 0; S.res.wood += 1; drawRoad(k); return true; }
  if (S.road[k] || S.type[k] === 0 || S.occ[k] !== -1) return false;
  if (S.owned[k] > 1 && S.nat[S.owned[k] - 1] && S.nat[S.owned[k] - 1].human) return false;
  const c = roadCost(k); for (const [r, v] of Object.entries(c)) if (S.res[r] < v) { if (!S.flags.roadMsg) { S.flags.roadMsg = true; msg('На дорогу не хватает материалов.', 'warn'); setTimeout(() => { S.flags.roadMsg = false; }, 4000); } return false; }
  for (const [r, v] of Object.entries(c)) S.res[r] -= v;
  if (S.woodCap[k] > 0) { S.wood[k] = 0; S.woodCap[k] = 0; S.game[k] = 0; S.berriesCap[k] = 0; S.berries[k] = 0; treesDirty(); }
  S.road[k] = 1; drawRoad(k); return true; }
function drawRoad(k) { const on = S.road[k], river = S.type[k] === 1;
  if (V.mask) { V.mask.image.data[k * 4] = on && !river ? 255 : 0; V.mask.needsUpdate = true; } treesDirty(); V.envDirty = true; if (V.bridgeSet) { if (on && river) V.bridgeSet.add(k); else V.bridgeSet.delete(k); V.bridgeDirty = true; } }
function setField(b, on) { if (!V.mask) return; for (const k of tilesIn(b.i, b.j, b.type === 'agri' ? 1.5 : 1.2)) V.mask.image.data[k * 4 + 1] = on ? 255 : 0; V.mask.needsUpdate = true; }
const FIELD_T = { farm: 1, agri: 1, vineyard: 1 };
function isHomeTile(k) { const b = S.occ[k] >= 0 ? S.buildings[S.occ[k]] : null; return !!(b && b.done && (b.type === 'settle' || b.type === 'res' || b.type === 'center' || b.type === 'city')); }
function recomputeConn() {
  // поиск в ширину от складов по дорогам: для каждой клетки дороги знаем шаг к ближайшему складу
  S.conn.fill(0); if (!S.cnext) { S.cnext = new Int32Array(N * N); S.cdist = new Int16Array(N * N); } S.cnext.fill(-1); S.cdist.fill(-1); let q = [];
  for (const b of storages()) for (let kk = 0; kk < N * N; kk++) if (S.occ[kk] === b.id) { S.conn[kk] = 1; S.cdist[kk] = 0; q.push(kk); }
  for (let h = 0; h < q.length; h++) { const k = q[h], i = k % N, j = (k / N) | 0;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue; const kk = jj * N + ii; if (!S.conn[kk] && S.road[kk]) { S.conn[kk] = 1; S.cdist[kk] = S.cdist[k] + 1; S.cnext[kk] = k; q.push(kk); } } }
  // сеть «жильё»: от поселений и жилых районов по дорогам
  if (!S.hconn || S.hconn.length !== N * N) S.hconn = new Uint8Array(N * N); S.hconn.fill(0); const hq = [];
  for (const h of S.buildings) if (h.done && (h.type === 'settle' || h.type === 'res')) for (const kk of tilesIn(h.i, h.j, spanOf(h.type) * 1.5 + 1.5)) if (!S.hconn[kk]) { S.hconn[kk] = 1; hq.push(kk); }
  for (let q = 0; q < hq.length; q++) { const k = hq[q]; const i = k % N, j = (k / N) | 0;
    if (!S.road[k] && !isHomeTile(k)) continue;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue; const kk = jj * N + ii; if (!S.hconn[kk] && (S.road[kk] || isHomeTile(kk))) { S.hconn[kk] = 1; hq.push(kk); } } }
  for (const b of S.buildings) { if (b.type === 'ruin') continue; b.homeConn = tilesIn(b.i, b.j, spanOf(b.type) + 1.5).some((kk) => S.hconn[kk] && (S.road[kk] || isHomeTile(kk))); }
  for (const b of S.buildings) { if (b.type === 'ruin') continue; b.path = null; let best = -1, bd = 1e9; for (const kk of tilesIn(b.i, b.j, spanOf(b.type) + 1.5)) if (S.conn[kk] && S.cdist[kk] < bd) { bd = S.cdist[kk]; best = kk; }
    if (best >= 0) { const path = [b.k, best]; let k = best, guard = 0; while (S.cnext[k] >= 0 && guard++ < 4000) { k = S.cnext[k]; path.push(k); } b.path = path; b.roadLen = path.length; } }
  for (const b of S.buildings) { if (b.type === 'ruin') continue; const was = b.conn; b.conn = tilesIn(b.i, b.j, spanOf(b.type) + 1.5).some((kk) => S.conn[kk]);
    if (b.conn && !was && b.done && b.flags.noRoad) { b.flags.noRoad = false; msg((BUILD[b.type] || { name: 'Здание' }).name + ': дорога до склада есть, запас пошёл на склад.', 'good', b.k); } } }
function hasWater(b) { for (const c of S.buildings) if ((c.type === 'center' || c.type === 'city') && c.done && Math.hypot(c.i - b.i, c.j - b.j) <= 5) return 'колодец у центра'; for (const kk of tilesIn(b.i, b.j, 4)) if (S.type[kk] <= 1) return 'река или море'; for (const w of S.buildings) if (w.type === 'well' && w.done && Math.hypot(w.i - b.i, w.j - b.j) <= (has('aqueduct') ? 8 : 4)) return has('aqueduct') ? 'акведук' : 'колодец'; return null; }
function near(b, type, R) { return S.buildings.filter((o) => o.type === type && o.done && o !== b && Math.hypot(o.i - b.i, o.j - b.j) <= R); }
function appeal(b) { const f = [];
  if (near(b, 'temple', 8).length) f.push(['Храм рядом', 2]);
  if (near(b, 'market', 6).length) f.push(['Рынок рядом', 1]);
  if (near(b, 'craft', 4).length) f.push(['Шум и дым мастерских', -2]);
  if (near(b, 'military', 4).length) f.push(['Казармы рядом', -1]);
  if (tilesIn(b.i, b.j, 3).some((kk) => S.type[kk] === 1)) f.push(['Вид на реку', 1]);
  const extr = S.buildings.filter((o) => o.done && ['quarry', 'copper', 'goldmine', 'claypit'].includes(o.type) && Math.hypot(o.i - b.i, o.j - b.j) <= 4).length; if (extr) f.push(['Карьер или рудник рядом', -1]);
  return { sum: f.reduce((a, x) => a + x[1], 0), f }; }
function settleCap(b) { return hasWater(b) ? 10 : 5; }
function housing() { let h = 0; for (const b of S.buildings) { if (!b.done) continue; if (b.type === 'settle') h += settleCap(b); else if (b.type === 'res') h += HOUSING[b.lvl]; } return h; }
function conditions(b) {
  const c = [], d = BUILD[b.type];
  c.push({ n: 'Дорога до склада', ok: b.conn, basic: true });
  if (b.type === 'res') {
    const w = hasWater(b); c.push({ n: 'Вода рядом' + (w ? ': ' + w : ' — нужен колодец или река'), ok: !!w, basic: true });
    c.push({ n: 'Еда у людей или в казне', ok: !S.starving && totalFood() >= 20, basic: true });
    const cap = housing(); c.push({ n: 'Спрос: жильё заполнено (' + S.pop + ' из ' + cap + ')', ok: S.pop >= cap * 0.8 });
    const a = appeal(b), need = b.lvl === 1 ? 0 : 2; if (b.lvl < 3) c.push({ n: 'Привлекательность ' + (a.sum >= 0 ? '+' : '') + a.sum + ' (нужно ' + need + ')', ok: a.sum >= need });
  } else {
    const resNear = near(b, 'res', 10).length > 0 || cities().some((o) => Math.hypot(o.i - b.i, o.j - b.j) <= 10);
    c.push({ n: 'Жилые кварталы или центр в 10 клетках', ok: resNear, basic: true });
    if (b.type === 'agri') { const f = farmFert(b.tiles); c.push({ n: 'Плодородие ' + Math.round(f.avg * 100) + '%', ok: f.avg >= 0.3, basic: true }); }
    if (b.type === 'craft') c.push({ n: 'Сырьё: дерево и медь или камень', ok: S.res.wood >= 1 && (S.res.copper >= 0.5 || S.res.stone >= 1), basic: false });
    if (b.lvl < 3) c.push({ n: 'Все места работников заняты (' + b.w + ' из ' + maxWOf(b) + ')', ok: b.w >= maxWOf(b) && maxWOf(b) > 0 });
  }
  if (b.lvl < 3) { const cost = UP[b.type][b.lvl - 1], src = b.type === 'res' ? S.P : S.res, ok = Object.entries(cost).every(([r, v]) => src[r] >= v); c.push({ n: (b.type === 'res' ? 'У жителей есть на стройку: ' : 'В казне на рост: ') + costTxt(cost), ok }); }
  return c; }
function costTxt(c) { return Object.entries(c).map(([r, v]) => v + ' ' + RES_NAME[r].toLowerCase()).join(', '); }
function districtTick(b) {
  const c = conditions(b), basicBad = c.find((x) => x.basic && !x.ok);
  if (basicBad) { b.goodT = 0; b.badT++; if (b.badT >= 90) { b.badT = 0; if (b.lvl > 1) { b.lvl--; setDistrictMesh(b); msg(BUILD[b.type].name + ' приходит в упадок: ' + basicBad.n.toLowerCase() + '.', 'warn', b.k); } else if (!b.flags.decayMsg) { b.flags.decayMsg = true; msg(BUILD[b.type].name + ' не развивается: ' + basicBad.n.toLowerCase() + '.', 'warn', b.k); } } return; }
  b.badT = 0; b.flags.decayMsg = false;
  if (b.lvl >= 3) return;
  if (c.every((x) => x.ok)) { b.goodT++; if (b.goodT >= 30) { b.goodT = 0; for (const [r, v] of Object.entries(UP[b.type][b.lvl - 1])) (b.type === 'res' ? S.P : S.res)[r] -= v; b.lvl++; setDistrictMesh(b); msg(BUILD[b.type].name + ' вырос: ' + LVL[b.lvl].toLowerCase() + '.', 'good', b.k); } }
  else b.goodT = 0; }
function setDistrictMesh(b) { V.bld.remove(b.mesh); b.mesh = makeDistrict(b.type, b.lvl, b.era || 0); b.mesh.position.set(wx(b.i), hAt(b.k), wz(b.j)); V.bld.add(b.mesh); }
function popTick() {
  const cap = housing(); S.popT++;
  if (S.starving) { if (S.popT % 6 === 0 && S.pop > 5) { S.pop--; trimWorkers(); } }
  else if (S.pop > cap) { if (S.popT % 4 === 0) { S.pop--; trimWorkers(); if (!S.flags.crowd) { S.flags.crowd = true; msg('Жилья не хватает: люди уходят. Стройте жилые районы.', 'warn'); } } }
  else if (S.mood < 25 && S.pop > 10) { if (S.popT % 10 === 0) { S.pop--; trimWorkers(); if (!S.flags.emig) { S.flags.emig = true; msg('Люди уезжают: жить здесь стало невыносимо.', 'warn'); } } }
  else if (S.pop < cap && totalFood() > S.pop && S.foodNet > 0.5 && S.mood >= 40) { S.flags.emig = false; if (S.popT % Math.round(lerp(11, 4, clamp((S.mood - 40) / 50))) === 0) { S.pop++; S.flags.crowd = false; if (S.pop % 10 === 0) msg('Население выросло до ' + S.pop + '.', 'good'); } } }

export { spanOf, bigOf, maxWOf, cityOf, canPlaceCity, paintRoad, drawRoad, setField, FIELD_T, recomputeConn, hasWater, near, appeal, settleCap, housing, conditions, costTxt, districtTick, setDistrictMesh, popTick };
