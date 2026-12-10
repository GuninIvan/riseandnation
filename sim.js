// Стратег Гейм · sim.js — Симуляция: шаг игры step(dt), добыча и восстановление ресурсов.
import './finance.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import { ihash, clamp, lerp, N, GAMECAP, BUILD, FINITE, RENEW } from './data.js';
import { S } from './mapgen.js';
import { V, recolor } from './gfx-world.js';
import { msg, effAt, findPath, walk, reveal, recomputeOwned, available, farmFert } from './core.js';
import { setField, FIELD_T, recomputeConn, districtTick, popTick } from './city.js';
import { moodTick } from './people.js';
import { unitsStep } from './army.js';
import { botStep, botsTick } from './bots.js';
import { has, unlockTick, wearMul, addKnowledge, scienceTick } from './science.js';
import { workshopStep, goodsTick } from './goods.js';
import { totalFood, alloc, finLog, deposit, financeTick, upkeep } from './finance.js';

// ======================= СИМУЛЯЦИЯ =======================
function takeFrom(res, b, amount) {
  // берём с клетки, где больше всего, — так лес можно рубить «выборочно» и он успевает отрастать
  let got = 0, guard = 0;
  while (amount - got > 1e-6 && guard++ < 6) {
    let best = -1, bv = 0;
    if (res === 'wood') { let bd = 1e9; for (const k of b.tiles) if (S.woodCap[k] > 0 && S.wood[k] > S.woodCap[k] * 0.6) { const dd = Math.hypot(k % N - b.i, ((k / N) | 0) - b.j) + ihash(k, 2, 7) * 0.5; if (dd < bd) { bd = dd; best = k; } }
      if (best >= 0) { const t = Math.min(S.wood[best] - S.woodCap[best] * 0.58, amount - got); got += t; S.wood[best] -= t; S.cut[best] = 1; continue; } }
    for (const k of b.tiles) { const v = res === 'wood' ? S.wood[k] : res === 'stone' ? S.stoneAcc[k] : res === 'copper' ? S.copperAcc[k] : res === 'gold' ? S.gold[k] : res === 'game' ? S.game[k] : res === 'fish' ? S.fish[k] : S.berries[k]; if (v > bv) { bv = v; best = k; } }
    if (best < 0 || bv < 1e-4) break;
    const t = Math.min(bv, amount - got); got += t;
    if (res === 'wood') { S.wood[best] -= t; if (S.wood[best] < 0.3) { S.wood[best] = 0; S.cut[best] = 1; } else S.cut[best] = 1; }
    else if (res === 'stone') { S.stoneAcc[best] -= t; S.stone[best] -= t; }
    else if (res === 'copper') { S.copperAcc[best] -= t; S.copper[best] -= t; }
    else if (res === 'gold') S.gold[best] -= t;
    else if (res === 'game') S.game[best] -= t; else if (res === 'fish') S.fish[best] -= t; else S.berries[best] -= t; }
  return got; }

