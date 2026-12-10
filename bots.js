// Стратег Гейм · bots.js — В8: соседи-боты (экономика, армия, решения), панели соседей и армии.
import './army.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import { ihash, lerp, N, RES_NAME, STARTS, BUILD, UP, HOUSING } from './data.js';
import { S, tilesIn } from './mapgen.js';
import { wx, wz, hAt } from './gfx.js';
import { V, recolor, treesDirty, flag } from './gfx-world.js';
import { makeDistrict, makeBuilding } from './models.js';
import { msg, findPath, recomputeOwned, available, farmFert } from './core.js';
import { spanOf, bigOf, maxWOf, drawRoad, setField, FIELD_T, setDistrictMesh } from './city.js';
import { UNITS, CHARS, DIFF, NAT_NAMES, NAT_COLORS, natBuildings, citiesOf, tileOf, armyPower, canRecruit, recruit, order, holdTick } from './army.js';
import { ERAS, has } from './science.js';
import { nameOf } from './goods.js';
import { takeFrom } from './sim.js';
import { kv, bar } from './ui-panels.js';
import { esc } from './net.js';
import { humanPanel } from './net-sync.js';

function makeNation(id, startIdx, char) { const st = STARTS[startIdx];
  return { id, startIdx, name: NAT_NAMES[startIdx], char, color: NAT_COLORS[id - 1], res: { food: 260, wood: 220, stone: 60, clay: 20, copper: 0, gold: 0, knowledge: 0, weapons: 0, planks: 0, livestock: 0, tools: 0 },
    pop: 10, soldiers: 0, era: 0, borderR: 8, alive: true, rel: 'peace', ally: null, thinkT: 2 + id, foodNet: 0, cap: 30, popT: 0, wonder: false, offerT: 120 + id * 40, spyT: 300, warSince: null, losses: 0 }; }
function tintOwner(b) { if (!b.mesh) return; if (b.owner) { if (!b.mesh.userData.flagged) { const g = b.mesh; flag(g, S.nat[b.owner].color, bigOf(b.type) ? 1.3 : 0.5, bigOf(b.type) ? -1.2 : -0.4, bigOf(b.type) ? 2.4 : 1.6); g.userData.flagged = true; } } }
function botCanPlace(nat, type, i, j) {
  if (i < 2 || j < 2 || i > N - 3 || j > N - 3) return false; const k = j * N + i, d = BUILD[type]; if (!d) return false;
  if (type !== 'city' && S.owned[k] !== nat.id + 1) return false;
  const span = spanOf(type); for (const kk of tilesIn(i, j, span * 1.5)) { if (S.occ[kk] !== -1 || S.road[kk] || S.type[kk] < 2 || (S.type[kk] === 4 && !d.steep)) return false; if (span && S.type[kk] > 3) return false; }
  for (const r in d.cost) if ((nat.res[r] || 0) < d.cost[r]) return false;
  if (type === 'city') { for (const c of [...S.buildings, ...S.others]) if ((c.type === 'center' || c.type === 'city') && Math.hypot(c.i - i, c.j - j) < 14) return false; return true; }
  if (d.minFert != null) return farmFert(tilesIn(i, j, 1)).avg >= d.minFert;
  if (type === 'farm' || type === 'agri') return farmFert(tilesIn(i, j, type === 'agri' ? 1.5 : 1)).avg >= 0.35;
  if (type === 'fisher' && !tilesIn(i, j, 1.5).some((kk) => S.type[kk] <= 1)) return false;
  if (d.res && !['fert', 'clay', 'school'].includes(d.res)) return available(d.res, tilesIn(i, j, d.R)) > 8;
  if (type === 'claypit') return S.clay[k] === 1;
  return true; }
