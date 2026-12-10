// Стратег Гейм · army.js — В7: армия и война — отряды, бой, снабжение, захват городов, конец партии.
import './people.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import { ihash, clamp, N, HOUSING } from './data.js';
import { S, NET } from './mapgen.js';
import { recolor } from './gfx-world.js';
import { msg, fmtT, findPath, walk, recomputeOwned } from './core.js';
import { recomputeConn } from './city.js';
import { tintOwner } from './bots.js';
import { has } from './science.js';
import { stockOf, takeStock, nameOf } from './goods.js';
import { alloc, trimWorkers } from './finance.js';
import { setSpeed } from './ui-input.js';
import { sendEv, netCityLost } from './net-sync.js';

// ======================= В7–В8: АРМИЯ, ВОЙНА, СОСЕДИ-БОТЫ =======================
const UNITS = {
  militia: { n: 'Ополчение', men: 5, cost: { food: 15, wood: 10 }, str: 5, hp: 45, spd: 2.2, rng: 1.4 },
  archers: { n: 'Лучники', men: 5, cost: { wood: 20, food: 10 }, str: 4, hp: 30, spd: 2.2, rng: 3.5 },
  swords: { n: 'Мечники', men: 5, cost: { weapons: 4, food: 10 }, str: 9, hp: 60, spd: 2.1, rng: 1.4 },
  hoplites: { n: 'Гоплиты', men: 5, cost: { weapons: 6, copper: 4 }, str: 12, hp: 75, spd: 2, rng: 1.4, tech: 'phalanx', era: 1 },
  cavalry: { n: 'Конница', men: 4, cost: { livestock: 6, weapons: 3 }, str: 9, hp: 55, spd: 3.6, rng: 1.4, tech: 'phalanx', era: 1 },
  catapult: { n: 'Катапульта', men: 3, cost: { wood: 40, planks: 10 }, str: 3, siege: 14, hp: 30, spd: 1.4, rng: 4, tech: 'siege', era: 1 },
  knights: { n: 'Рыцари', men: 4, cost: { weapons: 8, livestock: 6, gold: 4 }, str: 18, hp: 100, spd: 3.2, rng: 1.4, tech: 'knights', era: 2 },
  wagon: { n: 'Обоз', men: 2, cost: { wood: 20, food: 40 }, str: 0, hp: 25, spd: 2.2, rng: 0, load: 120 } };
const CHARS = { aggressor: 'Агрессор', trader: 'Торговец', builder: 'Строитель', cunning: 'Хитрец', human: 'Игрок' };
const DIFF = { easy: { n: 'Лёгкий', prod: 0.75, think: 9, ratio: 1.7, warAfter: 2400 }, medium: { n: 'Средний', prod: 1, think: 6, ratio: 1.3, warAfter: 1500 }, hard: { n: 'Сложный', prod: 1.3, think: 4, ratio: 1.1, warAfter: 900 } };
const NAT_NAMES = ['Лесогорье', 'Горний Удел', 'Приречье'];
const NAT_COLORS = ['#c8402f', '#8a5ab0'];
const PLAYER_COLOR = '#E2B54E';
const ownerColor = (o) => o ? S.nat[o].color : PLAYER_COLOR;
function bAt(k) { const o = S.occ[k]; if (o >= 0) return S.buildings[o]; if (o <= -2) return S.others[-2 - o]; return null; }
const occCode = (b) => (b.owner ? -2 - b.id : b.id);
function atWar(a, b) { if (a === b) return false; if (!a) return S.nat[b] && S.nat[b].alive && S.nat[b].rel === 'war'; if (!b) return S.nat[a] && S.nat[a].alive && S.nat[a].rel === 'war'; return false; }
function natBuildings(o) { return o ? S.others.filter((b) => b.owner === o && b.type !== 'ruin') : S.buildings.filter((b) => b.type !== 'ruin'); }
function citiesOf(o) { return natBuildings(o).filter((b) => (b.type === 'center' || b.type === 'city') && b.done); }
function unitStr(u) { if (u.mirror && u.rstr) return u.rstr; const d = UNITS[u.type]; let m = 0.5 + 0.5 * u.supply / 100; if (!u.owner) { if (has('bronze')) m *= 1.15; } else m *= 1 + 0.1 * S.nat[u.owner].era; if (S.owned[tileOf(u)] === u.owner + 1) m *= 1.1; return d.str * m; }
const tileOf = (u) => clamp(Math.round(u.z), 0, N - 1) * N + clamp(Math.round(u.x), 0, N - 1);
function armyPower(o) { return S.units.filter((u) => u.owner === o && u.hp > 0).reduce((a, u) => a + UNITS[u.type].str * u.hp / UNITS[u.type].hp, 0); }
function cityMaxHp(c) { if (c.mirror && c.hpMax) return c.hpMax; let h = 150; if (!c.owner) { if (has('palisade')) h *= 1.5; if (has('castles')) h *= 2; } else h *= 1 + 0.4 * S.nat[c.owner].era; return h; }