let lastWhole = -1;
function step(dt) {
  S.time += dt;
  // рост и восстановление
  for (const k of S.forestList) {
    const cap = S.woodCap[k]; if (cap <= 0) continue; let w = S.wood[k];
    if (w > 0) w += 0.0026 * w * (1 - w / cap) * dt;
    else { const i = k % N, j = (k / N) | 0; let seedN = false; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const kk = (j + dj) * N + i + di; if (i + di >= 0 && i + di < N && j + dj >= 0 && j + dj < N && S.wood[kk] > S.woodCap[kk] * 0.4 && S.woodCap[kk] > 0) seedN = true; }
      if (seedN && ihash(k, Math.floor(S.time), S.seed) < 0.012 * dt) w = 0.6; }
    S.wood[k] = Math.min(w, cap);
    const gcap = GAMECAP * S.wood[k] / cap; let g = S.game[k];
    if (g < gcap) g += (0.012 * g * (1 - g / Math.max(gcap, 0.01)) + 0.0006) * dt;
    else if (g > gcap) { const ex = (g - gcap) * 0.05 * dt; g -= ex; const i = k % N, j = (k / N) | 0, [di, dj] = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(ihash(k, Math.floor(S.time * 2), 1) * 4)], kk = (j + dj) * N + i + di;
      if (kk >= 0 && kk < N * N && S.woodCap[kk] > 0) S.game[kk] += ex * 0.8; }
    S.game[k] = Math.max(0, g);
    if (S.berriesCap[k] > 0) { const bc = S.berriesCap[k] * (S.wood[k] > 0 ? 1 : 0.4), b = S.berries[k]; S.berries[k] = Math.min(bc, b + (0.008 * b * (1 - b / bc) + 0.003) * dt); } }
  for (const k of S.fishList) { const f = S.fish[k], c = S.fishCap[k]; S.fish[k] = Math.min(c, f + (0.02 * f * (1 - f / c) + 0.003) * dt); }
  // здания
  for (const b of S.buildings) {
    if (b.type === 'ruin') continue;
    if (!b.done) { if (S.broke) continue; b.prog += dt / (b.build || 20); if (b.prog >= 1) { b.done = true; b.prog = 1; alloc(); if (FIELD_T[b.type] && V && V.mask) setField(b, true); if (b.type === 'outpost' || b.type === 'city') { recomputeOwned(); reveal(b.i, b.j, b.type === 'city' ? b.r + 3 : 9); recolor(); } recomputeConn(); msg('Построено: ' + BUILD[b.type].name.toLowerCase() + '.', 'good', b.k); } continue; }
    const d = BUILD[b.type]; if (d && d.recipe) { workshopStep(b, d, dt); continue; } if (!d || !(d.res || d.out)) continue;
    b.eff = effAt(b.i, b.j, b) * wearMul(b);
    let taken = 0;
    if (b.w > 0) {
      const amount = d.rate / 60 * b.w * dt * b.eff * S.prodMul * (S.starving ? 0.5 : 1) * (S.res.tools > 0 && !d.dist ? 1.25 : 1);
      if (!d.dist && S.res.tools > 0) S.res.tools = Math.max(0, S.res.tools - 0.01 / 60 * b.w * dt);
      if (b.type === 'craft') { const n = Math.min(amount, S.res.wood, S.res.copper >= 0.5 ? S.res.copper * 2 : S.res.stone); if (n > 0) { S.res.wood -= n; if (S.res.copper >= 0.5) S.res.copper -= n * 0.5; else S.res.stone -= n; } taken = Math.max(0, n) * (S.res.copper >= 0.5 ? 1 : 0.6); }
      else if (b.type === 'temple' || b.type === 'school') taken = amount * (S.laws.censorship ? 0.7 : 1) * (b.type === 'school' && has('university') ? 2 : 1);
      else if (d.res === 'clay') taken = amount;
      else if (d.res === 'fert') { const f = farmFert(b.tiles); taken = amount * f.avg * (0.4 + 0.6 * f.n / b.tiles.length); for (const k of b.tiles) S.soil[k] = Math.max(0.55, S.soil[k] - 0.00035 * dt * b.w / 4); }
      else taken = takeFrom(d.res, b, amount);
      if (d.out === 'knowledge') { if (b.conn) addKnowledge(taken); }
      else if (b.conn) { deposit(d.out, taken + b.buf); b.buf = 0; }
      else { b.buf = Math.min(25, b.buf + taken); if (!b.flags.noRoad) { b.flags.noRoad = true; msg(d.name + ': нет дороги до склада. Добыча копится на месте (до 25), на склад не попадает.', 'warn', b.k); } } }
    if (d.res === 'fert' && b.w === 0) for (const k of b.tiles) S.soil[k] = Math.min(1, S.soil[k] + 0.0006 * dt);
    b.rateEma = lerp(b.rateEma, taken / dt * 60, 0.04);
    if (d.res && d.res !== 'clay' && d.res !== 'fert' && d.res !== 'school') {
      const av = available(d.res, b.tiles);
      if (av < 0.5 && b.w > 0) { if (!b.flags.empty) { b.flags.empty = true; msg(d.name + ' простаивает: ' + ({ stone: 'доступный камень выбран', copper: 'доступная руда выбрана', gold: 'жила выработана', wood: 'лес в округе вырублен', game: 'дичь в округе выбита', fish: 'рыба выловлена', berries: 'ягоды собраны' }[d.res]) + '. Перенесите работников.', 'warn', b.k); } }
      else if (av > 3) b.flags.empty = false;
      if (FINITE[d.res] && b.av0 > 0) { const p = av / b.av0; for (const th of [0.5, 0.2]) if (p <= th && !b.flags['p' + th]) { b.flags['p' + th] = true; msg(d.name + ': осталось ' + Math.round(th * 100) + '% доступной залежи.', th < 0.3 ? 'warn' : '', b.k); } } } }
  botStep(dt);
  S.res.food = Math.max(0, S.res.food - S.soldiers * 0.6 / 60 * dt);
  // еда и содержание городов
  S.foodNet = lerp(S.foodNet || 0, (totalFood() - (S.foodPrev ?? totalFood())) / dt * 60 - S.pop * 0.4 * S.ration - 3 * upkeep().length, 0.02);
  { let eat = S.pop * 0.4 * S.ration / 60 * dt; const own = Math.min(S.P.food, eat); S.P.food -= own; eat -= own; if (eat > 0) { const st = Math.min(S.res.food, eat); S.res.food -= st; finLog('out', 'food', st); } }
  for (const c of upkeep()) { S.res.food = Math.max(0, S.res.food - 3 / 60 * dt); S.res.wood = Math.max(0, S.res.wood - 2 / 60 * dt); }
  if (totalFood() <= 0.01) { S.res.food = 0; if (!S.starving) { S.starving = true; msg('Еда кончилась: люди голодают, вся добыча идёт вдвое медленнее.', 'warn'); } } else if (totalFood() > 5 && S.starving) { S.starving = false; msg('Голод позади.', 'good'); }
  S.foodPrev = totalFood();
  for (let k = 0; k < N * N; k++) if (S.soil[k] < 1 && S.occ[k] === -1) S.soil[k] = Math.min(1, S.soil[k] + 0.0006 * dt);
  // каждую секунду
  const whole = Math.floor(S.time);
  if (whole !== lastWhole) { lastWhole = whole;
    const nr = Math.min(13, 8 + Math.floor(S.time / 120));
    if (nr !== S.borderR) { S.borderR = nr; recomputeOwned(); const c = S.buildings[0]; reveal(c.i, c.j, nr + 3); recolor(); if (nr === 10 || nr === 13) msg(nr === 13 ? 'Границы центра выросли до предела. Дальше — только заставами.' : 'Границы расширились: новые клетки вокруг центра.', 'good'); }
    if (S.scout) { const sc = S.scout; if (reveal(Math.round(sc.x), Math.round(sc.z), 6)) S.fogDirty = true; }
    for (const b of S.buildings) if (b.done && BUILD[b.type] && BUILD[b.type].dist) districtTick(b);
    for (const c of S.buildings) if (c.type === 'city' && c.done) { const r = Math.min(10, 6 + Math.floor((S.time - c.founded - 60) / 120)); if (r > c.r) { c.r = r; recomputeOwned(); reveal(c.i, c.j, r + 3); recolor(); } }
    botsTick(); scienceTick(); unlockTick(); financeTick(); goodsTick(); if (whole % 2 === 0) alloc(); moodTick(); popTick();
    if (whole % 2 === 0) for (const b of S.buildings) { const d = BUILD[b.type]; if (!b.done || !d || !RENEW[d.res]) continue; b.regen = regenRate(d.res, b.tiles);
      const wear = overUse(b); if (wear && !b.flags.wear && b.rateEma > 1 && S.time - (b.flags.wearT || -1e9) > 180) { b.flags.wear = true; b.flags.wearT = S.time; msg(d.name + ': берём больше, чем успевает отрасти. Устойчиво — до ' + sustainable(b).workers + ' работников.', 'warn', b.k); } if (!wear) b.flags.wear = false; } }
  // разведчик
  if (S.scout && S.scout.tx != null) { const sc = S.scout; if (!sc.path) { sc.path = findPath(clamp(Math.round(sc.z), 0, N - 1) * N + clamp(Math.round(sc.x), 0, N - 1), sc.tz * N + sc.tx); sc.pi = 0; if (!sc.path) { sc.tx = null; msg('Разведчик не может туда пройти.', 'warn'); } }
    if (sc.path && walk(sc, 4, dt)) sc.tx = null; }
  if (typeof unitsStep === 'function') unitsStep(dt); }