function botPlace(nat, type, near) {
  { const dc = BUILD[type]; if (dc) for (const r in dc.cost) if ((nat.res[r] || 0) < dc.cost[r]) return false; }
  const c0 = citiesOf(nat.id)[0]; if (!c0) return false; const ci = near ? near.i : c0.i, cj = near ? near.j : c0.j, d = BUILD[type];
  let best = null, bv = -1e9;
  for (let j = cj - 14; j <= cj + 14; j++) for (let i = ci - 14; i <= ci + 14; i++) { if (!botCanPlace(nat, type, i, j)) continue;
    const dist0 = Math.hypot(i - ci, j - cj); let v = -dist0 * 2;
    if (d.res && !['fert', 'clay', 'school'].includes(d.res)) v += Math.min(400, available(d.res, tilesIn(i, j, d.R))) * 0.05;
    if (d.res === 'fert') v += farmFert(tilesIn(i, j, 1.5)).avg * 40; if (d.dist && type !== 'agri') v -= Math.abs(dist0 - 5) * 3;
    v += ihash(i, j, nat.id) * 2; if (v > bv) { bv = v; best = [i, j]; } }
  if (!best) return false;
  const [i, j] = best; for (const [r, v] of Object.entries(d.cost)) nat.res[r] -= v; addBotBuilding(nat, type, i, j, false); return true; }
function addBotBuilding(nat, type, i, j, free) {
  const d = BUILD[type] || {}, k = j * N + i, id = S.others.length, span = spanOf(type);
  const b = { owner: nat.id, era: nat.era, cond: 100, id, type, i, j, k, done: free, prog: free ? 1 : 0, w: 0, rateEma: 0, flags: {}, tiles: d.dist ? tilesIn(i, j, 1.5) : d.R ? tilesIn(i, j, d.R) : [], lvl: 1, conn: true, ph: ihash(i, j, 3), buf: 0, goodT: 0, badT: 0, regen: 0 };
  if (type === 'city') { b.r = 6; b.name = nat.name + ': новый город'; b.founded = S.time; b.build = 60; } if (type === 'center') b.name = nat.name;
  V.envDirty = true; for (const kk of tilesIn(i, j, span * 1.5)) S.occ[kk] = -2 - id;
  for (const kk of tilesIn(i, j, span + 1)) if (S.woodCap[kk] > 0) { S.wood[kk] = 0; S.woodCap[kk] = 0; S.game[kk] = 0; S.berriesCap[kk] = 0; S.berries[kk] = 0; }
  b.mesh = d.dist ? makeDistrict(type, 1, nat.era) : makeBuilding(type); if (!bigOf(type)) b.mesh.scale.setScalar(1.45); b.mesh.position.set(wx(i), hAt(k), wz(j)); b.mesh.rotation.y = Math.round(ihash(i, j, 9) * 4) * Math.PI / 2; V.bld.add(b.mesh);
  S.others.push(b); tintOwner(b); treesDirty();
  // бот ведёт дорогу к своему центру
  const c0 = citiesOf(nat.id)[0]; if (c0 && c0 !== b && !nat.human) { const p = findPath(k, c0.k); if (p) for (const kk of p) if (!S.road[kk] && S.occ[kk] === -1 && S.type[kk] >= 1 && nat.res.wood >= 1) { nat.res.wood -= 1; S.road[kk] = 1; drawRoad(kk); } }
  return b; }