// ---------- юниты ----------
function spawnUnit(owner, type, i, j) { const d = UNITS[type]; const u = { id: ++S.unitSeq, owner, type, x: i, z: j, hp: d.hp, supply: 100, load: d.load || 0, path: null, pi: 0, target: null, city: null, home: { i, j } }; S.units.push(u); return u; }
function canRecruit(owner, type) { const d = UNITS[type], R = owner ? S.nat[owner].res : null;
  if (!owner && d.tech && !has(d.tech)) return [false, 'Нужна технология'];
  if (owner && d.era && S.nat[owner].era < d.era) return [false, 'Нужна эпоха'];
  const pop = owner ? S.nat[owner].pop : S.pop; if (pop < d.men + 8) return [false, 'Мало людей'];
  for (const [r, v] of Object.entries(d.cost)) { const have = owner ? (R[r] || 0) : stockOf(r); if (have < v) return [false, 'Не хватает: ' + nameOf(r).toLowerCase()]; }
  return [true, '']; }
function recruit(owner, type, base) {
  const [ok, why] = canRecruit(owner, type); if (!ok) return why; const d = UNITS[type];
  for (const [r, v] of Object.entries(d.cost)) { if (owner) S.nat[owner].res[r] -= v; else takeStock(r, v); }
  if (owner) { S.nat[owner].pop -= d.men; S.nat[owner].soldiers += d.men; } else { S.pop -= d.men; S.soldiers += d.men; trimWorkers(); }
  base.train = base.train || []; base.train.push({ type, t: 15 }); return null; }
