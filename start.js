// Стратег Гейм · start.js — Старт: новая карта, начало партии.
import './telegram.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import { N, STARTS } from './data.js';
import { S, setS, NET, generate, balance } from './mapgen.js';
import { MOBILE, camera, CAM_OFF, controls } from './gfx.js';
import { V, buildWorld, recolor, updateTrees, treesDirty, updateDeposits } from './gfx-world.js';
import { UI, msg, findPath, reveal, recomputeOwned, place } from './core.js';
import { drawRoad, recomputeConn } from './city.js';
import { CHARS } from './army.js';
import { makeNation, addBotBuilding } from './bots.js';
import { alloc } from './finance.js';
import { renderRes, renderAdv } from './ui.js';
import { renderBuildList } from './ui-build.js';
import { setMode, openSheet, kv, bar, renderSide } from './ui-panels.js';
import { flyTo } from './ui-input.js';
import { loadGame } from './save.js';
import { checkContinue } from './telegram.js';
import { esc, netSend, netLeave, netPick, netBeginNation, renderLobby } from './net.js';

// ======================= СТАРТ =======================
const cardsEl = document.getElementById('cards'), checkEl = document.getElementById('check'), startEl = document.getElementById('start');
function newGame(seed, opts = {}) {
  if (!opts.keepNet && NET.mp) netLeave();
  setS(generate(seed)); for (let t = 0; t < 30 && !opts.exact && !balance(S).fair; t++) { seed = (seed + 7919) % 1e9; setS(generate(seed)); } S.started = false; UI.selected = null; UI.mode = null; buildWorld();
  for (let k = 0; k < N * N; k++) S.explored[k] = 1; recolor(); updateTrees(true); updateDeposits(0); V.envDirty = true;
  controls.target.set(0, 0, 0); camera.position.copy(CAM_OFF).multiplyScalar(1.85);
  const bal = balance(S), mx = { wood: 0, stone: 0, food: 0 }; for (const st of S.startStats) for (const c in mx) mx[c] = Math.max(mx[c], st[c]);
  cardsEl.innerHTML = STARTS.map((st, n) => { const ss = S.startStats[n], r = bal.res[n];
    return `<div class="card"><h3><span class="sw" style="background:${st.color}"></span>${st.name}</h3>
      <div class="kv"><span>Избыток</span><span class="tag ok">${r.plus.join(', ') || '—'}</span></div><div class="kv"><span>Нехватка</span><span class="tag bad">${r.minus.join(', ') || '—'}</span></div>
      ${kv('Лес', '')}${bar(ss.wood / mx.wood)}${kv('Камень и руда', '')}${bar(ss.stone / mx.stone)}${kv('Еда', '')}${bar(ss.food / mx.food)}
      <button type="button" data-start="${n}">Начать здесь</button></div>`; }).join('');
  checkEl.innerHTML = `<span class="tag ${bal.fair ? 'ok' : 'bad'}">${bal.fair ? '✓' : '✕'} У каждого старта один избыток и одна нехватка</span><span>Карта № ${seed}</span><button type="button" id="reroll">Другая карта</button>`;
  document.getElementById('reroll').onclick = () => { if (NET.mp && NET.lobby && NET.role !== 'host') return; newGame(Math.floor(Math.random() * 1e9), { keepNet: NET.mp && NET.lobby }); };
  startEl.style.display = 'flex'; openSheet(null); setMode(null); renderAdv(); renderRes(); renderSide();
  if (opts.keepNet && NET.lobby && NET.role === 'host') { NET.myStart = -1; NET.peerStart = -1; netSend({ t: 'map', seed: S.seed, pick: -1 }); }
  renderLobby(); }
cardsEl.addEventListener('click', (e) => { const b = e.target.closest('[data-start]'); if (!b) return; if (NET.mp && NET.lobby) netPick(+b.dataset.start); else begin(+b.dataset.start); });
document.getElementById('continueBtn').addEventListener('click', async () => { if (!(await loadGame())) msg('Сохранения нет.', 'warn'); });
checkContinue();
function begin(n) {
  S.startIdx = n; S.started = true; UI.rates = {}; UI.prevRes = {}; S.explored.fill(0); treesDirty();
  const [i, j] = STARTS[n].at; place('center', i, j, true); recomputeOwned(); reveal(i, j, S.borderR + 3);
  S.scout = { x: i + 2, z: j + 2, tx: null, tz: null }; V.scout.visible = true; S.flags = {};
  { let made = 0; const spots = [[-3, 1], [3, 2], [0, -3], [-3, -2], [3, -2], [0, 3], [-4, 3], [4, 0]]; for (const [di, dj] of spots) { if (made >= 1) break; const ii = i + di, jj = j + dj, kk = jj * N + ii; if (S.occ[kk] === -1 && S.type[kk] >= 2 && S.type[kk] <= 3) { place('settle', ii, jj, true); made++; } } }
  for (const h of S.buildings) if (h.type === 'settle') { const p = findPath(h.k, S.buildings[0].k); if (p) for (const kk of p) if (S.occ[kk] === -1 && S.type[kk] >= 2) { S.road[kk] = 1; if (S.woodCap[kk] > 0) { S.wood[kk] = 0; S.woodCap[kk] = 0; } drawRoad(kk); } }
  recomputeConn(); alloc();
  S.diff = document.getElementById('diffSel').value; S.nat = {};
  if (NET.mp && NET.lobby) netBeginNation();
  else if (!document.getElementById('noBots').checked) { const others = [0, 1, 2].filter((x) => x !== n), chars = [document.getElementById('char1').value, document.getElementById('char2').value];
    others.forEach((si, q) => { const nat = makeNation(q + 1, si, chars[q]); S.nat[q + 1] = nat; addBotBuilding(nat, 'center', ...STARTS[si].at, true); }); }
  recomputeOwned();
  recolor(); updateTrees(true); startEl.style.display = 'none'; flyTo(i, j, MOBILE ? 92 : 74); renderBuildList(); renderRes();
  msg('Добро пожаловать, правитель. ' + STARTS[n].name + ': избыток — ' + balance(S).res[n].plus.join(', ') + ', нехватка — ' + balance(S).res[n].minus.join(', ') + '.', '', S.buildings[0].k);
  msg('Совет: сначала еда и лес. Разведчик (R) найдёт залежи за границей.');
  msg('Цветная полоса — ваша граница. Строить можно только внутри; растёт сама каждые 2 минуты, дальше — заставы и новые города.', 'good');
  msg('Люди живут в поселениях: рядом с центром одно, на 10 человек. Новое поселение — 10 дерева. Здание работает, если от него есть дорога до жилья, — неважно, какой длины.', 'good');
  msg('Добыча идёт на склад только по дороге. Жильё — поселения и жилые районы. Казна (F), товары (G), наука (K), соседи (J).', 'good');
  if (S.mp) msg('Сетевая партия. Ваш сосед — ' + esc(S.nat[1].name) + '. В «Соседях» (J): война и мир, обмен, подарки и чат. Пауза и скорость у вас общие.', 'good');
  else if (Object.keys(S.nat).length) msg('Новое в В7–В8: соседи — ' + Object.values(S.nat).map((x) => x.name + ' (' + CHARS[x.char].toLowerCase() + ')').join(' и ') + '. Войска набирают в военном районе, V — выбрать все.', 'good');
 }

export { cardsEl, startEl, newGame, begin };