function botEcon(nat) {
  const my = natBuildings(nat.id); let cap = 0, foodRate = 0;
  for (const b of my) if (b.done) { if (b.type === 'center') cap += 30; else if (b.type === 'city') cap += 6; else if (b.type === 'res') cap += HOUSING[b.lvl]; const d = BUILD[b.type]; if (d && d.out === 'food') foodRate += b.rateEma; }
  nat.cap = cap; const eat = nat.pop * 0.5 + nat.soldiers * 0.6; nat.foodNet = foodRate - eat; nat.res.food -= eat / 60;
  nat.starve = nat.res.food <= 0; if (nat.res.food < 0) nat.res.food = 0; nat.popT++;
  if (nat.starve) { if (nat.popT % 6 === 0 && nat.pop > 5) nat.pop--; } else if (nat.pop < cap && nat.res.food > nat.pop && nat.foodNet > 0.3 && nat.popT % 8 === 0) nat.pop++;
  const prio = (b) => ['farm', 'agri', 'hunter', 'fisher', 'gatherer'].includes(b.type) ? 0 : b.type === 'lumber' ? 1 : ['quarry', 'claypit'].includes(b.type) ? 2 : 3;
  let free = nat.pop; for (const b of my.filter((b) => b.done && maxWOf(b) > 0).sort((a, b) => prio(a) - prio(b) || a.id - b.id)) { b.w = Math.min(maxWOf(b), free); free -= b.w; }
  nat.res.knowledge += nat.pop * 0.03 / 60; if (nat.era < 2 && nat.res.knowledge >= ERAS[nat.era + 1].need) { nat.era++; msg(nat.name + ' вступает в эпоху «' + ERAS[nat.era].n + '».'); }
  for (const b of my) if (b.type === 'res' && b.done && b.lvl < 3) { b.goodT = (b.goodT || 0) + 1; if (b.goodT >= 90 && nat.pop >= cap * 0.75) { const c = UP.res[b.lvl - 1]; if (Object.entries(c).every(([r, v]) => (nat.res[r] || 0) >= v)) { for (const [r, v] of Object.entries(c)) nat.res[r] -= v; b.lvl++; b.goodT = 0; b.era = nat.era; setDistrictMesh(b); b.mesh.userData.flagged = false; tintOwner(b); } } }
  for (const b of my) if (b.done && (b.cond ?? 100) < 45 && nat.res.wood > 30) { nat.res.wood -= 8; b.cond = 100; }
  const nr = Math.min(13, 8 + Math.floor(S.time / 120)); if (nr !== nat.borderR) { nat.borderR = nr; recomputeOwned(); }
  for (const c of my) if (c.type === 'city' && c.done) { const r = Math.min(10, 6 + Math.floor((S.time - c.founded - 60) / 120)); if (r > c.r) { c.r = r; recomputeOwned(); } } }
function botStep(dt) {
  for (const b of S.others) { if (b.type === 'ruin') continue; const nat = S.nat[b.owner]; if (!nat || !nat.alive || nat.human) continue;
    if (!b.done) { b.prog += dt / (b.build || 20); if (b.prog >= 1) { b.done = true; b.prog = 1; if (b.type === 'city' || b.type === 'outpost') { recomputeOwned(); recolor(); } else if (FIELD_T[b.type] && V && V.mask) setField(b, S.explored[b.j * N + b.i]); } continue; }
    const d = BUILD[b.type]; if (!d || b.w <= 0) continue; const mul = DIFF[S.diff].prod * (nat.starve ? 0.5 : 1); b.cond = Math.max(0, (b.cond ?? 100) - dt / 60);
    if (d.recipe) { let n = d.rate / 60 * b.w * dt * mul; for (const [r, per] of Object.entries(d.recipe.in)) n = Math.min(n, (nat.res[r] || 0) / per); if (n > 0) { for (const [r, per] of Object.entries(d.recipe.in)) nat.res[r] -= n * per; for (const [r, k] of Object.entries(d.recipe.out)) nat.res[r] = (nat.res[r] || 0) + n * k; } b.rateEma = lerp(b.rateEma, n / dt * 60, 0.04); continue; }
    if (!(d.res || d.out)) continue; const amount = d.rate / 60 * b.w * dt * mul; let t = 0;
    if (b.type === 'temple' || b.type === 'school' || d.res === 'clay') t = amount; else if (d.res === 'fert') { const f = farmFert(b.tiles); t = amount * f.avg * (0.4 + 0.6 * f.n / b.tiles.length); } else if (d.res) t = takeFrom(d.res, b, amount);
    const out = d.out || d.res; nat.res[out] = (nat.res[out] || 0) + t; b.rateEma = lerp(b.rateEma, t / dt * 60, 0.04); } }