function trainStep(b, dt) { if (!b.train || !b.train.length) return; const tr = b.train[0]; tr.t -= dt; if (tr.t <= 0) { b.train.shift(); const u = spawnUnit(b.owner || 0, tr.type, b.i + 2, b.j + 2); if (!u.owner) msg('Готов отряд: ' + UNITS[tr.type].n.toLowerCase() + '.', 'good', b.k); } }
function order(u, i, j, target) { const to = clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1); u.path = findPath(tileOf(u), to); u.pi = 0; u.target = target || null; u.dest = to; return !!u.path; }
function unitsStep(dt) {
  if (!S.units) return;
  for (const b of S.buildings) if (b.train) trainStep(b, dt); for (const b of S.others) if (b.train) trainStep(b, dt);
  const alive = S.units.filter((u) => u.hp > 0);
  for (const u of alive) { const d = UNITS[u.type];
    // снабжение: дома — полное, на чужой земле — тает, обоз рядом кормит
    const sup0 = u.supply, hp0 = u.hp;
    const own = S.owned[tileOf(u)] === u.owner + 1, hungry = u.owner ? S.nat[u.owner].res.food <= 0 : S.res.food <= 0;
    if (own && !hungry) u.supply = Math.min(100, u.supply + 10 * dt);
    else { const wg = alive.find((w) => w.type === 'wagon' && w.owner === u.owner && w.load > 0 && Math.hypot(w.x - u.x, w.z - u.z) <= 5);
      if (wg && u.type !== 'wagon') { wg.load -= 0.03 * d.men * dt; u.supply = Math.min(100, u.supply + 4 * dt); } else u.supply = Math.max(0, u.supply - 1.2 * dt); }
    if (u.supply <= 0) u.hp -= 0.25 * dt;
    if (u.mirror) { u.supply = sup0; u.hp = hp0; }
    // бой
    if (d.str > 0) { let foe = null, fd = 1e9; for (const v of alive) if (v.hp > 0 && atWar(u.owner, v.owner)) { const dd = Math.hypot(v.x - u.x, v.z - u.z); if (dd < fd) { fd = dd; foe = v; } }
      if (foe && fd <= d.rng + 0.3) { const hill = S.type[tileOf(foe)] === 3 ? 0.8 : 1; if (!foe.mirror) foe.hp -= unitStr(u) * dt * 0.35 * hill * (0.85 + 0.3 * ihash(u.id, Math.floor(S.time * 2), 3)); u.fighting = true; if (u.path && fd <= d.rng) u.path = null; continue; }
      u.fighting = false;
      // осада вражеского города
      const city = u.city ? natBuildings(u.city.owner).find((c) => c === u.city && c.type !== 'ruin') : null;
      if (city && atWar(u.owner, city.owner || 0) && Math.hypot(city.i - u.x, city.j - u.z) <= 2.6 + (d.rng > 2 ? 2 : 0)) { if (!city.mirror) { city.hp = (city.hp ?? cityMaxHp(city)) - (d.siege || d.str * 0.3) * dt * 0.35; if (city.hp <= 0) captureCity(city, u.owner); } city.siegeT = S.time; continue; }
      // ждущие отряды сами идут на врага поблизости
      if (!u.mirror && !u.path && foe && fd < (u.owner ? 9 : 5)) order(u, Math.round(foe.x), Math.round(foe.z)); }
    if (u.path && !u.mirror) walk(u, d.spd, dt); }
  // города отстреливаются и чинятся
  for (const c of [...S.buildings, ...S.others]) { if (c.type !== 'center' && c.type !== 'city' || !c.done) continue; const mx = cityMaxHp(c); if (c.hp == null) c.hp = mx;
    let shot = false; for (const v of alive) if (v.hp > 0 && atWar(c.owner || 0, v.owner) && Math.hypot(v.x - c.i, v.z - c.j) <= 3) { if (!v.mirror) v.hp -= 2.2 * dt; shot = true; break; }
    if (!shot && !c.mirror && (S.time - (c.siegeT || -99)) > 4) c.hp = Math.min(mx, c.hp + 1.5 * dt); }
  // потери
  for (const u of S.units) if (u.mirror) { if (u.hp <= 0 && !(S.nat[u.owner] && S.nat[u.owner].alive)) u.dead = true; } else if (u.hp <= 0 && !u.dead) { u.dead = true; const men = UNITS[u.type].men; if (u.owner) S.nat[u.owner].soldiers = Math.max(0, S.nat[u.owner].soldiers - men); else { S.soldiers = Math.max(0, S.soldiers - men); if (S.explored[tileOf(u)]) msg('Отряд «' + UNITS[u.type].n + '» погиб' + (u.supply <= 0 ? ' — без снабжения' : '') + '.', 'warn', tileOf(u)); } }
  S.units = S.units.filter((u) => !u.dead); }

// ---------- передача зданий при захвате ----------
function transfer(b, to) {
  const nb = Object.assign({}, b); nb.owner = to; nb.flags = { noRoad: true, empty: true, miss: true, wear: true, wornMsg: true }; nb.train = null; nb.w = 0; nb.want = undefined; nb.buf = nb.buf || 0; nb.goodT = 0; nb.badT = 0; nb.regen = nb.regen || 0; nb.rateEma = nb.rateEma || 0;
  if (to) { nb.id = S.others.length; S.others.push(nb); } else { nb.id = S.buildings.length; S.buildings.push(nb); }
  const oc = occCode(b), nc = occCode(nb); for (let k = 0; k < N * N; k++) if (S.occ[k] === oc) S.occ[k] = nc;
  b.type = 'ruin'; b.mesh = null; b.done = false; b.w = 0; tintOwner(nb); return nb; }