// сколько можно брать в минуту без истощения: максимум прироста, когда угодье заполнено наполовину
function msyRate(res, tiles) { let r = 0; for (const k of tiles) { if (res === 'wood' && S.woodCap[k] > 0) r += 0.0026 * S.woodCap[k] / 4; else if (res === 'game' && S.woodCap[k] > 0) r += 0.012 * GAMECAP / 4 + 0.0006; else if (res === 'fish' && S.fishCap[k] > 0) r += 0.02 * S.fishCap[k] / 4 + 0.003; else if (res === 'berries' && S.berriesCap[k] > 0) r += 0.008 * S.berriesCap[k] / 4 + 0.003; } return r * 60; }
function sustainable(b) { const d = BUILD[b.type], per = d.rate * (b.eff || 1); const msy = msyRate(d.res, b.tiles); return { msy, workers: Math.max(0, Math.floor(msy / Math.max(per, 0.01))) }; }
function overUse(b) { const d = BUILD[b.type]; if (!RENEW[d.res]) return false; const m = sustainable(b).msy; return b.rateEma > m * 1.05 + 0.3; }
function regenRate(res, tiles) { let r = 0; for (const k of tiles) { if (res === 'wood' && S.woodCap[k] > 0) { const w = S.wood[k], c = S.woodCap[k]; r += 0.0026 * w * (1 - w / c); }
  else if (res === 'game' && S.woodCap[k] > 0) { const g = S.game[k], c = Math.max(GAMECAP * S.wood[k] / S.woodCap[k], 0.01); r += Math.max(0, 0.012 * g * (1 - g / c)) + 0.0006; }
  else if (res === 'fish' && S.fishCap[k] > 0) { const f = S.fish[k], c = S.fishCap[k]; r += 0.02 * f * (1 - f / c) + 0.003; }
  else if (res === 'berries' && S.berriesCap[k] > 0) { const b = S.berries[k], c = S.berriesCap[k]; r += 0.008 * b * (1 - b / c) + 0.003; } } return r * 60; }

export { takeFrom, step, sustainable, overUse };