function botUnits(nat) { return S.units.filter((u) => u.owner === nat.id && u.hp > 0 && UNITS[u.type].str > 0); }
function botRecruit(nat, defend) {
  const mil = natBuildings(nat.id).find((b) => b.type === 'military' && b.done); if (!mil || (mil.train && mil.train.length >= 2)) return;
  const pref = nat.era >= 2 ? ['knights', 'hoplites', 'swords', 'archers', 'militia'] : nat.era >= 1 ? ['hoplites', 'cavalry', 'swords', 'archers', 'militia'] : ['swords', 'archers', 'militia'];
  if (botUnits(nat).length >= 3 && !S.units.some((u) => u.owner === nat.id && u.type === 'wagon') && canRecruit(nat.id, 'wagon')[0]) { recruit(nat.id, 'wagon', mil); return; }
  for (const t of pref) if (canRecruit(nat.id, t)[0]) { recruit(nat.id, t, mil); return; } }
function playerThreat(nat) { let s = 0; for (const u of S.units) if (!u.owner && u.hp > 0 && S.owned[tileOf(u)] === nat.id + 1) s += UNITS[u.type].str; return s; }
function declareWar(nat, why) { if (nat.rel === 'war') return; nat.rel = 'war'; nat.warSince = S.time; msg(nat.name + ' (' + CHARS[nat.char].toLowerCase() + ') объявляет вам войну' + (why ? ': ' + why : '') + '!', 'warn', citiesOf(nat.id)[0] && citiesOf(nat.id)[0].k);
  for (const o of Object.values(S.nat)) if (o && o !== nat && o.alive && o.ally === nat.id && o.rel !== 'war') { o.rel = 'war'; o.warSince = S.time; msg(o.name + ' вступает в войну на стороне союзника.', 'warn'); } }
function attackPlayer(nat) { const tgts = citiesOf(0); if (!tgts.length) return; const units = botUnits(nat); if (!units.length) return; const c0 = citiesOf(nat.id)[0] || units[0];
  const tgt = tgts.sort((a, b) => Math.hypot(a.i - c0.i, a.j - c0.j) - Math.hypot(b.i - c0.i, b.j - c0.j))[0];
  for (const u of units) { u.city = tgt; order(u, tgt.i + Math.round(ihash(u.id, 1, 2) * 2 - 1), tgt.j + 2); } const wg = S.units.find((u) => u.owner === nat.id && u.type === 'wagon'); if (wg) order(wg, tgt.i, tgt.j + 4); nat.attackT = S.time; }
