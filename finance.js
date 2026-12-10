// Стратег Гейм · finance.js — В4: казна, налоги, жалованье, законы, распределение работников.
import './goods.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import { clamp } from './data.js';
import { S } from './mapgen.js';
import { msg, cities, freeWorkers } from './core.js';
import { maxWOf } from './city.js';
import { has } from './science.js';
import { gstat } from './goods.js';

// ======================= В4: КАЗНА, НАЛОГИ, ЖАЛОВАНЬЕ, ЗАКОНЫ =======================
const JOB_X = 0;
const JOB = { lumber: 'extract', quarry: 'extract', claypit: 'extract', copper: 'extract', goldmine: 'extract', hunter: 'extract', fisher: 'extract', gatherer: 'extract', farm: 'farm', agri: 'farm', craft: 'craft', market: 'craft', temple: 'science', military: 'army', school: 'science', pasture: 'farm', sheep: 'farm', vineyard: 'farm', mill: 'craft', bakery: 'craft', butcher: 'craft', winery: 'craft', weaver: 'craft', tailor: 'craft', sawmill: 'craft', carpenter: 'craft', potter: 'craft', smithy: 'craft', jeweler: 'craft', armory: 'craft' };
const JOB_NAME = { extract: 'Добытчики', farm: 'Земледельцы', craft: 'Мастера', science: 'Писцы', army: 'Воины' };
const JOB_BASE = { extract: 3, farm: 3, craft: 2, science: 2, army: 0 };
const TAXED = [['food', 'Зерно и еда'], ['wood', 'Дерево'], ['stone', 'Камень'], ['clay', 'Глина'], ['copper', 'Медь'], ['gold', 'Золото из жил']];
const LAWS = [
  ['longday', 'Длинный рабочий день', 'Работа +15%, настроение −10'],
  ['holidays', 'Праздники', 'Настроение +10, работа −5%, казна платит 1 еду в минуту на каждые 10 жителей'],
  ['conscript', 'Призыв', 'Воины служат без жалованья, крестьяне −8 к настроению'],
  ['cult', 'Государственный культ', 'Писцы идут в храмы охотнее, настроение +5, казна платит 2 еды в минуту'],
  ['censorship', 'Цензура', 'Недовольство нарастает вдвое медленнее, но знаний на 30% меньше, мастера −5'] ];
const totalFood = () => S.res.food + S.P.food;
function payOf(cat) { const w = S.wage[cat]; let p = JOB_BASE[cat] + (S.unpaid[cat] ? 0 : w.food + w.gold * (has('coin') ? 6 : 4)); if (cat === 'army' && S.laws.conscript) p += 4; if (cat === 'science' && S.laws.cult) p += 3; return p; }
function alloc() {
  let free = S.pop; const list = S.buildings.filter((b) => b.done && JOB[b.type]);
  for (const b of list) { b.w = 0; if (b.want == null) b.want = maxWOf(b); }
  list.sort((a, b) => payOf(JOB[b.type]) - payOf(JOB[a.type]) || a.id - b.id);
  for (const b of list) b.farHome = !b.homeConn;
  for (const b of list) { if (payOf(JOB[b.type]) <= 0 || b.farHome) continue; const t = Math.min(b.want, maxWOf(b), free); b.w = t; free -= t; } }
function corruption() { const c = cities().length, adm = S.buildings.filter((b) => b.type === 'admin' && b.done).length; return clamp((c - 1) * 0.04 - adm * 0.03, 0, 0.3); }
function finLog(kind, res, v) { const a = S.finAcc; a[kind] = a[kind] || {}; a[kind][res] = (a[kind][res] || 0) + v; }
function deposit(res, amt) {
  if (amt <= 0) return; if (res === 'gold') S.goldMined += amt;
  if (S.goods[res] != null) { S.goods[res] += amt; gstat(res, 'p', amt); return; }
  if (S.tax[res] == null) { S.res[res] += amt; return; }
  const t = S.tax[res] / 100, c = corruption(), toState = amt * t * (1 - c);
  S.res[res] += toState; S.P[res] += amt - toState; finLog('in', res, toState); }
