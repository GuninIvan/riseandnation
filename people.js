// Стратег Гейм · people.js — В3: население и настроение, ропот.
import './city.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import { clamp, HOUSING } from './data.js';
import { S } from './mapgen.js';
import { msg, cities, freeWorkers } from './core.js';
import { hasWater, near, settleCap, housing, setDistrictMesh } from './city.js';
import { ERAS, has } from './science.js';
import { JOB } from './finance.js';

// ======================= В3: НАСЕЛЕНИЕ И НАСТРОЕНИЕ =======================
const UNREST = ['Спокойно', 'Ропот', 'Забастовка', 'Бунт'];
function homes() { return S.buildings.filter((b) => b.done && (b.type === 'res' || b.type === 'settle')); }
function moodFactors(h) {
  const f = [];
  if (S.ration < 1) f.push(['Урезанные пайки', -25]); else if (S.ration > 1) f.push(['Двойные пайки', 10]);
  if (S.starving) f.push(['Голод', -40]);
  if (S.pop > housing()) f.push(['Теснота: жилья не хватает', -15]);
  if (h.type === 'settle') { f.push(['Тесные хижины', -4]); if (!hasWater(h)) f.push(['Нет воды рядом', -10]); }
  if (h.type === 'res') { const gap = S.era - (h.era || 0); if (gap > 0) f.push(['Устаревшие дома (' + ERAS[h.era || 0].n.toLowerCase() + '), соседи живут лучше', -8 * gap]); if ((h.cond ?? 100) < 70) f.push(['Обветшание: износ ' + Math.round(100 - h.cond) + '%', -Math.round((100 - h.cond) / 8)]); }
  for (const t of near(h, 'temple', 8)) { const g = S.era - (t.era || 0); if (g > 0) { f.push(['Древний храм рядом — наследие', 3 * g]); break; } }
  if (has('cathedral') && near(h, 'temple', 8).length) f.push(['Собор', 10]); if (has('custom')) f.push(['Обычаи', 3]); if (has('lawcode')) f.push(['Свод законов', 3]);
  if (h.type === 'res') { if (h.lvl === 2) f.push(['Хорошие дома', 5]); if (h.lvl === 3) f.push(['Добротные дома', 10]); if (!hasWater(h)) f.push(['Нет воды рядом', -10]); }
  if (near(h, 'temple', 8).length) f.push(['Храм рядом: вера', 15]);
  if (near(h, 'market', 6).length) f.push(['Рынок рядом: товары и досуг', 8]);
  if (near(h, 'military', 6).length) f.push(['Казармы рядом: безопасность', 5]);
  if (near(h, 'craft', 4).length) f.push(['Шум и дым мастерских', -10]);
  if (S.buildings.some((o) => o.done && ['quarry', 'copper', 'goldmine', 'claypit'].includes(o.type) && Math.hypot(o.i - h.i, o.j - h.j) <= 4)) f.push(['Карьер или рудник под окнами', -5]);
  const work = S.pop ? (S.pop - freeWorkers()) / S.pop : 0; if (work > 0.85) f.push(['Почти все на работе: нет отдыха', -8]);
  if (S.res.tools > 0) f.push(['Есть инструменты', 3]);
  if (S.taxMood) for (const [n, v] of S.taxMood) f.push([n, v]);
  if (S.goodsMood) for (const [n, v] of S.goodsMood) f.push([n, v]);
  if (S.warT > 60) f.push(['Военная усталость', -Math.min(15, Math.round(S.warT / 120))]);
  for (const c of S.buildings) if (c.captured && c.type !== 'ruin' && Math.hypot(c.i - h.i, c.j - h.j) <= (c.r || 8) + 2) { f.push(['Покорённые жители', -20]); break; }
  if (S.buildings.some((b) => b.type === 'wonder' && b.done)) f.push(['Чудо света', 10]);
  if (h.market === false) f.push(['Нет рынка рядом: товары не доходят', -6]);
  return f; }