function botThink(nat) {
  const R = nat.res, my = natBuildings(nat.id), cnt = (t) => my.filter((b) => b.type === t).length, D = DIFF[S.diff];
  // 1. угроза и война
  const threat = playerThreat(nat);
  if (threat > 0 || nat.rel === 'war') { if (!cnt('military') && botPlace(nat, 'military')) return; botRecruit(nat, true);
    if (!nat.ally) { const other = Object.values(S.nat).find((o) => o && o !== nat && o.alive); if (other) { nat.ally = other.id; other.ally = nat.id; msg(nat.name + ' и ' + other.name + ' заключили союз против вас.', 'warn'); } }
    for (const u of botUnits(nat)) if (!u.path && !u.city) { let foe = null, fd = 1e9; for (const v of S.units) if (!v.owner && v.hp > 0) { const dd = Math.hypot(v.x - u.x, v.z - u.z); if (dd < fd) { fd = dd; foe = v; } } if (foe && fd < 16) order(u, Math.round(foe.x), Math.round(foe.z)); } }
  if (nat.rel === 'war' && botUnits(nat).length >= 3 && S.time - (nat.attackT || -999) > 120 && armyPower(nat.id) > armyPower(0) * 0.9) attackPlayer(nat);
  // 2. дерево прежде всего, потом еда
  if (!cnt('lumber') && botPlace(nat, 'lumber')) return;
  const foodBld = my.filter((b) => ['agri', 'farm', 'fisher', 'hunter', 'gatherer'].includes(b.type) && !b.done).length;
  if (!foodBld && (nat.foodNet < 1.5 || R.food < nat.pop * 2)) { for (const t of ['farm', 'fisher', 'hunter', 'gatherer', 'agri']) if (botPlace(nat, t)) return; }
  // 3. дерево, жильё, камень, глина
  if (cnt('lumber') < 1 + Math.floor(nat.pop / 25) && R.wood < 120 && botPlace(nat, 'lumber')) return;
  if (nat.char === 'aggressor' && S.time > 300 && !cnt('military') && R.wood >= 80 && botPlace(nat, 'military')) return;
  if (nat.pop >= nat.cap * 0.8 && (R.wood > 60 || nat.char !== 'aggressor') && botPlace(nat, 'res')) return;
  if (!cnt('quarry') && botPlace(nat, 'quarry')) return; if (!cnt('claypit') && botPlace(nat, 'claypit')) return;
  if (!cnt('well') && my.some((b) => b.type === 'res') && botPlace(nat, 'well')) return;
  // 4. характер
  if (nat.char === 'aggressor' || nat.char === 'cunning') {
    if (!cnt('military') && S.time > 300 && botPlace(nat, 'military')) return;
    if (!cnt('copper') && botPlace(nat, 'copper')) return; if (cnt('copper') && !cnt('sawmill') && botPlace(nat, 'sawmill')) return; if (cnt('copper') && !cnt('armory') && botPlace(nat, 'armory')) return;
    if (nat.era >= 1 && !cnt('pasture') && botPlace(nat, 'pasture')) return;
    if (botUnits(nat).reduce((a, u) => a + UNITS[u.type].men, 0) < nat.pop * (nat.char === 'aggressor' ? 0.35 : 0.2)) botRecruit(nat);
    if (nat.char === 'aggressor' && nat.rel !== 'war' && !nat.warned && S.time > D.warAfter - 300 && armyPower(nat.id) > armyPower(0)) { nat.warned = true; msg('Разведка: ' + nat.name + ' копит армию у вашей границы. Наберите войска в военном районе.', 'warn', citiesOf(nat.id)[0] && citiesOf(nat.id)[0].k); }
    if (nat.char === 'aggressor' && nat.rel !== 'war' && nat.warned && S.time > D.warAfter && armyPower(nat.id) > Math.max(20, armyPower(0) * D.ratio)) { declareWar(nat, 'армия у границы готова'); attackPlayer(nat); return; } }
  if (nat.char === 'trader') { if (!cnt('market') && S.time > 240 && botPlace(nat, 'market')) return; if (!cnt('military') && S.time > 900 && botPlace(nat, 'military')) return; if (botUnits(nat).length < 2) botRecruit(nat); }
  if (nat.char === 'builder') { if (cnt('temple') < 2 && S.time > 300 && botPlace(nat, 'temple')) return; if (nat.era >= 1 && !cnt('wonder') && !nat.wonder && botPlace(nat, 'wonder')) { msg(nat.name + ' заложили чудо света.', ''); return; } if (!cnt('military') && S.time > 1200 && botPlace(nat, 'military')) return; if (botUnits(nat).length < 2) botRecruit(nat); }
  if (nat.char !== 'builder' && cnt('temple') < 1 && S.time > 600 && botPlace(nat, 'temple')) return;
  // 5. рост: новый город
  if (R.wood > 220 && R.stone > 80 && R.food > 120 && citiesOf(nat.id).length < 3 && nat.pop > 45) { const c0 = citiesOf(nat.id)[0];
    for (let a = 0; a < 8; a++) { const ang = a / 8 * Math.PI * 2 + nat.id, i = Math.round(c0.i + Math.cos(ang) * 16), j = Math.round(c0.j + Math.sin(ang) * 16); if (botCanPlace(nat, 'city', i, j)) { for (const [r, v] of Object.entries(BUILD.city.cost)) R[r] -= v; addBotBuilding(nat, 'city', i, j, false); return; } } } }
