// Стратег Гейм · goods.js — В5: товары и производственные цепочки.
import './science.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import { lerp, RES_NAME, BUILD, HOUSING, GOODS, GNAME, GROUP_NAME, DEMAND, CLASS_NAME } from './data.js';
import { S } from './mapgen.js';
import { msg, effAt } from './core.js';
import { settleCap } from './city.js';
import { homes } from './people.js';
import { wearMul } from './science.js';
import { kv } from './ui-panels.js';

// ======================= В5: ТОВАРЫ И ЦЕПОЧКИ =======================
const stockOf = (r) => S.goods[r] != null ? S.goods[r] : S.res[r];
function takeStock(r, x) { if (S.goods[r] != null) S.goods[r] -= x; else S.res[r] -= x; gstat(r, 'c', x); }
function gstat(r, k, x) { const g = S.gacc || (S.gacc = {}); g[r] = g[r] || { p: 0, c: 0 }; g[r][k] += x; }
function workshopStep(b, d, dt) {
  b.missing = null; let made = 0;
  if (b.w > 0 && b.conn) {
    let n = d.rate / 60 * b.w * dt * b.eff * S.prodMul * (S.starving ? 0.5 : 1) * (S.res.tools > 0 && b.type !== 'smithy' ? 1.15 : 1);
    for (const [r, per] of Object.entries(d.recipe.in)) { const can = stockOf(r) / per; if (can < n) { n = Math.max(0, can); b.missing = r; } }
    if (n > 1e-6) { for (const [r, per] of Object.entries(d.recipe.in)) takeStock(r, n * per); for (const [r, k] of Object.entries(d.recipe.out)) { if (S.goods[r] != null) S.goods[r] += n * k; else S.res[r] += n * k; gstat(r, 'p', n * k); } made = n; } }
  b.eff = effAt(b.i, b.j, b) * wearMul(b);
  b.rateEma = lerp(b.rateEma, made / dt * 60, 0.04);
  if (!b.conn && b.w > 0 && !b.flags.noRoad) { b.flags.noRoad = true; msg(d.name + ': нет дороги до склада — сырьё не доходит.', 'warn', b.k); }
  if (b.missing && b.w > 0) { if (!b.flags.miss) { b.flags.miss = true; msg(d.name + ' простаивает: не хватает — ' + nameOf(b.missing).toLowerCase() + '.', 'warn', b.k); } } else b.flags.miss = false; }
function nameOf(r) { return GNAME[r] || RES_NAME[r] || r; }
function marketAccess(h) { if (h.type === 'center' || h.type === 'city') return true; return S.buildings.some((m) => m.done && ((m.type === 'market' && Math.hypot(m.i - h.i, m.j - h.j) <= 10) || ((m.type === 'center' || m.type === 'city') && Math.hypot(m.i - h.i, m.j - h.j) <= 7))); }
function goodsTick() {
  // доля населения, до которой товары доходят (через рынок или центр)
  let acc = 0, tot = 0; for (const h of homes()) { const cap = h.type === 'settle' ? settleCap(h) : HOUSING[h.lvl]; tot += cap; h.market = marketAccess(h); if (h.market) acc += cap; }
  const share = tot ? acc / tot : 1; S.marketShare = share;
  for (const [cl, dem] of Object.entries(DEMAND)) { S.sat[cl] = S.sat[cl] || {};
    for (const [g, per] of Object.entries(dem)) { const need = (S.classes[cl] || 0) * per / 60; if (need <= 0) { S.sat[cl][g] = 1; continue; } const got = Math.min(stockOf(g), need * share);
      if (got > 0) takeStock(g, got); if (g === 'bread' || g === 'meat') S.P.food += got; S.sat[cl][g] = lerp(S.sat[cl][g] ?? 0, got / need, 0.1); } }
  // порча еды: посуда и амфоры её уменьшают
  const keep = S.goods.pottery > 10 ? 0.5 : 1, sp = (x) => x * 0.006 / 60 * keep;
  for (const r of ['bread', 'meat']) S.goods[r] -= sp(S.goods[r]); S.res.food -= sp(S.res.food) * 0.5; S.P.food -= sp(S.P.food) * 0.5;
  // статистика раз в 30 секунд
  if (Math.floor(S.time) % 30 === 0) { S.gstat = {}; for (const [r, v] of Object.entries(S.gacc || {})) S.gstat[r] = { p: v.p * 2, c: v.c * 2 }; S.gacc = {}; }
  // настроение: стол и вещи для всех, особые запросы по классам
  const avg = (g) => { let s = 0, n = 0; for (const cl of Object.keys(DEMAND)) if (DEMAND[cl][g] && S.classes[cl]) { s += ((S.sat[cl] || {})[g] ?? 0) * S.classes[cl]; n += S.classes[cl]; } return n ? s / n : 0; };
  const gm = []; if (avg('bread') > 0.5) gm.push(['Хлеб на столе', 4]); if (avg('meat') > 0.5) gm.push(['Мясо на столе', 4]); if (avg('pottery') > 0.5) gm.push(['Посуда в доме', 3]); if (avg('clothes') > 0.5) gm.push(['Тёплая одежда', 3]);
  S.goodsMood = gm;
  const cm = { peasants: 0, crafts: 0, nobles: 0 }, cr = { peasants: [], crafts: [], nobles: [] };
  for (const [cl, dem] of Object.entries(DEMAND)) for (const g of Object.keys(dem)) { if (['bread', 'meat', 'pottery', 'clothes'].includes(g)) continue; const sat = S.sat[cl][g] ?? 0; if (sat < 0.5) { cm[cl] -= 6; cr[cl].push(GNAME[g].toLowerCase()); } else cm[cl] += 3; }
  S.classGoods = cm; S.classMiss = cr; }