function moodOf(h) { const f = moodFactors(h); return { v: clamp(50 + f.reduce((a, x) => a + x[1], 0), 0, 100), f }; }
function moodTick() {
  let sum = 0, wsum = 0;
  for (const h of homes()) { const cap = h.type === 'settle' ? settleCap(h) : HOUSING[h.lvl]; const m = moodOf(h); h.mood = m.v; sum += m.v * cap; wsum += cap; }
  S.mood = wsum ? sum / wsum : 50;
  // классы
  const crafts = S.buildings.reduce((a, b) => a + (JOB[b.type] === 'craft' ? b.w : 0), 0), nobles = S.buildings.filter((b) => b.type === 'res' && b.lvl === 3 && b.done).length * 3 + cities().length * 2;
  S.classes = { peasants: Math.max(0, S.pop - crafts - nobles), crafts, nobles: Math.min(nobles, S.pop) };
  const tax = S.classTax || {}, cg = S.classGoods || {};
  S.classMood = { peasants: clamp(S.mood - (S.ration < 1 ? 5 : 0) + (tax.peasants || 0) + (cg.peasants || 0), 0, 100), crafts: clamp(S.mood + (tax.crafts || 0) + (cg.crafts || 0), 0, 100), nobles: clamp(S.mood + (tax.nobles || 0) + (cg.nobles || 0), 0, 100) };
  // стадии недовольства: ропот → забастовка → бунт, перед бунтом два предупреждения
  const m = S.mood, st = S.unrest;
  if (st === 3) { S.riotT--; if (S.riotT <= 0) { S.unrest = 2; S.unrestT = 0; msg('Бунт стих. Причины никуда не делись — смотрите настроение кварталов.', 'warn'); } }
  else {
    const worse = (st === 0 && m < 40) || (st === 1 && m < 30) || (st === 2 && m < 20), better = (st >= 1 && m > [0, 45, 35, 25][st]);
    if (worse) { S.unrestT += (S.laws.censorship ? 0.5 : 1) * (has('lawcode') ? 0.7 : 1); const need = [20, 60, 60][st]; if (S.unrestT >= need) { S.unrest++; S.unrestT = 0; unrestMsg(); } }
    else if (better) { S.unrestT--; if (S.unrestT <= -20) { S.unrest--; S.unrestT = 0; msg(S.unrest === 0 ? 'Народ успокоился.' : 'Стало спокойнее: ' + UNREST[S.unrest].toLowerCase() + '.', 'good'); } }
    else S.unrestT = 0; }
  S.prodMul = (S.laws.longday ? 1.15 : 1) * (S.laws.holidays ? 0.95 : 1) * (S.unrest === 3 ? 0 : S.unrest === 2 ? 0.6 : S.unrest === 1 ? 0.9 : m >= 70 ? 1.1 : 1); }
function topReasons(h, n = 3) { return moodFactors(h).filter((x) => x[1] < 0).sort((a, b) => a[1] - b[1]).slice(0, n); }
function unrestMsg() {
  const worst = homes().sort((a, b) => a.mood - b.mood)[0], why = worst ? topReasons(worst).map((x) => x[0].toLowerCase()).join(', ') : '';
  if (S.unrest === 1) msg('Милорд, народ ропщет. Причины: ' + (why || 'неясны') + '. Работа идёт на 10% медленнее.', 'warn', worst && worst.k);
  if (S.unrest === 2) msg('Забастовка! Добыча упала на 40%. Если не исправить, через минуту будет бунт. Причины: ' + why + '.', 'warn', worst && worst.k);
  if (S.unrest === 3) { S.riotT = 40; const loot = Math.round(S.res.food * 0.2); S.res.food -= loot; const d = S.buildings.filter((b) => b.type === 'res' && b.done && b.lvl > 1).sort((a, b) => a.mood - b.mood)[0]; if (d) { d.lvl--; setDistrictMesh(d); }
    msg('Бунт! Работа встала на 40 секунд, разграблено ' + loot + ' еды' + (d ? ', квартал пострадал' : '') + '.', 'warn', worst && worst.k); } }

export { UNREST, homes, moodOf, moodTick, topReasons };