function botSocial(nat) {
  // торговец предлагает обмен: свой избыток за чужой
  nat.offerT--; if (nat.char === 'trader' && nat.rel !== 'war' && nat.offerT <= 0) { nat.offerT = 150;
    const keys = ['food', 'wood', 'stone', 'clay', 'copper']; const give = keys.slice().sort((a, b) => (nat.res[b] || 0) - (nat.res[a] || 0))[0], want = keys.filter((r) => r !== give && (S.res[r] || 0) >= 30).sort((a, b) => (nat.res[a] || 0) - (nat.res[b] || 0))[0];
    const amt = Math.floor(Math.min(60, (nat.res[give] || 0) * 0.3)); if (amt >= 10 && want) { S.offers.push({ id: ++S.offerSeq, from: nat.id, give, ga: amt, want, wa: Math.max(5, Math.round(amt * 0.8)), t: S.time }); msg(nat.name + ' предлагает ' + amt + ' ' + RES_NAME[give].toLowerCase() + ' за ' + Math.round(amt * 0.8) + ' ' + RES_NAME[want].toLowerCase() + '. Ответ — в «Соседях» (J).', 'good'); } }
  // хитрец копирует ваши знания (у вас они не убывают)
  nat.spyT--; if (nat.char === 'cunning' && nat.spyT <= 0) { nat.spyT = 240; const stolen = Math.floor(S.res.knowledge * 0.1); if (stolen > 5) { nat.res.knowledge += stolen; msg('Лазутчики ' + nat.name + ' переписали ваши свитки: у них +' + stolen + ' знаний.', 'warn'); }
    if (!nat.ally) { const agg = Object.values(S.nat).find((o) => o && o.alive && o.char === 'aggressor'); if (agg) { nat.ally = agg.id; agg.ally = nat.id; msg(nat.name + ' тайно сблизились с ' + agg.name + '.', 'warn'); } } }
  // чудо строителя
  for (const b of natBuildings(nat.id)) if (b.type === 'wonder' && b.done && !nat.wonder) { nat.wonder = true; msg(nat.name + ' достроили чудо света.', 'warn', b.k); }
  // мир: бот соглашается, если проигрывает или устал
  if (nat.rel === 'war' && nat.peaseAsk && (armyPower(nat.id) < armyPower(0) * 0.8 || S.time - nat.warSince > 900) && nat.char !== 'aggressor') { nat.rel = 'peace'; nat.peaseAsk = false; msg(nat.name + ' соглашается на мир.', 'good'); }
  nat.peaseAsk = false; }
function botsTick() { if (!S.nat) return; for (const nat of Object.values(S.nat)) { if (!nat || !nat.alive || nat.human) continue; botEcon(nat); nat.thinkT--; if (nat.thinkT <= 0) { nat.thinkT = DIFF[S.diff].think; botThink(nat); } botSocial(nat); } holdTick();
  if (Object.values(S.nat).some((n) => n && n.alive && n.rel === 'war')) S.warT = (S.warT || 0) + 1; else S.warT = Math.max(0, (S.warT || 0) - 2); }
