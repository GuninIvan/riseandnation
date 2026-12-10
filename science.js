// Стратег Гейм · science.js — В6: эпохи, знания, технологии, износ и модернизация.
import './bots.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import { N, BUILD, UP, FINITE } from './data.js';
import { S } from './mapgen.js';
import { msg, available } from './core.js';
import { costTxt, setDistrictMesh } from './city.js';
import { renderBuildList } from './ui-build.js';
import { kv, bar } from './ui-panels.js';

// ======================= В6: ЭПОХИ, ЗНАНИЯ, ИЗНОС И МОДЕРНИЗАЦИЯ =======================
const ERAS = [{ n: 'Древность', need: 0 }, { n: 'Античность', need: 300 }, { n: 'Средневековье', need: 3000 }, { n: 'Эпоха открытий', need: 30000 }];
const BRANCH = { econ: 'Экономика', soc: 'Общество', war: 'Война', sci: 'Наука' };
const TECH = [
  ['hoe', 'econ', 0, 25, 'Мотыга', 'Фермы, пастбища и аграрные районы +15%'], ['wheel', 'econ', 0, 60, 'Гончарный круг', 'Гончарная и винодельня +30%'],
  ['writing', 'soc', 0, 25, 'Письменность', 'Писцы +30%'], ['custom', 'soc', 0, 60, 'Обычаи', 'Настроение +3'],
  ['bronze', 'war', 0, 25, 'Бронзовое оружие', 'Войска сильнее на 15%'], ['palisade', 'war', 0, 60, 'Частокол', 'Города держат осаду в 1,5 раза дольше'],
  ['count', 'sci', 0, 25, 'Счёт', 'Знаний +15%'], ['calendar', 'sci', 0, 60, 'Календарь', 'Поля +10%'],
  ['mines', 'econ', 1, 150, 'Шахты', 'Из гор и рудников доступно 60% вместо 20–30%'], ['coin', 'econ', 1, 250, 'Чеканка монеты', 'Жалованье золотом привлекает в 1,5 раза сильнее, налоги золотом +50%'],
  ['aqueduct', 'soc', 1, 150, 'Акведук', 'Колодцы поят кварталы в радиусе 8'], ['lawcode', 'soc', 1, 250, 'Свод законов', 'Недовольство копится на 30% медленнее, настроение +3'],
  ['phalanx', 'war', 1, 150, 'Фаланга', 'Открывает гоплитов и конницу'], ['siege', 'war', 1, 250, 'Осадные машины', 'Открывает катапульты'],
  ['schools', 'sci', 1, 150, 'Школы', 'Открывает здание «Школа»'], ['paved', 'sci', 1, 250, 'Мощёные дороги', 'По дорогам в 1,6 раза быстрее, дальние склады ближе'],
  ['deepmines', 'econ', 2, 900, 'Глубокие шахты', 'Из гор доступно 90%'], ['windmill', 'econ', 2, 1200, 'Ветряные мельницы', 'Мельницы +50%'],
  ['guilds', 'soc', 2, 900, 'Гильдии', 'Мастерские +20%, ремесленники довольнее'], ['cathedral', 'soc', 2, 1200, 'Соборы', 'Храмы дают +10 к настроению вокруг'],
  ['knights', 'war', 2, 900, 'Рыцарство', 'Открывает рыцарей'], ['castles', 'war', 2, 1200, 'Замки', 'Города держат осаду вдвое дольше'],
  ['university', 'sci', 2, 900, 'Университеты', 'Школы дают вдвое больше знаний'], ['mechanics', 'sci', 2, 1200, 'Механика', 'Вся добыча и мастерские +10%'] ];
const has = (t) => !!(S && S.tech && S.tech[t]);
const unlocked = (t) => { const d = BUILD[t]; return !d || !d.know || (S && S.res.knowledge >= d.know); };
function unlockTick() { if (!S.unl) S.unl = {}; let fresh = null; for (const t in BUILD) { const d = BUILD[t]; if (d.know && !S.unl[t] && unlocked(t)) (fresh || (fresh = [])).push([t, d]); } if (!fresh) return; for (const [t] of fresh) S.unl[t] = 1; if (fresh.length && S.time > 2) { msg('Знания открыли: ' + fresh.map(([, d]) => d.name.toLowerCase()).join(', ') + '.', 'good'); renderBuildList(); } }
const MONUMENT = { wonder: 1, temple: 1, center: 1, city: 1, admin: 1, well: 1, outpost: 1 };
function wearMul(b) { if (!b || MONUMENT[b.type]) return 1; const gap = S.era - (b.era || 0); let m = (0.7 + 0.3 * (b.cond ?? 100) / 100) * (1 - 0.1 * gap); if (b.works && b.works.kind === 'mod') m *= 0.5; return m * techMul(b.type); }
function techMul(t) { let m = 1; if (['farm', 'agri', 'pasture', 'sheep', 'vineyard'].includes(t)) { if (has('hoe')) m *= 1.15; if (has('calendar') && (t === 'farm' || t === 'agri')) m *= 1.1; }
  if ((t === 'potter' || t === 'winery') && has('wheel')) m *= 1.3; if (t === 'temple' && has('writing')) m *= 1.3; if (t === 'mill' && has('windmill')) m *= 1.5;
  if (BUILD[t] && BUILD[t].recipe && has('guilds')) m *= 1.2; if (has('mechanics')) m *= 1.1; return m; }
