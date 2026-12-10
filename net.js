// Стратег Гейм · net.js — В10: игра с братом по сети — связь, комната, лобби.
import './start.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import * as THREE from 'three';
import { STARTS } from './data.js';
import { S, NET } from './mapgen.js';
import { recolor } from './gfx-world.js';
import { UI, msg, recomputeOwned } from './core.js';
import { makeNation, addBotBuilding } from './bots.js';
import { setSpeed } from './ui-input.js';
import { TG } from './telegram.js';
import { cardsEl, newGame, begin } from './start.js';
import { applyPub, applyUnits, applyWood, onEv } from './net-sync.js';
import { verNum, offerUpdate } from './update.js';

// ======================= В10: ИГРА С БРАТОМ ПО СЕТИ =======================
// Каждый считает свою страну сам; по сети идёт её «видимая часть»: здания, границы, дороги, отряды, лес.
// Урон и захват решает тот, чьи отряды и города пострадали, — так у обоих одна картина без одинакового счёта.
// Связь — напрямую между устройствами (WebRTC через PeerJS), свести игроков помогает бесплатный сервер PeerJS.
// GAME_VER — версия игры: глобальная константа из index.html (повышай её там)
// Ссылка на игру в Телеграме без https:// — например t.me/StratezhkaBot/play. Если указать, приглашение откроет игру прямо в Телеграме и само войдёт в комнату.
const TG_LINK = 't.me/strategka_bot/ron';
const ROOM_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PEER_LIB = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
const PEER_OPT = (() => { const q = new URLSearchParams(location.search).get('peer'); if (!q) return { debug: 1 }; const [host, port] = q.split(':'); return { host, port: +port, path: '/', secure: false, debug: 1, config: { iceServers: [] } }; })();
const TRADE_RES = ['food', 'wood', 'stone', 'clay', 'copper', 'gold'];
const TILE_KEYS = ['wood', 'woodCap', 'stone', 'stoneAcc', 'copper', 'copperAcc', 'gold', 'game', 'fish', 'berries', 'berriesCap', 'soil', 'cut'];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cleanName = (s) => String(s || '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 20);
const _uv = new THREE.Vector3();
const roomPeerId = (c) => 'strateg-game-' + String(c).toLowerCase();
function genCode() { let s = ''; for (let i = 0; i < 5; i++) s += ROOM_ABC[Math.floor(Math.random() * ROOM_ABC.length)]; return s; }
function loadPeer() { if (window.Peer) return Promise.resolve(); return new Promise((res, rej) => { const s = document.createElement('script'); s.src = PEER_LIB; s.onload = () => (window.Peer ? res() : rej(new Error('peer'))); s.onerror = () => rej(new Error('peer')); document.head.appendChild(s); }); }
function netSend(m) { if (PEER_OPT.host) { const c = (NET.txc = NET.txc || {}); c[m.t] = (c[m.t] || 0) + 1; } try { if (NET.conn && NET.conn.open) { NET.conn.send(m); return true; } } catch (e) { if (PEER_OPT.host) (NET.txe = NET.txe || []).push(String(e)); } return false; }
function netStatus(st, text) { NET.status = st; if (text != null) NET.text = text; renderLobby(); renderNetChip(); }
function netErr(e) { const t = e && e.type; netStatus('err', t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed' ? 'Нет связи с сервером, который сводит игроков. Проверьте интернет. Внутри окна Claude сетевая игра не работает — откройте игру в Телеграме или по своей ссылке.' : t === 'browser-incompatible' ? 'Этот браузер не умеет WebRTC — сетевая игра в нём не пойдёт.' : 'Ошибка связи: ' + (t || (e && e.message) || 'неизвестная')); }

// ---------- соединение ----------
function netClose() { clearTimeout(NET.retryT); try { if (NET.conn) NET.conn.close(); } catch (e) {} try { if (NET.peer) NET.peer.destroy(); } catch (e) {} NET.conn = null; NET.peer = null; NET.peerTime = null; }
function netLeave() { netSend({ t: 'bye' }); netClose(); Object.assign(NET, { mp: false, lobby: false, role: null, room: null, status: 'off', text: '', myStart: -1, peerStart: -1, peerName: '', solo: false }); NET.mirrorsU.clear(); renderLobby(); renderNetChip(); }
async function netHost(resume) {
  netClose(); NET.mp = true; NET.role = 'host'; NET.room = resume || NET.room || genCode(); if (!resume) NET.lobby = true;
  netStatus('wait', 'Подключаюсь к серверу…');
  try { await loadPeer(); } catch (e) { netStatus('err', 'Не удалось загрузить сетевой модуль. Проверьте интернет.'); return; }
  const p = new Peer(roomPeerId(NET.room), PEER_OPT); NET.peer = p;
  p.on('open', () => { if (NET.peer === p && !(NET.conn && NET.conn.open)) netStatus('wait', NET.lobby ? 'Отправьте брату код ' + NET.room + ' и ждите — он появится здесь.' : 'Ждём, пока брат откроет сохранённую партию…'); });
  p.on('connection', (c) => { if (NET.peer !== p) return; if (NET.conn && NET.conn !== c) { try { NET.conn.close(); } catch (e) {} } bindConn(c); });
  p.on('disconnected', () => { if (NET.peer === p && !p.destroyed) setTimeout(() => { try { if (!p.destroyed) p.reconnect(); } catch (e) {} }, 2500); });
  p.on('error', (e) => { if (NET.peer !== p) return; if (e.type === 'unavailable-id') { if (resume) { netStatus('wait', 'Комната ещё занята прошлым подключением, пробую снова…'); NET.retryT = setTimeout(() => netHost(NET.room), 5000); } else { NET.room = genCode(); netHost(); } return; } netErr(e); }); }
async function netJoin(code) {
  netClose(); NET.mp = true; NET.role = 'guest'; NET.room = code;
  netStatus('wait', 'Ищу комнату ' + code + '…');
  try { await loadPeer(); } catch (e) { netStatus('err', 'Не удалось загрузить сетевой модуль. Проверьте интернет.'); return; }
  const p = new Peer(undefined, PEER_OPT); NET.peer = p;
  p.on('open', () => { if (NET.peer === p) netDial(); });
  p.on('disconnected', () => { if (NET.peer === p && !p.destroyed) setTimeout(() => { try { if (!p.destroyed) p.reconnect(); } catch (e) {} }, 2500); });
  p.on('error', (e) => { if (NET.peer !== p) return; if (e.type === 'peer-unavailable') { netStatus('wait', 'Комната ' + NET.room + ' пока не отвечает. Проверьте код — пробую снова…'); clearTimeout(NET.retryT); NET.retryT = setTimeout(netDial, 4000); return; } netErr(e); }); }
function netDial() { const p = NET.peer; if (!p || p.destroyed || NET.role !== 'guest') return; if (p.disconnected) { try { p.reconnect(); } catch (e) {} NET.retryT = setTimeout(netDial, 3000); return; }
  bindConn(p.connect(roomPeerId(NET.room), { reliable: true, serialization: 'json' })); }
function bindConn(c) { NET.conn = c;
  c.on('open', () => { if (NET.conn !== c) return; NET.lastRx = performance.now(); netStatus('on', ''); netSend({ t: 'hi', ver: GAME_VER, name: NET.name, started: !!(S && S.started && S.mp), room: NET.room }); });
  c.on('data', (m) => { if (NET.conn !== c) return; NET.lastRx = performance.now(); try { netRecv(m); } catch (e) { console.error(e); } });
  c.on('close', () => { if (NET.conn === c) netDrop(); });
  c.on('error', () => { if (NET.conn === c) netDrop(); }); }
function netDrop() { NET.conn = null; NET.peerTime = null; if (!NET.mp) return;
  netStatus('lost', S && S.started ? 'Связь с братом прервалась. Переподключаюсь…' : 'Брат отключился. Ждём…');
  if (NET.role === 'guest') { clearTimeout(NET.retryT); NET.retryT = setTimeout(netDial, 3000); } }

// ---------- приём ----------
function netRecv(m) { if (!m || typeof m !== 'object') return; if (PEER_OPT.host) (NET.dbg = NET.dbg || []).push(m.t + (m.t === 'pick' ? m.n : m.t === 'ev' ? ':' + m.e.k : ''));
  switch (m.t) {
    case 'hi': onHi(m); break;
    case 'map': if (NET.role === 'guest' && !(S && S.started)) { if (m.seed !== S.seed) { newGame(m.seed, { exact: true, keepNet: true }); NET.myStart = -1; } NET.peerStart = m.pick ?? -1; if (NET.myStart === NET.peerStart) NET.myStart = -1; if (NET.myStart >= 0) netSend({ t: 'pick', n: NET.myStart }); renderLobby(); } break;
    case 'pick': NET.peerStart = m.n; renderLobby(); if (NET.role === 'host') tryGo(); break;
    case 'go': if (NET.lobby && !S.started && NET.myStart >= 0) begin(NET.myStart); break;
    case 'ingame': if (NET.lobby) netStatus('err', 'У брата идёт начатая сетевая партия. Чтобы продолжить её, нажмите «Продолжить сохранённую партию». Чтобы начать заново, брат должен создать новую игру.'); break;
    case 'hb': onHb(m); break;
    case 'pub': if (S.mp) applyPub(m); break;
    case 'u': if (S.mp) applyUnits(m); break;
    case 'w': if (S.mp) applyWood(m); break;
    case 'ev': if (!S.mp) break; netSend({ t: 'ack', id: m.e.id }); if (!S.mp.seen.includes(m.e.id)) { S.mp.seen.push(m.e.id); if (S.mp.seen.length > 300) S.mp.seen.shift(); onEv(m.e); } break;
    case 'ack': if (S.mp) S.mp.out = S.mp.out.filter((e) => e.id !== m.id); break;
    case 'sp': setSpeed(m.v, true); break;
    case 'bye': if (S && S.started && S.mp) { msg((S.nat[1] ? S.nat[1].name : 'Брат') + ' вышел из партии. Его страна застыла; можно играть дальше одному.', 'warn'); NET.solo = true; } netStatus('lost', 'Брат вышел.'); break;
  } }
function onHi(m) { NET.peerName = cleanName(m.name) || 'Брат'; NET.verWarn = m.ver !== GAME_VER;
  if (verNum(m.ver) > verNum(GAME_VER)) offerUpdate(String(m.ver).replace(/[^v0-9]/g, ''), 'У брата новая версия игры (' + esc(m.ver) + ', у вас ' + GAME_VER + '). Обновитесь, чтобы играть вместе: партия сохранится и продолжится сама.');
  else if (NET.verWarn) msg('У брата старая версия игры (' + esc(m.ver) + '). Игра сама предложит ему обновиться.', 'warn');
  if (S && S.started && S.mp) { if (!m.started) { netSend({ t: 'ingame' }); return; }
    NET.pubSig = ''; NET.woodSent = null; NET.uEmpty = false; NET.solo = false; for (const e of S.mp.out) netSend({ t: 'ev', e });
    if (S.nat[1]) S.nat[1].name = NET.peerName; msg(NET.peerName + ' на связи.', 'good'); return; }
  if (NET.lobby && NET.role === 'host') netSend({ t: 'map', seed: S.seed, pick: NET.myStart });
  renderLobby(); }
function onHb(m) { NET.peerTime = m.time; NET.peerTimeAt = performance.now(); NET.peerSpeed = m.sp; const nat = S && S.nat && S.nat[1]; if (!nat || !nat.human) return;
  nat.pop = m.pop; nat.era = m.era; nat.soldiers = m.sol; if (m.name && cleanName(m.name) && nat.name !== cleanName(m.name)) { nat.name = cleanName(m.name); renderNetChip(); }
  if (NET.role === 'guest' && m.sp !== UI.speed && performance.now() - NET.spT > 3000) setSpeed(m.sp, true);
  if (m.br !== nat.borderR) { nat.borderR = m.br; recomputeOwned(); recolor(); } }

// ---------- лобби ----------
function netPick(n) { if (n === NET.peerStart) { netStatus(NET.status, 'Этот старт уже занял ' + (NET.peerName || 'брат') + '. Выберите другой.'); return; } NET.myStart = n; netSend({ t: 'pick', n }); renderLobby(); if (NET.role === 'host') tryGo(); }
function tryGo() { if (NET.role !== 'host' || !NET.lobby || !(NET.conn && NET.conn.open) || NET.myStart < 0 || NET.peerStart < 0 || NET.myStart === NET.peerStart) return; netSend({ t: 'go' }); begin(NET.myStart); }
function netBeginNation() { const nat = makeNation(1, NET.peerStart, 'human'); nat.name = NET.peerName || 'Брат'; nat.human = true; S.nat[1] = nat;
  const c = addBotBuilding(nat, 'center', ...STARTS[NET.peerStart].at, true); c.mirror = true; c.rid = 0;
  S.mp = { role: NET.role, room: NET.room, peerName: nat.name, peerStart: NET.peerStart, myStart: NET.myStart, out: [], seen: [], my: [] };
  NET.lobby = false; NET.pubSig = ''; NET.woodSent = null; NET.uEmpty = false; NET.solo = false; NET.mirrorsU.clear(); renderNetChip(); }
function netResume() { Object.assign(NET, { mp: true, lobby: false, role: S.mp.role, room: S.mp.room, peerName: S.mp.peerName, peerStart: S.mp.peerStart, myStart: S.mp.myStart, solo: false, pubSig: '', woodSent: null, uEmpty: false });
  NET.mirrorsU.clear(); if (!S.mp.my) S.mp.my = []; if (NET.role === 'host') netHost(NET.room); else netJoin(NET.room); }
function netShare() { const link = TG_LINK ? 'https://' + TG_LINK.replace(/^https?:\/\//, '') + '?startapp=join-' + NET.room : location.origin + location.pathname + location.search + '#join-' + NET.room, text = 'Сыграем в Стратег Гейм? Код комнаты: ' + NET.room + '. Открой игру → «Игра с братом по сети» → «Войти по коду».';
  if (TG && TG.openTelegramLink) { TG.openTelegramLink('https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + encodeURIComponent(text)); return; }
  if (navigator.share) { navigator.share({ title: 'Стратег Гейм', text, url: link }).catch(() => {}); return; }
  try { navigator.clipboard.writeText(text + ' ' + link).then(() => netStatus(NET.status, 'Код и ссылка скопированы — отправьте брату.'), () => {}); } catch (e) {} }
function renderLobby() { const box = document.getElementById('netState'); if (!box) return; const on = NET.conn && NET.conn.open;
  const dot = NET.status === 'on' ? 'ok' : NET.status === 'err' ? 'bad' : 'mid';
  let h = '';
  if (NET.mp && NET.lobby) {
    h += `<div class="netroom"><span class="tag ${dot}">${NET.role === 'host' ? 'Ваша комната' : 'Комната'} ${esc(NET.room)}</span>`;
    if (NET.role === 'host') h += '<button type="button" id="netShareBtn">Отправить код брату</button>';
    h += '<button type="button" id="netCancel">Выйти</button></div>';
    h += `<p>${esc(NET.text || '')}</p>`;
    if (on) h += `<p><b>${esc(NET.peerName || 'Брат')}</b> на связи. ${NET.myStart < 0 ? 'Выберите старт ниже.' : NET.peerStart < 0 ? 'Ждём, пока брат выберет старт.' : NET.role === 'host' ? '' : 'Ждём начала…'}</p>`;
    if (NET.role === 'guest') h += '<p class="muted">Карту выбирает создатель комнаты.</p>';
  } else if (NET.status === 'err') h += `<p class="netbad">${esc(NET.text)}</p>`;
  box.innerHTML = h;
  document.getElementById('netForm').style.display = NET.mp && NET.lobby ? 'none' : '';
  const bots = document.getElementById('botOpts'); if (bots) bots.style.display = NET.mp && NET.lobby ? 'none' : '';
  const cont = document.getElementById('contWrap'); if (cont) cont.style.display = NET.mp && NET.lobby ? 'none' : '';
  const rr = document.getElementById('reroll'); if (rr) rr.disabled = NET.mp && NET.lobby && NET.role === 'guest';
  cardsEl.querySelectorAll('[data-start]').forEach((b) => { const n = +b.dataset.start;
    if (!(NET.mp && NET.lobby)) { b.disabled = false; b.textContent = 'Начать здесь'; b.removeAttribute('aria-pressed'); return; }
    b.disabled = n === NET.peerStart; b.setAttribute('aria-pressed', String(n === NET.myStart));
    b.textContent = n === NET.myStart ? 'Вы здесь ✓' : n === NET.peerStart ? 'Здесь ' + (NET.peerName || 'брат') : 'Выбрать этот старт'; }); }
function renderNetChip() { const el = document.getElementById('netChip'); if (!el) return; const show = NET.mp && S && S.started && S.mp; el.hidden = !show; if (!show) return;
  const nm = (S.nat[1] && S.nat[1].name) || 'Брат', st = NET.status === 'on' ? 'ok' : NET.status === 'err' ? 'bad' : 'mid';
  el.className = 'netchip ' + st; el.title = NET.status === 'on' ? nm + ': на связи' : nm + ': нет связи'; el.innerHTML = `<i></i><span>${esc(nm)}</span>`; }
document.getElementById('netCreate').addEventListener('click', () => { NET.name = cleanName(document.getElementById('netName').value) || NET.name || 'Игрок'; try { localStorage.setItem('strateg-name', NET.name); } catch (e) {} NET.myStart = -1; NET.peerStart = -1; netHost(); });
function netJoinUI(code) { code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (code.length !== 5) { netStatus('err', 'Код комнаты — 5 знаков, например K7M2P.'); return; }
  NET.name = cleanName(document.getElementById('netName').value) || NET.name || 'Игрок'; try { localStorage.setItem('strateg-name', NET.name); } catch (e) {} NET.lobby = true; NET.myStart = -1; NET.peerStart = -1; netJoin(code); }
document.getElementById('netJoinBtn').addEventListener('click', () => netJoinUI(document.getElementById('netCode').value));
document.getElementById('netCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') netJoinUI(e.target.value); });
document.getElementById('netState').addEventListener('click', (e) => { if (e.target.closest('#netShareBtn')) netShare(); if (e.target.closest('#netCancel')) netLeave(); });
document.getElementById('netSolo').addEventListener('click', () => { NET.solo = true; document.getElementById('netWait').hidden = true; msg('Играете дальше одни. Когда брат вернётся, он догонит по времени.', 'warn'); });
try { NET.name = localStorage.getItem('strateg-name') || ''; } catch (e) {}
document.getElementById('netName').value = NET.name;
function netTgReady() { try { const u = TG.initDataUnsafe && TG.initDataUnsafe.user; if (u && !NET.name) { NET.name = cleanName(u.first_name) || ''; document.getElementById('netName').value = NET.name; }
  const sp = TG.initDataUnsafe && TG.initDataUnsafe.start_param; if (sp && /^join-?[A-Za-z0-9]{5}$/.test(sp) && !NET.mp && !(S && S.started)) netJoinUI(sp.slice(-5)); } catch (e) {} }
{ const jm = location.hash.match(/join-([A-Za-z0-9]{5})/); if (jm) setTimeout(() => { if (!NET.mp && !(S && S.started)) netJoinUI(jm[1]); }, 300); }

// ---------- отправка своего мира ----------

export { TRADE_RES, TILE_KEYS, esc, netSend, netClose, netLeave, netDrop, netPick, netBeginNation, netResume, renderLobby, netTgReady };