function captureCity(city, by, list) {
  const from = city.owner || 0, R = city.type === 'center' ? (from ? S.nat[from].borderR : S.borderR) : city.r || 8;
  const others = citiesOf(from).filter((c) => c !== city);
  const moved = list || natBuildings(from).filter((b) => b.done || b.prog >= 0).filter((b) => { const d = Math.hypot(b.i - city.i, b.j - city.j); return b === city || (d <= R + 2 && others.every((o) => Math.hypot(b.i - o.i, b.j - o.j) > d)); });
  if (NET.mp && S.mp && from === 0 && by && S.nat[by] && S.nat[by].human) netCityLost(city, moved);
  let people = 0; for (const b of moved) people += b.type === 'res' ? HOUSING[b.lvl] : b.type === 'settle' ? 10 : b.type === 'center' ? 30 : b.type === 'city' ? 6 : 0;
  let newCity = null; for (const b of moved) { const nb = transfer(b, by); if (by && S.nat[by] && S.nat[by].human) { nb.mirror = true; nb.rid = -1; nb.mirrorT = S.time; } else if (!by) { nb.mirror = false; nb.rid = undefined; } if (b === city || nb.i === city.i && nb.j === city.j && (nb.type === 'center' || nb.type === 'city')) newCity = nb; }
  newCity.hp = 40; newCity.captured = { from, t: S.time }; newCity.revoltT = 0; if (newCity.type === 'center') { newCity.type = 'city'; newCity.r = 8; newCity.founded = S.time - 600; newCity.name = (from ? S.nat[from].name : 'Столица') + ' (захвачен)'; }
  people = Math.round(people * 0.6);
  if (from) S.nat[from].pop = Math.max(0, S.nat[from].pop - people); else { S.pop = Math.max(5, S.pop - people); trimWorkers(); }
  if (by) S.nat[by].pop += people; else S.pop += people;
  recomputeOwned(); recomputeConn(); recolor(); alloc();
  const name = (o) => o ? S.nat[o].name : 'вы';
  if (by === 0) msg('Город захвачен! Покорённые жители недовольны: держите рядом гарнизон, иначе город восстанет.', 'good', newCity.k);
  else if (from === 0) msg(S.nat[by].name + (S.nat[by].human ? ' захватил ваш город.' : ' захватили ваш город.'), 'warn', newCity.k);
  if (from && !citiesOf(from).length) { S.nat[from].alive = false; for (const b of natBuildings(from)) { const nb = transfer(b, by); if (!by) { nb.mirror = false; nb.rid = undefined; } } for (const u of S.units) if (u.owner === from) u.hp = 0; msg(S.nat[from].name + (S.nat[from].human ? ' проиграл: его города теперь ваши.' : ' покорено.'), by === 0 ? 'good' : 'warn'); recomputeOwned(); checkEnd(); }
  if (from === 0 && !citiesOf(0).length) checkEnd(); }
function holdTick() {
  for (const c of [...S.buildings, ...S.others]) { if (!c.captured || c.type === 'ruin' || c.mirror) continue; const own = c.owner || 0, from = c.captured.from;
    if (S.time - c.captured.t > 900) { c.captured = null; if (!own) msg('Жители ' + c.name + ' смирились: город ваш окончательно.', 'good', c.k); continue; }
    const garrison = S.units.some((u) => u.owner === own && u.hp > 0 && UNITS[u.type].str > 0 && Math.hypot(u.x - c.i, u.z - c.j) <= 5) || natBuildings(own).some((b) => b.type === 'military' && b.done && Math.hypot(b.i - c.i, b.j - c.j) <= 10);
    const order = own ? 60 : S.mood;
    if (!garrison && order < 55 && (from === 0 || (S.nat[from] && S.nat[from].alive))) { c.revoltT = (c.revoltT || 0) + 1; if (c.revoltT === 20 && !own) msg(c.name + ': жители готовят восстание — нужен гарнизон.', 'warn', c.k); if (c.revoltT >= 60) { c.revoltT = 0; const nc = c; msg(c.name + ' восстал и вернулся к прежним хозяевам.', 'warn', c.k); captureCity(nc, from); } }
    else c.revoltT = 0; } }
function checkEnd() {
  if (!citiesOf(0).length) { S.over = 'lose'; if (NET.mp && S.mp) sendEv({ k: 'over' }); showEnd('Поражение', 'Все ваши города захвачены.'); return; }
  const alive = Object.values(S.nat).filter((n) => n && n.alive); if (S.nat && Object.keys(S.nat).length && !alive.length) { S.over = 'win'; showEnd('Победа завоеванием!', 'Все соседи покорены за ' + fmtT(S.time) + '.'); } }
function showEnd(t, x) { setSpeed(0); const el = document.getElementById('start'); el.querySelector('.box').innerHTML = `<h1>${t}</h1><p class="lead">${x}</p><button type="button" onclick="location.reload()">Новая партия</button>`; el.style.display = 'flex'; }

// ---------- боты ----------

export { UNITS, CHARS, DIFF, NAT_NAMES, NAT_COLORS, PLAYER_COLOR, ownerColor, bAt, occCode, atWar, natBuildings, citiesOf, unitStr, tileOf, armyPower, cityMaxHp, spawnUnit, canRecruit, recruit, order, unitsStep, captureCity, holdTick, showEnd };