function knowledgeRate() { let r = S.pop * 0.03; return r; }
function addKnowledge(x) { if (x <= 0) return; x *= has('count') ? 1.15 : 1; S.res.knowledge += x; for (const k of Object.keys(BRANCH)) S.br[k] += x * (k === S.focus ? 0.55 : 0.15); }
function scienceTick() {
  addKnowledge(knowledgeRate() / 60);
  for (const [id, br, era, need, name, eff] of TECH) if (!S.tech[id] && S.era >= era && S.br[br] >= need) { S.tech[id] = S.time; msg('Открыта технология «' + name + '»: ' + eff.toLowerCase() + '.', 'good'); onTech(id); }
  const next = ERAS[S.era + 1]; if (next && S.era < 2 && S.res.knowledge >= next.need) { S.era++; msg('Наступила ' + ERAS[S.era].n + '! Открылись новые технологии и постройки. Старые здания остались прежними — их можно модернизировать.', 'good'); renderBuildList(); }
  // износ: примерно 1% в минуту, памятники не стареют
  for (const b of S.buildings) { if (!b.done || MONUMENT[b.type] || b.type === 'ruin') continue; b.cond = Math.max(0, (b.cond ?? 100) - 1 / 60);
    if (b.cond < 40 && !b.flags.wornMsg) { b.flags.wornMsg = true; msg((BUILD[b.type] || {}).name + ' обветшало: износ ' + Math.round(100 - b.cond) + '%. Нужен ремонт.', 'warn', b.k); } if (b.cond > 60) b.flags.wornMsg = false;
    if (b.works) { b.works.t -= 1; if (b.works.t <= 0) { const w = b.works; b.works = null; S.works--; if (w.kind === 'rep') { b.cond = 100; msg('Отремонтировано: ' + (BUILD[b.type] || {}).name.toLowerCase() + '.', 'good', b.k); } else { b.era = S.era; b.cond = 100; if (BUILD[b.type] && BUILD[b.type].dist) setDistrictMesh(b); msg('Модернизировано до эпохи «' + ERAS[S.era].n + '»: ' + (BUILD[b.type] || {}).name.toLowerCase() + '.', 'good', b.k); } } } } }
function onTech(id) {
  const frac = { mines: [0.6, 0.6], deepmines: [0.9, 0.9] }[id];
  if (frac) { for (let k = 0; k < N * N; k++) { if (S.stoneAcc0[k] > 0) { const tot0 = S.stoneAcc0[k] / (S.stoneFrac || 0.2), add = tot0 * (frac[0] - (S.stoneFrac || 0.2)); S.stoneAcc[k] = Math.min(S.stone[k], S.stoneAcc[k] + add); S.stoneAcc0[k] = tot0 * frac[0]; }
      if (S.copperAcc0[k] > 0) { const tot0 = S.copperAcc0[k] / (S.copperFrac || 0.3), add = tot0 * (frac[1] - (S.copperFrac || 0.3)); S.copperAcc[k] = Math.min(S.copper[k], S.copperAcc[k] + add); S.copperAcc0[k] = tot0 * frac[1]; } }
    S.stoneFrac = frac[0]; S.copperFrac = frac[1]; for (const b of S.buildings) { const d = BUILD[b.type]; if (d && FINITE[d.res]) { b.av0 = available(d.res, b.tiles); b.flags = {}; } } }
  renderBuildList(); }
