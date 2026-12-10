// Стратег Гейм · ui-panels.js — Интерфейс: лента уведомлений, журнал, баннер, листы, боковая панель (renderSide).
import './ui-build.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import * as THREE from 'three';
import { clamp, N, GAMECAP, RES_NAME, BUILD, HOUSING, LVL, CLASS_NAME, FINITE, RENEW, RES_LABEL } from './data.js';
import { S } from './mapgen.js';
import { MOBILE, controls, wx, wz, hAt } from './gfx.js';
import { V } from './gfx-world.js';
import { UI, msg, fmtT, cities, recomputeOwned, canPlace, available, farmFert, freeWorkers } from './core.js';
import { maxWOf, recomputeConn, appeal, housing, conditions, settleCap } from './city.js';
import { UNREST, moodOf, topReasons } from './people.js';
import { CHARS, cityMaxHp, recruit } from './army.js';
import { botSocial, diploPanel, armyPanel, recruitBlock } from './bots.js';
import { costOf, scaled, afford, ageBlock, sciPanel } from './science.js';
import { stockOf, nameOf, goodsPanel } from './goods.js';
import { JOB, JOB_NAME, TAXED, LAWS, payOf, alloc, corruption, upkeep } from './finance.js';
import { sustainable, overUse } from './sim.js';
import { side, tip, sideW, renderRes, renderAdv } from './ui.js';
import { renderBuildList } from './ui-build.js';
import { openFin, openGoods, selectAll, toggleLayer, build, flyTo } from './ui-input.js';
import { newGame } from './start.js';
import { sendEv, netAcceptOffer, netSideClick } from './net-sync.js';

const feedEl = document.getElementById('feed'); let unread = 0;
function note(text, cls = '') { feedPush({ text, cls, at: null }); }
function feedPush(m) { if (!m) return; const el = document.createElement('div'); el.className = 'note ' + (m.cls || ''); el.innerHTML = `<span class="ni">${m.cls === 'warn' ? '⚠️' : m.cls === 'good' ? '✅' : m.cls === 'chat' ? '💬' : '📣'}</span><span>${m.text}</span>`;
  el.addEventListener('click', () => { if (m.at != null) flyTo(m.at % N, (m.at / N) | 0); el.remove(); }); feedEl.appendChild(el);
  while (feedEl.children.length > (MOBILE ? 2 : 3)) feedEl.firstChild.remove();
  let hold = false; el.addEventListener('mouseenter', () => { hold = true; }); el.addEventListener('mouseleave', () => { hold = false; });
  const life = m.cls === 'warn' ? 12000 : m.cls === 'chat' ? 14000 : 7000, kill = () => { if (hold) { setTimeout(kill, 1500); return; } el.classList.add('out'); setTimeout(() => el.remove(), 380); }; setTimeout(kill, life);
  if (!document.body.dataset.log) { unread++; const bd = document.getElementById('logBadge'); bd.textContent = unread > 9 ? '9+' : unread; bd.hidden = false; } }
function toggleLog(on) { const show = on ?? !document.body.dataset.log; if (show) { document.body.dataset.log = '1'; UI.buildCat = null; renderBuildList(true); unread = 0; document.getElementById('logBadge').hidden = true; renderAdv(); } else delete document.body.dataset.log; }
document.getElementById('logBtn').addEventListener('click', () => toggleLog());
document.getElementById('advClose').addEventListener('click', () => toggleLog(false));
function setMode(m) { UI.mode = m; UI.pending = null; const roadM = m === 'road' || m === 'unroad'; controls.mouseButtons.LEFT = roadM ? null : THREE.MOUSE.PAN; controls.touches.ONE = roadM ? null : THREE.TOUCH.PAN; V.ghost.visible = V.ghostRing.visible = false; tip.style.display = 'none'; renderBuildList(); if (!m) delete document.body.dataset.banner; }
const bannerText = document.getElementById('bannerText'), bannerOk = document.getElementById('bannerOk');
function showBanner() { if (!UI.mode) return; document.body.dataset.banner = '1';
  if (UI.mode === 'scout') { bannerText.textContent = 'Разведчик: коснитесь места на карте.'; bannerOk.style.display = 'none'; return; }
  if (UI.mode === 'road' || UI.mode === 'unroad') { bannerText.innerHTML = UI.mode === 'road' ? '<b>Дорога</b>: ведите пальцем по карте. 2 дерева за клетку, мост через реку — 6 дерева и 4 камня. Двумя пальцами — двигать карту.' : '<b>Убрать дорогу</b>: ведите пальцем по дороге.'; bannerOk.style.display = 'none'; document.getElementById('bannerNo').textContent = 'Готово'; return; }
  document.getElementById('bannerNo').textContent = 'Отмена';
  const d = BUILD[UI.mode]; bannerOk.style.display = '';
  if (!UI.pending) { bannerText.innerHTML = `<b>${d.name}</b>: коснитесь клетки на карте. ${d.need}.`; bannerOk.disabled = true; return; }
  const [ok, why] = canPlace(UI.mode, UI.pending.i, UI.pending.j); bannerText.innerHTML = `<b>${d.name}</b>: ${why}`; bannerOk.disabled = !ok; }
