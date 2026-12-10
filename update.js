// Стратег Гейм · update.js — Обновления игры: проверка новой версии на GitHub.
import './net-sync.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import { S, NET } from './mapgen.js';
import { msg } from './core.js';
import { saveGame, loadGame } from './save.js';

// ======================= ОБНОВЛЕНИЯ ИГРЫ =======================
// Игра сама смотрит, не выложена ли новая версия: на стартовом экране обновляется сразу, в партии — по кнопке, сохранив игру.
const verNum = (v) => parseInt(String(v || '').replace(/\D/g, ''), 10) || 0;
let updVer = null;
async function checkUpdate() { if (updVer) return; try { const r = await fetch(location.href.split('#')[0], { cache: 'no-cache' }); if (!r.ok) return; const m = (await r.text()).match(/const GAME_VER = '(v\d+)'/); if (m && verNum(m[1]) > verNum(GAME_VER)) offerUpdate(m[1]); } catch (e) {} }
function doUpdate(v) { try { sessionStorage.setItem('strateg-upd', v); if (S && S.started && !S.over) sessionStorage.setItem('strateg-resume', '1'); } catch (e) {}
  const go = () => { const u = new URL(location.href); u.searchParams.set('v', String(verNum(v))); location.replace(u.pathname + u.search + u.hash); };
  if (S && S.started && !S.over) saveGame(true).then(go, go); else go(); }
function offerUpdate(v, why) { let tried = null; try { tried = sessionStorage.getItem('strateg-upd'); } catch (e) {}
  if (!(S && S.started) && !NET.mp && tried !== v) { doUpdate(v); return; }
  updVer = v; document.getElementById('updText').textContent = why || ('Вышла новая версия игры (' + v + ', у вас ' + GAME_VER + '). Партия сохранится и продолжится сама.'); document.getElementById('upd').hidden = false; }
document.getElementById('updBtn').addEventListener('click', () => { if (updVer) doUpdate(updVer); });
document.getElementById('updLater').addEventListener('click', () => { document.getElementById('upd').hidden = true; setTimeout(() => { updVer = null; }, 20 * 60 * 1000); });
setTimeout(checkUpdate, 3000); setInterval(checkUpdate, 10 * 60 * 1000); document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(); });
document.getElementById('verLbl').textContent = 'Версия ' + GAME_VER + ' · игра сама проверяет обновления';
try { if (sessionStorage.getItem('strateg-resume')) { sessionStorage.removeItem('strateg-resume'); setTimeout(async () => { if (!(S && S.started) && await loadGame()) msg('Игра обновлена до версии ' + GAME_VER + ' — партия продолжается.', 'good'); }, 700); } } catch (e) {}

export { verNum, checkUpdate, offerUpdate };