function goodsPanel(sel) {
  let h = '<h2>Товары</h2>';
  if (sel) { const makers = Object.entries(BUILD).filter(([, d]) => (d.recipe && d.recipe.out[sel] != null) || d.out === sel), users = Object.entries(BUILD).filter(([, d]) => d.recipe && d.recipe.in[sel] != null), st = S.gstat[sel] || { p: 0, c: 0 };
    h += `<p><button type="button" data-good="">← Все товары</button></p><p><b>${nameOf(sel)}</b></p>` + kv('На складе', Math.floor(stockOf(sel))) + kv('Делают в минуту', st.p.toFixed(1)) + kv('Расходуют в минуту', st.c.toFixed(1));
    const who = Object.entries(DEMAND).filter(([, d]) => d[sel]).map(([cl]) => CLASS_NAME[cl] + ' (' + Math.round(((S.sat[cl] || {})[sel] ?? 0) * 100) + '%)'); if (who.length) h += '<p style="margin:6px 0"><span style="color:var(--muted)">Нужно:</span> ' + who.join(', ') + '</p>';
    h += '<p style="margin-top:8px"><b>Кто делает</b></p>';
    for (const [t, d] of makers) { const bs = S.buildings.filter((b) => b.type === t && b.type !== 'ruin');
      h += `<div class="kv"><span>${d.name}${d.recipe ? ' · из ' + Object.keys(d.recipe.in).map((r) => `<a href="#" data-good="${r}" style="color:var(--gold)">${nameOf(r).toLowerCase()}</a>`).join(' и ') : ''}</span><span>${bs.length ? bs.length + ' шт.' : 'нет'}</span></div>`;
      for (const b of bs) h += `<div class="kv" style="padding-left:12px"><a href="#" data-goto="${b.id}" style="color:var(--ink)">${d.name} №${b.id}</a><span>${!b.done ? 'строится' : !b.conn ? '<b style="color:var(--bad)">нет дороги</b>' : b.w === 0 ? '<b style="color:var(--bad)">нет работников</b>' : b.missing ? '<b style="color:var(--bad)">нет: ' + nameOf(b.missing).toLowerCase() + '</b>' : b.rateEma.toFixed(1) + ' в мин'}</span></div>`; }
    if (!makers.length) h += '<p style="color:var(--muted)">Это сырьё — его добывают на карте.</p>';
    if (users.length) h += '<p style="margin-top:8px"><b>Куда идёт</b></p>' + users.map(([, d]) => kv(d.name, Object.keys(d.recipe.out).map(nameOf).join(', ').toLowerCase())).join('');
    return h; }
  h += `<p style="color:var(--muted)">Товары доходят до домов через рынок или центр города. Сейчас доступ у ${Math.round((S.marketShare ?? 1) * 100)}% жителей. Нажмите на товар, чтобы увидеть, кто его делает и чего не хватает.</p>`;
  let last = null;
  for (const [g, n, grp] of GOODS) { if (grp !== last) { last = grp; h += `<p style="margin-top:10px"><b>${GROUP_NAME[grp]}</b></p>`; } const st = S.gstat[g] || { p: 0, c: 0 }, short = Object.entries(DEMAND).some(([cl, d]) => d[g] && S.classes[cl] && ((S.sat[cl] || {})[g] ?? 0) < 0.5) || (st.c > st.p * 1.05 && stockOf(g) < 20);
    h += `<a href="#" data-good="${g}" class="kv" style="color:var(--ink);text-decoration:none"><span>${short ? '⚠ ' : ''}${n}</span><span>${Math.floor(stockOf(g))} · <small style="color:${st.p - st.c < 0 ? 'var(--bad)' : 'var(--good)'}">${st.p - st.c >= 0 ? '+' : ''}${(st.p - st.c).toFixed(1)}/мин</small></span></a>`; }
  h += '<p style="margin-top:10px"><b>Чего не хватает классам</b></p>' + Object.keys(DEMAND).map((cl) => kv(CLASS_NAME[cl], (S.classMiss && S.classMiss[cl].length) ? S.classMiss[cl].join(', ') : 'всё есть')).join('');
  return h; }

export { stockOf, takeStock, gstat, workshopStep, nameOf, goodsTick, goodsPanel };