function financeTick() {
  // жалованье
  for (const cat of Object.keys(JOB_NAME)) {
    const workers = S.buildings.reduce((a, b) => a + (JOB[b.type] === cat ? b.w : 0), 0), w = S.wage[cat], nf = workers * w.food / 60, ng = workers * w.gold / 60;
    if (S.unpaid[cat]) { const staff = S.buildings.reduce((a, b) => a + (JOB[b.type] === cat && b.done ? Math.min(b.want ?? 0, maxWOf(b)) : 0), 0);
      if (S.res.food >= staff * w.food && S.res.gold >= staff * w.gold) { S.unpaid[cat] = false; msg(JOB_NAME[cat] + ' снова получают жалованье.', 'good'); alloc(); } continue; }
    if (!nf && !ng) continue;
    if (S.res.food >= nf && S.res.gold >= ng) { S.res.food -= nf; S.res.gold -= ng; S.P.food += nf; S.P.gold += ng; finLog('out', 'food', nf); finLog('out', 'gold', ng); }
    else { S.unpaid[cat] = true; alloc(); msg('Казна пуста: ' + JOB_NAME[cat].toLowerCase() + ' не получают жалованье и уходят. Стройки стоят.', 'warn'); } }
  S.broke = Object.values(S.unpaid).some(Boolean);
  // налоги золотом: только с тех, у кого золото уже есть
  const head = Math.min(S.P.gold, S.pop * S.headTax / 60 * (has('coin') ? 1.5 : 1)); S.P.gold -= head; S.res.gold += head; finLog('in', 'gold', head);
  const mk = S.buildings.reduce((a, b) => a + (b.type === 'market' ? b.w : 0), 0), trade = Math.min(S.P.gold, mk * 0.5 * S.tradeTax / 100 / 60 * Math.min(1, S.P.gold / 5)); S.P.gold -= trade; S.res.gold += trade; finLog('in', 'gold', trade);
  const nob = Math.min(S.P.gold, S.classes.nobles * S.nobleTax / 60); S.P.gold -= nob; S.res.gold += nob; finLog('in', 'gold', nob);
  // законы
  if (S.laws.holidays) { const c = S.pop / 10 / 60; S.res.food = Math.max(0, S.res.food - c); finLog('out', 'food', c); }
  if (S.laws.cult) { S.res.food = Math.max(0, S.res.food - 2 / 60); finLog('out', 'food', 2 / 60); }
  // займ
  if (S.loan) { const L = S.loan; if (S.res.food >= L.pf / 60 && S.res.gold >= L.pg / 60) { S.res.food -= L.pf / 60; S.res.gold -= L.pg / 60; S.P.food += L.pf / 60; S.P.gold += L.pg / 60; finLog('out', 'food', L.pf / 60); finLog('out', 'gold', L.pg / 60); L.left -= 1; L.late = false; if (L.left <= 0) { S.loan = null; msg('Займ у знати выплачен.', 'good'); } } else if (!L.late) { L.late = true; msg('Нечем платить по займу: знать недовольна.', 'warn'); } }
  // настроение классов от налогов и законов
  const famine = totalFood() < S.pop * 2, matAvg = (S.tax.wood + S.tax.stone + S.tax.clay) / 3;
  const hit = { peasants: -Math.max(0, S.tax.food - 20) * 0.5 * (famine ? 2 : 1) - Math.max(0, matAvg - 30) * 0.15 - S.headTax * 60 - (S.laws.conscript ? 8 : 0),
    crafts: -S.tradeTax * 0.3 - S.headTax * 60 - Math.max(0, S.tax.copper - 50) * 0.1 - (S.laws.censorship ? 5 : 0),
    nobles: -S.nobleTax * 20 - S.headTax * 20 + (S.loan && !S.loan.late ? 5 : 0) - (S.loan && S.loan.late ? 20 : 0) };
  const tot = Math.max(1, S.pop), sh = { peasants: S.classes.peasants / tot, crafts: S.classes.crafts / tot, nobles: S.classes.nobles / tot };
  const avg = hit.peasants * sh.peasants + hit.crafts * sh.crafts + hit.nobles * sh.nobles;
  S.classTax = { peasants: hit.peasants - avg, crafts: hit.crafts - avg, nobles: hit.nobles - avg };
  const tm = [];
  if (S.tax.food > 20) tm.push(['Налог зерном ' + S.tax.food + '%' + (famine ? ' в голодный год' : ''), Math.round(-Math.max(0, S.tax.food - 20) * 0.5 * (famine ? 2 : 1) * sh.peasants)]);
  if (matAvg > 30) tm.push(['Налог материалами', Math.round(-Math.max(0, matAvg - 30) * 0.15 * sh.peasants)]);
  if (S.headTax) tm.push(['Подушный налог золотом', Math.round(-S.headTax * 60 * (sh.peasants + sh.crafts) - S.headTax * 20 * sh.nobles)]);
  if (S.tradeTax) tm.push(['Торговый налог', Math.round(-S.tradeTax * 0.3 * sh.crafts)]);
  if (S.laws.longday) tm.push(['Длинный рабочий день', -10]); if (S.laws.holidays) tm.push(['Праздники', 10]); if (S.laws.cult) tm.push(['Государственный культ', 5]); if (S.laws.conscript) tm.push(['Призыв', Math.round(-8 * sh.peasants)]);
  if (S.broke) tm.push(['Жалованье не платят', -12]);
  S.taxMood = tm.filter((x) => x[1] !== 0);
  // отчёт: каждые 60 секунд
  if (Math.floor(S.time) % 60 === 0) { S.fin = S.finAcc; S.finAcc = {}; } }
function trimWorkers() { alloc(); }
function _oldTrim() { let extra = -freeWorkers(); for (let n = S.buildings.length - 1; n >= 0 && extra > 0; n--) { const b = S.buildings[n]; const t = Math.min(b.w, extra); b.w -= t; extra -= t; } }
function upkeep() { const list = cities().sort((a, b) => a.id - b.id), out = []; list.forEach((c, n) => { if (n < 2) return; const adm = S.buildings.some((a) => a.type === 'admin' && a.done && a.city === c.id); if (!adm) out.push(c); }); return out; }

export { JOB, JOB_NAME, TAXED, LAWS, totalFood, payOf, alloc, corruption, finLog, deposit, financeTick, trimWorkers, upkeep };