function diploPanel() {
  let h = '<h2>Соседи</h2>';
  for (const nat of Object.values(S.nat)) { if (!nat) continue;
    h += `<div style="border-top:1px solid var(--line);padding-top:8px;margin-top:8px"><p><span class="sw" style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${nat.color};margin-right:6px"></span><b>${esc(nat.name)}</b> · ${CHARS[nat.char]}</p>`;
    if (!nat.alive) { h += '<p style="color:var(--muted)">Покорено.</p></div>'; continue; }
    if (nat.human) { h += humanPanel(nat) + '</div>'; continue; }
    h += kv('Отношения', nat.rel === 'war' ? '<b style="color:var(--bad)">война</b>' : 'мир') + kv('Союзник', nat.ally ? S.nat[nat.ally].name : 'нет') + kv('Городов', citiesOf(nat.id).length) + kv('Эпоха', ERAS[nat.era].n) + kv('Сила армии', Math.round(armyPower(nat.id)) + ' (ваша ' + Math.round(armyPower(0)) + ')');
    h += nat.rel === 'war' ? `<button type="button" data-peace="${nat.id}">Предложить мир</button>` : `<button type="button" data-war="${nat.id}">Объявить войну</button>`;
    h += '</div>'; }
  const offers = S.offers.filter((o) => o.human ? S.nat[o.from] && S.nat[o.from].alive : S.time - o.t < 240 && S.nat[o.from].alive && S.nat[o.from].rel !== 'war');
  h += '<p style="margin-top:12px"><b>Предложения обмена</b></p>' + (offers.length ? offers.map((o) => `<div class="kv"><span>${S.nat[o.from].name}: даёт ${o.ga} ${RES_NAME[o.give].toLowerCase()} за ${o.wa} ${RES_NAME[o.want].toLowerCase()}</span></div><div class="wrow"><button type="button" data-accept="${o.id}" ${S.res[o.want] < o.wa ? 'disabled' : ''}>Принять</button><button type="button" data-decline="${o.id}">Отказать</button></div>`).join('') : (S.mp ? '<p style="color:var(--muted)">Пока нет.</p>' : '<p style="color:var(--muted)">Пока нет. Торговец предлагает сделки сам. Полноценная торговля — в В9.</p>'));
  if (S.warT >= 120) h += kv('Военная усталость', '−' + Math.min(15, Math.round(S.warT / 120)) + ' к настроению');
  return h; }
function armyPanel() {
  const sel = S.units.filter((u) => S.selUnits.includes(u.id) && u.hp > 0);
  let h = `<h2>Войска · ${sel.length} отр.</h2><p style="color:var(--muted)">Нажмите на карту — отряды пойдут туда по дорогам. Нажмите на вражеский отряд или город — атакуют.</p>`;
  h += `<div class="wrow"><button type="button" data-army="all">Все войска (V)</button><button type="button" data-army="none">Снять выбор</button></div>`;
  for (const u of sel) { const d = UNITS[u.type]; h += `<div style="border-top:1px solid var(--line);padding-top:6px;margin-top:6px"><div class="kv"><span>${d.n} · ${d.men} чел.</span><span>${u.fighting ? '<b style="color:var(--bad)">в бою</b>' : u.path ? 'в пути' : 'стоит'}</span></div>${kv('Здоровье', Math.round(u.hp) + ' из ' + d.hp)}${bar(u.hp / d.hp, u.hp / d.hp < 0.4)}${u.type === 'wagon' ? kv('Запас еды', Math.round(u.load)) : kv('Снабжение', Math.round(u.supply) + '%') + bar(u.supply / 100, u.supply < 40)}</div>`; }
  h += kv('Солдат всего', S.soldiers) + kv('Едят', (S.soldiers * 0.6).toFixed(0) + ' еды в мин из казны');
  h += '<p style="color:var(--muted)">На чужой земле снабжение тает примерно за полторы минуты; без него отряд слабеет вдвое и теряет людей. Обоз рядом кормит войска.</p>';
  return h; }
function recruitBlock(b) {
  let h = '<p style="margin-top:8px"><b>Набор войск</b> — люди уходят из рабочих</p>';
  for (const [t, d] of Object.entries(UNITS)) { if (d.tech && !has(d.tech)) continue; const [ok, why] = canRecruit(0, t);
    h += `<button type="button" data-recruit="${t}" style="width:100%;margin:3px 0;text-align:left" ${ok ? '' : 'disabled'} title="${why}">${d.n} · ${d.men} чел. · ${Object.entries(d.cost).map(([r, v]) => v + ' ' + nameOf(r).toLowerCase()).join(', ')}${ok ? '' : ' — ' + why.toLowerCase()}</button>`; }
  if (b.train && b.train.length) h += kv('В обучении', b.train.map((x) => UNITS[x.type].n + ' ' + Math.ceil(x.t) + ' с').join(', '));
  return h; }

export { makeNation, tintOwner, addBotBuilding, botStep, declareWar, botThink, botSocial, botsTick, diploPanel, armyPanel, recruitBlock };