bannerOk.addEventListener('click', () => { if (!UI.pending || !UI.mode) return; const p = UI.pending; UI.pending = null; UI.mode && build(p); });
document.getElementById('bannerNo').addEventListener('click', () => setMode(null));
function openSheet(n) { if (n === 'build') { if (!UI.buildCat) UI.buildCat = 'food'; renderBuildList(true); } if (!n || document.body.dataset.sheet === n) delete document.body.dataset.sheet; else document.body.dataset.sheet = n; document.querySelectorAll('.tabbar button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sheet === document.body.dataset.sheet))); }
document.querySelectorAll('.tabbar button').forEach((b) => b.addEventListener('click', () => { if (b.dataset.sheet === 'build') setMode(null); if (b.dataset.sheet === 'fin') return openFin(); if (b.dataset.sheet === 'goods') return openGoods(); openSheet(b.dataset.sheet); }));
document.getElementById('layerBtn2').addEventListener('click', () => toggleLayer());
document.getElementById('newMap2').addEventListener('click', () => { openSheet(null); newGame(Math.floor(Math.random() * 1e9)); });

function nationPanel(h) {
  let x = '<p style="margin-top:10px"><b>Народ</b></p>' + kv('Настроение страны', Math.round(S.mood) + ' · ' + UNREST[S.unrest]) + bar(S.mood / 100, S.mood < 40);
  x += Object.keys(CLASS_NAME).map((cl) => kv(CLASS_NAME[cl], S.classes[cl] + ' · настроение ' + Math.round(S.classMood[cl])) + (S.classMiss && S.classMiss[cl].length ? `<div style="color:var(--bad);font-size:13px;margin:-2px 0 4px">Не хватает: ${S.classMiss[cl].join(', ')}</div>` : '')).join('');
  x += `<p style="margin-top:8px"><b>Пайки</b> · едят ${(S.pop * 0.4 * S.ration).toFixed(0)} еды в мин</p><div class="wrow">${[[0.5, 'Половинные'], [1, 'Обычные'], [1.5, 'Двойные']].map(([r, n]) => `<button type="button" data-ration="${r}" aria-pressed="${S.ration === r}">${n}</button>`).join('')}</div>`;
  const rs = topReasons(h); x += '<p style="margin-top:8px"><b>Почему недовольны здесь</b></p>' + (rs.length ? rs.map(([n, v]) => kv(n, v)).join('') : '<p style="color:var(--muted)">Жалоб нет.</p>');
  return x; }
function districtPanel(b, d) {
  let h = '';
  const cs = conditions(b), bad = cs.find((x) => x.basic && !x.ok);
  h += `<p>${bad ? '<span class="tag bad">Упадок через ' + Math.max(0, 90 - b.badT) + ' с</span>' : b.lvl >= 3 ? '<span class="tag ok">Максимальная плотность</span>' : cs.every((x) => x.ok) ? '<span class="tag ok">Растёт: ' + Math.round(b.goodT / 30 * 100) + '%</span>' : '<span class="tag mid">Ждёт условий для роста</span>'}</p>`;
  h += '<p style="margin-top:8px"><b>Условия</b></p>' + cs.map((x) => `<div class="kv"><span>${x.ok ? '✓' : '✕'} ${x.n}</span></div>`).join('');
  if (b.type === 'res') { const a = appeal(b), m = moodOf(b); h += kv('Жильё', HOUSING[b.lvl] + ' мест') + kv('Настроение квартала', Math.round(m.v)) + bar(m.v / 100, m.v < 40);
    const rs = topReasons(b); h += '<p style="margin-top:8px"><b>Главные причины недовольства</b></p>' + (rs.length ? rs.map(([n, v]) => kv(n, v)).join('') : '<p style="color:var(--muted)">Жалоб нет.</p>');
    const pl = m.f.filter((x) => x[1] > 0); if (pl.length) h += '<p style="margin-top:8px"><b>Что радует</b></p>' + pl.map(([n, v]) => kv(n, '+' + v)).join(''); h += '<p style="margin-top:8px"><b>Привлекательность</b></p>' + (a.f.length ? a.f.map(([n, v]) => kv(n, (v > 0 ? '+' : '') + v)).join('') : '<p style="color:var(--muted)">Ничего не влияет. Храм и рынок рядом поднимут её, мастерские и казармы опустят.</p>'); }
  else { const mw = maxWOf(b); h += `<div class="wrow"><button type="button" data-w="-1" aria-label="Убрать работника">−</button><b>${b.want ?? b.w} / ${mw}</b><button type="button" data-w="1" aria-label="Добавить место">+</button><span style="color:var(--muted)">штат, работают ${b.w}</span></div>${staffNote(b)}`;
    if (d.out) h += kv('Даёт', b.rateEma.toFixed(1) + ' ' + (d.out === 'tools' ? 'инструментов' : RES_NAME[d.out].toLowerCase()) + ' в мин');
    if (b.type === 'craft') h += '<p style="color:var(--muted)">Инструмент = 1 дерево + 0,5 меди (или 1 камень, но вдвое хуже). Инструменты ускоряют всю добычу на 25%.</p>';
    if (b.type === 'market') h += '<p style="color:var(--muted)">Торговля с соседями — в «Соседях» (J), полноценная — в В9.</p>'; if (b.type === 'military' && b.done) h += recruitBlock(b); }
  if (!b.conn && b.buf > 0) h += kv('Копится на месте', Math.floor(b.buf));
  h += `${ageBlock(b)}<p><button type="button" data-demolish>Снести (вернётся половина материалов)</button></p>`;
  return h; }
function staffNote(b) { const cat = JOB[b.type]; if (!cat) return ''; const pay = payOf(cat);
  if (b.farHome) return '<p style="color:var(--bad)">Нет дороги до жилья — некому работать. Проведите дорогу от здания к поселению или жилому району; длина не важна.</p>';
  if (pay <= 0) return `<p style="color:var(--bad)">${JOB_NAME[cat]} без жалованья не работают. Назначьте плату в «Казне».</p>`;
  if (b.w < Math.min(b.want ?? 0, maxWOf(b))) { const better = Object.keys(JOB_NAME).filter((c) => payOf(c) > pay).map((c) => JOB_NAME[c].toLowerCase()); return `<p style="color:var(--gold)">Не хватает людей${better.length ? ': больше платят — ' + better.join(', ') : ': все заняты'}.</p>`; }
  return `<p style="color:var(--muted)">${JOB_NAME[cat]}: привлекательность работы ${pay}.</p>`; }
function finPanel() {
  const f = S.fin, row = (r) => { const i = (f.in && f.in[r]) || 0, o = (f.out && f.out[r]) || 0; return `<div class="kv"><span>${RES_NAME[r]}</span><span>${Math.floor(S.res[r])} · у народа ${Math.floor(S.P[r] || 0)} · <small style="color:${i - o < 0 ? 'var(--bad)' : 'var(--good)'}">${i - o >= 0 ? '+' : ''}${(i - o).toFixed(0)}/мин</small></span></div>`; };
  let h = '<h2>Казна</h2><p style="color:var(--muted)">Ничего не берётся из воздуха: в казну идёт налог с добычи, народу остаётся остальное. Жилые кварталы растут на запасы народа.</p>';
  h += '<p><b>Запасы: казна · у народа · за минуту</b></p>' + ['food', 'wood', 'stone', 'clay', 'copper', 'gold'].map(row).join('');
  const net = (r) => ((f.in && f.in[r]) || 0) - ((f.out && f.out[r]) || 0);
  h += kv('Прогноз еды в казне через 5 мин', Math.max(0, Math.round(S.res.food + net('food') * 5))) + kv('Прогноз золота через 5 мин', Math.max(0, Math.round(S.res.gold + net('gold') * 5)));
  h += kv('Золото в обороте', Math.floor(S.res.gold + S.P.gold) + ' (добыто в жилах ' + Math.floor(S.goldMined) + ')') + kv('Коррупция', Math.round(corruption() * 100) + '% налогов') + (S.broke ? '<p style="color:var(--bad)">Казна не может платить: стройки стоят, работники уходят.</p>' : '');
  const pm = (k, v, step, unit) => `<span class="wrow" style="margin:0;gap:4px"><button type="button" data-fin="${k}" data-d="${-step}" aria-label="Меньше">−</button><b style="min-width:58px">${v}${unit}</b><button type="button" data-fin="${k}" data-d="${step}" aria-label="Больше">+</button></span>`;
  h += '<p style="margin-top:12px"><b>Налог натурой</b> — крестьяне злятся, если зерна берут больше 20%, в голод вдвое сильнее</p>' + TAXED.map(([r, n]) => `<div class="kv" style="align-items:center"><span>${n}</span>${pm('tax.' + r, S.tax[r], 10, '%')}</div>`).join('');
  h += '<p style="margin-top:12px"><b>Налоги золотом</b> — только с тех, у кого оно есть</p>' + `<div class="kv" style="align-items:center"><span>Подушный, в мин с человека · все классы</span>${pm('headTax', S.headTax.toFixed(2), 0.05, '')}</div><div class="kv" style="align-items:center"><span>Торговый · мастера</span>${pm('tradeTax', S.tradeTax, 10, '%')}</div><div class="kv" style="align-items:center"><span>Со знати, в мин с человека</span>${pm('nobleTax', S.nobleTax.toFixed(1), 0.5, '')}</div>`;
  h += '<p style="margin-top:12px"><b>Жалованье в минуту на работника</b> — люди идут туда, где платят больше</p>' + Object.keys(JOB_NAME).map((c) => { const n = S.buildings.reduce((a, b) => a + (JOB[b.type] === c ? b.w : 0), 0); return `<div style="border-top:1px solid var(--line);padding-top:6px;margin-top:6px"><div class="kv"><span>${JOB_NAME[c]} · ${n} чел.${S.unpaid[c] ? ' · <b style="color:var(--bad)">не платят</b>' : ''}</span><span>привлекательность ${payOf(c)}</span></div><div class="kv" style="align-items:center"><span>Едой</span>${pm('wage.' + c + '.food', S.wage[c].food, 1, '')}</div><div class="kv" style="align-items:center"><span>Золотом</span>${pm('wage.' + c + '.gold', S.wage[c].gold.toFixed(1), 0.5, '')}</div></div>`; }).join('');
  h += '<p style="margin-top:12px"><b>Законы</b></p>' + `<div class="kv"><span>Пайки</span><span>${S.ration < 1 ? 'половинные' : S.ration > 1 ? 'двойные' : 'обычные'}</span></div><div class="wrow">${[[0.5, 'Половинные'], [1, 'Обычные'], [1.5, 'Двойные']].map(([r, n]) => `<button type="button" data-ration="${r}" aria-pressed="${S.ration === r}">${n}</button>`).join('')}</div>`
    + LAWS.map(([k, n, t]) => `<div style="margin:6px 0"><button type="button" data-law="${k}" aria-pressed="${!!S.laws[k]}" style="width:100%;text-align:left">${S.laws[k] ? '✓ ' : ''}${n}</button><div style="color:var(--muted);font-size:13px;margin-top:2px">${t}</div></div>`).join('');
  h += '<p style="margin-top:12px"><b>Займ у знати</b></p>' + (S.loan ? kv('Осталось выплат', S.loan.left + ' мин по ' + S.loan.pf + ' еды и ' + S.loan.pg + ' золота') : `<p style="color:var(--muted)">Знать даст половину своих запасов еды и золота (у народа сейчас ${Math.floor(S.P.food)} еды и ${Math.floor(S.P.gold)} золота), а вернуть надо на 20% больше за 10 минут.</p><button type="button" data-loan>Взять займ</button>`);
  return h; }
function kv(a, b) { return `<div class="kv"><span>${a}</span><span>${b}</span></div>`; }
function bar(p, bad) { return `<div class="bar"><i style="width:${Math.round(clamp(p) * 100)}%;background:${bad ? 'var(--bad)' : 'var(--good)'}"></i></div>`; }
function renderSide() {
  if (UI.selected && UI.selected.diplo && document.activeElement && side.contains(document.activeElement) && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) return;
  if (UI.selected && UI.selected.fin) { sideW.innerHTML = finPanel(); V.ring.visible = false; return; }
  if (UI.selected && UI.selected.army) { sideW.innerHTML = armyPanel(); V.ring.visible = false; return; }
  if (UI.selected && UI.selected.diplo) { sideW.innerHTML = diploPanel(); V.ring.visible = false; return; }
  if (UI.selected && UI.selected.foreign != null) { const b = S.others[UI.selected.foreign], n = S.nat[b.owner]; sideW.innerHTML = `<h2>${(BUILD[b.type] || { name: b.name || 'Центр' }).name}</h2><p>Принадлежит: <b style="color:${n.color}">${n.name}</b> · ${CHARS[n.char]}</p>` + ((b.type === 'center' || b.type === 'city') ? kv('Прочность', Math.round(b.hp ?? cityMaxHp(b)) + ' из ' + Math.round(cityMaxHp(b))) + '<p style="color:var(--muted)">Чтобы захватить, выберите войска и нажмите на этот город во время войны.</p>' : ''); V.ring.visible = false; return; }
  if (UI.selected && UI.selected.sci) { sideW.innerHTML = sciPanel(); V.ring.visible = false; return; }
  if (UI.selected && UI.selected.goods) { sideW.innerHTML = goodsPanel(UI.selected.good); V.ring.visible = false; return; }
  if (!UI.selected) { sideW.innerHTML = '<h2>Выбрано</h2><p style="color:var(--muted)">Нажмите на клетку или здание. Перетаскивание двигает карту.</p>'; V.ring.visible = false; return; }
  if (UI.selected.b != null) {
    const b = S.buildings[UI.selected.b], d = BUILD[b.type];
    V.ring.visible = true; const R = d ? d.R || 1.5 : S.borderR; V.ring.scale.setScalar(R + 0.5); V.ring.position.set(wx(b.i), hAt(b.k) + 0.15, wz(b.j));
    if (b.type === 'center' || b.type === 'city') { const up = upkeep(), cs = cities(); const nextGrow = b.type === 'center' && S.borderR < 13 ? 120 - (S.time % 120) : null; sideW.innerHTML = `<h2>${b.name}</h2><p>${b.type === 'center' ? 'Склад и граница. Границы растут: +1 клетка в 2 минуты, до 13.' : b.done ? 'Склад и свои границы: +1 клетка в 2 минуты, до 10.' : 'Строится: ' + Math.round(b.prog * 100) + '%'}</p>${kv('Радиус границ', (b.type === 'center' ? S.borderR : b.r) + ' кл.')}${nextGrow ? kv('Следующее расширение', 'через ' + fmtT(nextGrow)) : ''}<p style="color:var(--muted)">Граница — цветная полоса по краю вашей земли. Строить можно только внутри. Чтобы расширить: ждать роста центра (до 13 клеток), ставить заставы (+6 клеток вокруг) или основывать новые города.</p>${kv('Население страны', S.pop + ' из ' + housing() + ' мест')}<p style="color:var(--muted)">Люди живут в поселениях и жилых районах. Поселение — 10 дерева, 10 жителей (без воды рядом — 5). Работают только здания, от которых есть дорога до жилья (длина не важна).</p>${kv('Свободных рук', freeWorkers())}${kv('Едят', (S.pop * 0.4).toFixed(0) + ' еды в мин')}${kv('Городов', cs.length)}${kv('Платных городов', up.length ? up.length + ' × (3 еды + 2 дерева в мин)' : 'нет')}<p style="color:var(--muted)">Первые два города бесплатны. С третьего каждый город стоит содержания, пока в нём нет администрации.</p>${nationPanel(b)}`; return; }
    let h = `<h2>${d.name}${d.dist ? ' · ' + LVL[b.lvl] : ''}</h2>`;
    if (!b.done) { h += `<p>Строится</p>${bar(b.prog)}${kv('Готово через', Math.ceil((1 - b.prog) * 20) + ' с')}`; sideW.innerHTML = h; return; }
    if (b.type === 'outpost') { sideW.innerHTML = h + '<p>Держит границу радиусом 6 клеток и служит складом: добыча рядом с ней не теряет в эффективности.</p>'; return; }
    if (b.type === 'well') { sideW.innerHTML = h + '<p>Даёт воду жилым районам в радиусе 4 клеток.</p>'; return; }
    if (b.type === 'settle') { const cap = settleCap(b); sideW.innerHTML = h + `<p>${cap >= 10 ? '<span class="tag ok">💧 Вода рядом</span>' : '<span class="tag bad">Нет воды рядом</span>'}</p>` + kv('Живут', cap + ' чел.')
      + (cap < 10 ? '<p style="color:var(--muted)">У реки, озера или колодца поселение вмещает 10 человек, без воды — 5.</p>' : '') + `${ageBlock(b)}<p><button type="button" data-demolish>Снести (вернётся половина материалов)</button></p>`; return; }
    if (b.type === 'wonder') { sideW.innerHTML = h + '<p>😊 +10 к настроению всей страны. Одно на нацию.</p>'; return; }
    if (b.type === 'admin') { const c = S.buildings[b.city]; sideW.innerHTML = h + `<p>Управляет городом «${c ? c.name : '?'}»: этот город больше не стоит содержания.</p>`; return; }
    if (d.dist) { sideW.innerHTML = h + districtPanel(b, d); return; }
    if (d.recipe) { const st = !b.conn ? '<span class="tag bad">Нет дороги до склада</span>' : b.w === 0 ? '<span class="tag mid">Нет работников</span>' : b.missing ? '<span class="tag bad">Не хватает: ' + nameOf(b.missing).toLowerCase() + '</span>' : '<span class="tag ok">Работает</span>';
      h += `<p>${st}</p><p>${Object.entries(d.recipe.in).map(([r, v]) => v + ' ' + nameOf(r).toLowerCase()).join(' + ')} → ${Object.entries(d.recipe.out).map(([r, v]) => v + ' ' + nameOf(r).toLowerCase()).join(' + ')}</p>`;
      h += `<div class="wrow"><button type="button" data-w="-1" aria-label="Убрать место">−</button><b>${b.want ?? b.w} / ${maxWOf(b)}</b><button type="button" data-w="1" aria-label="Добавить место">+</button><span style="color:var(--muted)">штат, работают ${b.w}</span></div>${staffNote(b)}`;
      h += kv('Делает', b.rateEma.toFixed(1) + ' в мин') + '<p style="margin-top:6px"><b>Сырьё на складе</b></p>' + Object.keys(d.recipe.in).map((r) => `<a href="#" data-good="${r}" class="kv" style="color:var(--ink)"><span>${nameOf(r)}</span><span>${Math.floor(stockOf(r))} →</span></a>`).join('');
      h += `${ageBlock(b)}<p><button type="button" data-demolish>Снести (вернётся половина материалов)</button></p>`; sideW.innerHTML = h; return; }
    const av = d.res === 'clay' ? Infinity : d.res === 'fert' ? null : available(d.res, b.tiles);
    let st;
    if (b.w === 0) st = '<span class="tag mid">Нет работников</span>';
    else if (av !== null && av < 0.5) st = '<span class="tag bad">Простаивает: ' + (FINITE[d.res] ? 'залежь исчерпана' : 'ресурс кончился') + '</span>';
    else if (RENEW[d.res]) st = overUse(b) ? '<span class="tag bad">На износ</span>' : '<span class="tag ok">Устойчиво</span>';
    else st = '<span class="tag ok">Работает</span>';
    if (!b.conn) st = '<span class="tag bad">Нет дороги до склада</span> ' + st;
    h += `<p>${st}</p><div class="wrow"><button type="button" data-w="-1" aria-label="Убрать работника">−</button><b>${b.want ?? b.w}</b><button type="button" data-w="1" aria-label="Добавить место">+</button><span style="color:var(--muted)">штат, работают ${b.w}</span></div>${staffNote(b)}`;
    h += kv('Добыча', b.rateEma.toFixed(1) + ' ' + nameOf(d.out).toLowerCase() + ' в мин') + kv('Удалённость от склада', Math.round(b.eff * 100) + '%');
    if (RENEW[d.res]) { const tot = b.tiles.reduce((a, k) => a + (d.res === 'wood' ? S.woodCap[k] : d.res === 'game' ? (S.woodCap[k] > 0 ? GAMECAP : 0) : d.res === 'fish' ? S.fishCap[k] : S.berriesCap[k]), 0);
      h += kv(RES_LABEL[d.res] + ' в округе', Math.round(av) + ' из ' + Math.round(tot)) + bar(av / Math.max(tot, 1), av / tot < 0.3) + kv('Отрастает', b.regen.toFixed(1) + ' в мин');
      const su = sustainable(b); h += kv('Можно брать без истощения', su.msy.toFixed(0) + ' в мин') + `<p style="color:${b.want > su.workers ? 'var(--bad)' : 'var(--good)'}">Устойчиво — до ${su.workers} работников. ${b.want > su.workers ? 'Сейчас больше: угодье будет таять.' : 'Сейчас столько, сколько угодье выдержит.'}</p>`;
      const net = b.rateEma - b.regen; if (net > 0.3 && av > 0.5 && b.want > su.workers) h += `<p style="color:var(--bad)">При таком темпе кончится примерно через ${Math.max(1, Math.round(av / net))} мин.</p>`; else if (av < tot * 0.45) h += '<p style="color:var(--muted)">Угодье восстанавливается: быстрее всего оно растёт, когда заполнено наполовину.</p>'; }
    else if (FINITE[d.res]) { const total = b.tiles.reduce((a, k) => a + (d.res === 'stone' ? S.stone[k] : d.res === 'copper' ? S.copper[k] : S.gold[k]), 0);
      h += kv('Доступно сейчас', Math.round(av) + ' из ' + Math.round(b.av0)) + bar(av / Math.max(b.av0, 1), av / b.av0 < 0.2);
      if (d.res !== 'gold') h += kv('Всего в недрах', Math.round(total)) + '<p style="color:var(--muted)">Глубже без технологий не достать: шахты откроются в следующих эпохах.</p>';
      else h += '<p style="color:var(--muted)">Золото не отрастает: в мире его столько, сколько в жилах.</p>'; }
    else if (d.res === 'fert') { const f = farmFert(b.tiles); h += kv('Плодородие поля', Math.round(f.avg * 100) + '%') + bar(f.avg) + '<p style="color:var(--muted)">Без отдыха почва мягко истощается. Снимите работников, и она восстановится.</p>'; }
    else h += '<p style="color:var(--muted)">Глина у реки не кончается.</p>';
    h += `${ageBlock(b)}<p><button type="button" data-demolish>Снести (вернётся половина материалов)</button></p>`;
    sideW.innerHTML = h; return; }
  const k = UI.selected.k, i = k % N, j = (k / N) | 0; V.ring.visible = true; V.ring.scale.setScalar(0.7); V.ring.position.set(wx(i), hAt(k) + 0.15, wz(j));
  if (!S.explored[k]) { sideW.innerHTML = '<h2>Неразведанная земля</h2><p>Пошлите разведчика (R), чтобы узнать, что здесь.</p>'; return; }
  const t = ['Море', 'Река', 'Равнина', 'Холм', 'Гора'][S.type[k]];
  let h = `<h2>${t}</h2>` + kv('Чья земля', S.owned[k] === 1 ? 'ваша' : S.owned[k] ? S.nat[S.owned[k] - 1].name : 'ничья');
  if (S.type[k] >= 2) h += kv('Плодородие', Math.round(S.fert0[k] * S.soil[k] * 100) + '%');
  if (S.woodCap[k] > 0) h += kv('Лес', Math.round(S.wood[k]) + ' из ' + Math.round(S.woodCap[k])) + kv('Дичь', S.game[k].toFixed(1));
  if (S.berriesCap[k] > 0) h += kv('Ягоды', S.berries[k].toFixed(1));
  if (S.stone[k] > 0) h += kv('Камень доступно / всего', Math.round(S.stoneAcc[k]) + ' / ' + Math.round(S.stone[k]));
  if (S.copper[k] > 0) h += kv('Медь доступно / всего', Math.round(S.copperAcc[k]) + ' / ' + Math.round(S.copper[k]));
  if (S.gold0[k] > 0) h += kv('Золото', Math.round(S.gold[k]));
  if (S.fishCap[k] > 0) h += kv('Рыба', S.fish[k].toFixed(1) + ' из ' + S.fishCap[k].toFixed(1));
  if (S.clay[k]) h += kv('Глина', 'есть, не кончается');
  sideW.innerHTML = h; }
side.addEventListener('click', (e) => {
  const gl = e.target.closest('[data-good]'); if (gl) { e.preventDefault(); UI.selected = { goods: true, good: gl.dataset.good || null }; renderSide(); return; }
  const gt = e.target.closest('[data-goto]'); if (gt) { e.preventDefault(); const b = S.buildings[+gt.dataset.goto]; UI.selected = { b: b.id }; flyTo(b.i, b.j); renderSide(); return; }
  const rc = e.target.closest('[data-recruit]'); if (rc && UI.selected && UI.selected.b != null) { const err = recruit(0, rc.dataset.recruit, S.buildings[UI.selected.b]); if (err) msg('Нельзя набрать: ' + err.toLowerCase(), 'warn'); renderSide(); renderRes(); return; }
  const ar = e.target.closest('[data-army]'); if (ar) { if (ar.dataset.army === 'all') selectAll(); else { S.selUnits = []; UI.selected = null; } renderSide(); return; }
  if (netSideClick(e)) return;
  const dw = e.target.closest('[data-war]'); if (dw) { const n = S.nat[+dw.dataset.war]; n.rel = 'war'; n.warSince = S.time; if (n.human) { n.peaceIn = n.peaceOut = false; sendEv({ k: 'war' }); } msg('Вы объявили войну: ' + n.name + '.', 'warn'); for (const o of Object.values(S.nat)) if (o && o.ally === n.id && o.alive && o.rel !== 'war') { o.rel = 'war'; o.warSince = S.time; msg(o.name + ' вступает в войну за союзника.', 'warn'); } renderSide(); return; }
  const dp = e.target.closest('[data-peace]'); if (dp) { const n = S.nat[+dp.dataset.peace]; if (n.human) { n.peaceOut = true; sendEv({ k: 'peaceAsk' }); msg('Предложение мира отправлено.'); renderSide(); return; } n.peaseAsk = true; botSocial(n); if (n.rel === 'war') msg(n.name + ' пока отказывается от мира.', 'warn'); renderSide(); return; }
  const ac = e.target.closest('[data-accept]'); if (ac) { const o = S.offers.find((x) => x.id === +ac.dataset.accept); if (o && o.human) { netAcceptOffer(o); return; } const n = o && S.nat[o.from]; if (o && S.res[o.want] >= o.wa && (n.res[o.give] || 0) >= o.ga) { S.res[o.want] -= o.wa; n.res[o.want] = (n.res[o.want] || 0) + o.wa; n.res[o.give] -= o.ga; S.res[o.give] += o.ga; msg('Сделка заключена с ' + n.name + '.', 'good'); } S.offers = S.offers.filter((x) => x !== o); renderSide(); return; }
  const dc = e.target.closest('[data-decline]'); if (dc) { const od = S.offers.find((x) => x.id === +dc.dataset.decline); if (od && od.human) sendEv({ k: 'offerNo', oid: od.oid }); S.offers = S.offers.filter((x) => x.id !== +dc.dataset.decline); renderSide(); return; }
  const wk = e.target.closest('[data-work]'); if (wk && UI.selected && UI.selected.b != null) { const b = S.buildings[UI.selected.b], kind = wk.dataset.work, c = scaled(costOf(b), kind === 'rep' ? 0.2 : 0.5); if (!afford(c) || S.works >= 2 || b.works) return; for (const [r, v] of Object.entries(c)) S.res[r] -= v; b.works = { kind, t: kind === 'rep' ? 15 : 40 }; S.works++; renderSide(); return; }
  const fc = e.target.closest('[data-focus]'); if (fc) { S.focus = fc.dataset.focus; renderSide(); return; }
  const fb = e.target.closest('[data-fin]'); if (fb) { const key = fb.dataset.fin, dlt = +fb.dataset.d; const path = key.split('.'); let o = S; for (let q = 0; q < path.length - 1; q++) o = o[path[q]]; const last = path[path.length - 1];
    const lim = key.startsWith('tax.') ? [0, 100] : key === 'tradeTax' ? [0, 50] : key === 'headTax' ? [0, 0.5] : key === 'nobleTax' ? [0, 3] : key.endsWith('.food') ? [0, 20] : [0, 5];
    o[last] = Math.round(clamp(o[last] + dlt, lim[0], lim[1]) * 100) / 100; alloc(); renderSide(); return; }
  const lw = e.target.closest('[data-law]'); if (lw) { const k = lw.dataset.law; S.laws[k] = !S.laws[k]; msg((S.laws[k] ? 'Указ принят: ' : 'Указ отменён: ') + LAWS.find((x) => x[0] === k)[1].toLowerCase() + '.', ''); alloc(); renderSide(); return; }
  if (e.target.closest('[data-loan]')) { const f = Math.floor(S.P.food / 2), g = Math.floor(S.P.gold / 2); if (f + g < 5) { msg('У знати нечего занять.', 'warn'); return; } S.P.food -= f; S.P.gold -= g; S.res.food += f; S.res.gold += g; S.loan = { left: 10, pf: Math.ceil(f * 1.2 / 10), pg: Math.ceil(g * 1.2 / 10) * 1 }; msg('Знать дала в долг ' + f + ' еды и ' + g + ' золота.', 'good'); renderSide(); return; }
  const r = e.target.closest('[data-ration]'); if (r) { S.ration = +r.dataset.ration; msg(S.ration < 1 ? 'Пайки урезаны: еды уходит вдвое меньше, но народ будет недоволен.' : S.ration > 1 ? 'Двойные пайки: народ доволен, еда тает быстрее.' : 'Пайки обычные.', S.ration < 1 ? 'warn' : ''); renderSide(); return; }
  if (!UI.selected || UI.selected.b == null) return; const b = S.buildings[UI.selected.b];
  const w = e.target.closest('[data-w]'); if (w) { b.want = clamp((b.want ?? b.w) + +w.dataset.w, 0, maxWOf(b)); alloc(); renderSide(); renderRes(); }
  if (e.target.closest('[data-demolish]')) { V.envDirty = true; V.bld.remove(b.mesh); for (let kk = 0; kk < N * N; kk++) if (S.occ[kk] === b.id) S.occ[kk] = -1; const d0 = BUILD[b.type], wasCity = b.type === 'city'; if (d0) for (const [r, v] of Object.entries(d0.cost)) S.res[r] += Math.floor(v / 2); b.w = 0; b.type = 'ruin'; b.done = false; b.prog = -1; if (wasCity) recomputeOwned(); recomputeConn(); UI.selected = null; renderSide(); renderRes(); msg('Здание снесено: работники свободны, половина материалов вернулась на склад.'); } });

export { note, feedPush, toggleLog, setMode, showBanner, openSheet, kv, bar, renderSide };