function costOf(b) { const d = BUILD[b.type] || {}; const c = Object.assign({}, d.cost || {}); if (d.dist && b.lvl > 1) for (let l = 0; l < b.lvl - 1; l++) for (const [r, v] of Object.entries(UP[b.type][l])) c[r] = (c[r] || 0) + v; return c; }
function scaled(c, f) { const o = {}; for (const [r, v] of Object.entries(c)) o[r] = Math.max(1, Math.ceil(v * f)); return o; }
function afford(c) { return Object.entries(c).every(([r, v]) => (S.res[r] ?? 0) >= v); }
function ageBlock(b) {
  if (MONUMENT[b.type]) return b.type === 'temple' && S.era > (b.era || 0) ? '<p style="color:var(--good)">Памятник: старый храм не устаревает и радует жителей как наследие.</p>' : '';
  const gap = S.era - (b.era || 0), rc = scaled(costOf(b), 0.2), mc = scaled(costOf(b), 0.5);
  let h = '<p style="margin-top:8px"><b>Возраст</b></p>' + kv('Эпоха постройки', ERAS[b.era || 0].n + (gap ? ' (отстаёт на ' + gap + ')' : '')) + kv('Износ', Math.round(100 - (b.cond ?? 100)) + '%') + bar((b.cond ?? 100) / 100, (b.cond ?? 100) < 50) + kv('Работает на', Math.round(wearMul(b) / techMul(b.type) * 100) + '%');
  if (b.works) return h + `<p><span class="tag mid">${b.works.kind === 'rep' ? 'Ремонт' : 'Модернизация'}: ещё ${Math.ceil(b.works.t)} с</span></p>`;
  const busy = S.works >= 2 ? ' disabled title="Обе бригады заняты"' : '';
  h += `<div class="wrow" style="flex-wrap:wrap"><button type="button" data-work="rep" ${(b.cond ?? 100) > 95 || !afford(rc) ? 'disabled' : busy}>Ремонт · ${costTxt(rc)} · 15 с</button>`;
  if (gap > 0) h += `<button type="button" data-work="mod" ${!afford(mc) ? 'disabled' : busy}>Модернизировать · ${costTxt(mc)} · 40 с</button>`;
  return h + `</div>${S.works >= 2 ? '<p style="color:var(--muted)">Обе строительные бригады заняты — выберите, что обновлять первым.</p>' : ''}`; }
function sciPanel() {
  const next = ERAS[S.era + 1];
  let h = `<h2>Наука и эпохи</h2><p>Знания копятся и не тратятся. Эпоха наступает, когда общий запас дойдёт до порога; каждый порог в 10 раз выше прошлого.</p>`;
  const tw = S.buildings.filter((b) => (b.type === 'temple' || b.type === 'school') && b.done), twr = tw.reduce((a, b) => a + b.rateEma, 0);
  h += `<p style="background:rgba(143,180,216,.12);border-radius:10px;padding:8px 10px"><b>Откуда знания.</b> Писцы в храмовом районе (${tw.length ? tw.length + ' шт., ' + twr.toFixed(1) + ' в мин' : 'пока ни одного — постройте храмовый район в разделе «Знания и вера»'}), школы после технологии «Школы» и понемногу само население (${knowledgeRate().toFixed(1)} в мин). Больше писцов — больше знаний; храм растёт до 6 писцов.</p>`;
  h += kv('Эпоха', ERAS[S.era].n) + kv('Знаний накоплено', Math.floor(S.res.knowledge)) + (next && S.era < 2 ? kv('До эпохи «' + next.n + '»', Math.floor(S.res.knowledge) + ' из ' + next.need) + bar(S.res.knowledge / next.need) : '<p style="color:var(--muted)">Дальше — эпохи следующих вех.</p>');
  h += '<p style="margin-top:10px"><b>Куда направить учёных</b> — эта ветка получает 55% прироста, остальные по 15%</p><div class="wrow" style="flex-wrap:wrap">' + Object.entries(BRANCH).map(([k, n]) => `<button type="button" data-focus="${k}" aria-pressed="${S.focus === k}">${n}</button>`).join('') + '</div>';
  for (const [k, n] of Object.entries(BRANCH)) { h += `<p style="margin-top:10px"><b>${n}</b> · ${Math.floor(S.br[k])} очков</p>`;
    for (const [id, br, era, need, name, eff] of TECH) if (br === k) { const open = S.tech[id]; h += `<div class="kv"><span>${open ? '✓' : era > S.era ? '🔒' : '·'} ${name} <small style="color:var(--muted)">${ERAS[era].n}, ${need}</small></span></div><div style="color:var(--muted);font-size:13px;margin:-2px 0 4px">${eff}</div>`; } }
  h += '<p style="color:var(--muted);margin-top:10px">Знания дают писцы храмов, школы и само население (понемногу).</p>';
  return h; }

export { ERAS, has, unlocked, unlockTick, MONUMENT, wearMul, addKnowledge, scienceTick, costOf, scaled, afford, ageBlock, sciPanel };
