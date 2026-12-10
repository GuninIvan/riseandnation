// Стратег Гейм · net-sync.js — В10: обмен состоянием с братом — постройки, отряды, лес, события, зеркала, захват, панель брата.
import './net.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import { ihash, N, RES_NAME, BUILD } from './data.js';
import { S, NET, tilesIn } from './mapgen.js';
import { wx, wz, hAt } from './gfx.js';
import { V, recolor, updateTrees, treesDirty } from './gfx-world.js';
import { makeDistrict, makeBuilding } from './models.js';
import { UI, msg, fmtT, recomputeOwned } from './core.js';
import { spanOf, bigOf, drawRoad, setField, FIELD_T, recomputeConn } from './city.js';
import { occCode, citiesOf, unitStr, armyPower, cityMaxHp, captureCity, showEnd } from './army.js';
import { tintOwner, addBotBuilding } from './bots.js';
import { ERAS } from './science.js';
import { side, renderRes } from './ui.js';
import { kv, renderSide } from './ui-panels.js';
import { haptic } from './telegram.js';
import { TRADE_RES, TILE_KEYS, esc, netSend, netDrop } from './net.js';

function pubMsg() { const b = []; for (const x of S.buildings) { if (x.type === 'ruin') continue; const city = x.type === 'center' || x.type === 'city';
    b.push([x.id, x.type, x.i, x.j, x.lvl || 1, x.era || 0, x.done ? 1 : 0, Math.round((x.prog || 0) * 100) / 100, x.r || 0, city ? x.name || '' : '', city ? Math.round(x.hp ?? cityMaxHp(x)) : 0, city ? Math.round(cityMaxHp(x)) : 0]); }
  const rd = []; for (let k = 0; k < N * N; k++) if (S.road[k] && S.roadBy[k] !== 2) rd.push(k);
  return { t: 'pub', br: S.borderR, era: S.era, b, rd }; }
function sendPub() { const m = pubMsg(), sig = JSON.stringify(m), now = performance.now(); if (sig === NET.pubSig && now - NET.pubForceT < 10000) return; NET.pubSig = sig; NET.pubForceT = now; netSend(m); }
function sendUnits() { const l = []; for (const u of S.units) { if (u.mirror || u.owner || u.hp <= 0) continue;
    l.push([u.id, u.type, Math.round(u.x * 10), Math.round(u.z * 10), Math.round(u.hp * 10), Math.round(u.supply), Math.round(unitStr(u) * 100), u.fighting ? 1 : 0, u.city && u.city.mirror && u.city.rid >= 0 && u.city.type !== 'ruin' ? u.city.rid : -1]); }
  const ch = []; for (const c of S.buildings) if ((c.type === 'center' || c.type === 'city') && c.done && c.hp != null && c.hp < cityMaxHp(c) - 0.5) ch.push([c.id, Math.round(c.hp)]);
  const empty = !l.length && !ch.length; if (empty && NET.uEmpty) return; NET.uEmpty = empty; netSend({ t: 'u', l, ch }); }
function sendWood() { if (!NET.woodSent) NET.woodSent = new Float32Array(N * N).fill(-9); const d = [];
  for (let k = 0; k < N * N && d.length < 9000; k++) { if (S.owned[k] !== 1) continue; const w = Math.round(S.wood[k]); if (Math.abs(NET.woodSent[k] - w) < 2) continue; NET.woodSent[k] = w; d.push(k, w, Math.round(S.woodCap[k])); }
  if (d.length) netSend({ t: 'w', d }); }
function sendEv(e) { if (!S.mp) return; e.id = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6); S.mp.out.push(e); netSend({ t: 'ev', e }); }
setInterval(() => { if (!NET.mp) return; const now = performance.now();
  if (NET.conn && NET.conn.open && now - NET.lastRx > 12000) { try { NET.conn.close(); } catch (e) {} netDrop(); return; }
  if (!(NET.conn && NET.conn.open)) { renderNetWait(); return; }
  if (!(S && S.started && S.mp)) { if (now - NET.hbT > 2000) { NET.hbT = now; netSend({ t: 'ping' }); } return; }
  if (now - NET.hbT > 1000) { NET.hbT = now; netSend({ t: 'hb', time: S.time, sp: UI.speed, pop: Math.round(S.pop), era: S.era, br: S.borderR, sol: S.soldiers, name: NET.name }); }
  if (now - NET.uT > 250) { NET.uT = now; sendUnits(); }
  if (now - NET.pubT > 1000) { NET.pubT = now; sendPub(); }
  if (now - NET.wT > 6000) { NET.wT = now; sendWood(); }
  if (now - NET.evT > 3000) { NET.evT = now; for (const e of S.mp.out) netSend({ t: 'ev', e }); }
  renderNetWait(); }, 250);
// своё время не убегает от брата больше чем на полторы секунды; отставший догоняет ускоренно
function netTimeMul() { if (!NET.mp || !S.mp || NET.solo || S.over) return 1;
  if (!(NET.conn && NET.conn.open) || NET.peerTime == null) { if (!NET.waitT) NET.waitT = performance.now(); return 0; }
  const peer = NET.peerTime + (performance.now() - NET.peerTimeAt) / 1000 * (NET.peerSpeed || 0), lead = S.time - peer;
  if (lead > 1.5) { if (!NET.waitT) NET.waitT = performance.now(); return 0; } NET.waitT = 0; return lead < -2 ? Math.min(10, 1 - lead / 2) : 1; }
function renderNetWait() { const el = document.getElementById('netWait'); if (!el) return; const nm = (S && S.nat && S.nat[1] && S.nat[1].name) || 'брат';
  const show = NET.mp && S && S.started && S.mp && !S.over && !NET.solo && NET.waitT && performance.now() - NET.waitT > 2500;
  el.hidden = !show; if (show) document.getElementById('netWaitText').textContent = NET.conn && NET.conn.open ? nm + ' свернул игру или у него пауза в приложении — ждём, время у вас общее.' : 'Нет связи с братом (' + nm + '). ' + (NET.role === 'host' ? 'Ждём, пока он снова откроет партию — у него кнопка «Продолжить сохранённую партию» (комната ' + NET.room + ').' : 'Переподключаюсь…'); }

// ---------- приём мира брата ----------
function removeMirror(b) { V.envDirty = true; if (b.mesh) V.bld.remove(b.mesh); const oc = occCode(b); for (const k of tilesIn(b.i, b.j, spanOf(b.type) * 1.5)) if (S.occ[k] === oc) S.occ[k] = -1; b.type = 'ruin'; b.mesh = null; b.done = false; treesDirty(); }
function rebuildMirrorMesh(b) { const d = BUILD[b.type] || {}; if (b.mesh) V.bld.remove(b.mesh); b.mesh = d.dist ? makeDistrict(b.type, b.lvl || 1, b.era || 0) : makeBuilding(b.type); if (!bigOf(b.type)) b.mesh.scale.setScalar(1.45);
  b.mesh.position.set(wx(b.i), hAt(b.k), wz(b.j)); b.mesh.rotation.y = Math.round(ihash(b.i, b.j, 9) * 4) * Math.PI / 2; V.bld.add(b.mesh); tintOwner(b); b.mesh.visible = !!S.explored[b.k]; }
function applyPub(m) { const nat = S.nat[1]; if (!nat || !nat.alive) return; let changed = false;
  if (nat.borderR !== m.br) { nat.borderR = m.br; changed = true; } nat.era = m.era;
  const ids = new Set(m.b.map((a) => a[0])), have = new Map();
  for (const b of S.others) if (b.owner === 1 && b.mirror && b.type !== 'ruin' && b.rid >= 0) have.set(b.rid, b);
  for (const a of m.b) { const [id, type, i, j, lvl, era, done, prog, r, name, hp, hpMax] = a; let b = have.get(id);
    if (b && (b.type !== type || b.i !== i || b.j !== j)) { removeMirror(b); b = null; changed = true; }
    if (!b) { b = S.others.find((o) => o.owner === 1 && o.type === type && o.i === i && o.j === j && !(o.rid >= 0 && ids.has(o.rid) && have.get(o.rid) === o)); if (b) { b.mirror = true; b.rid = id; changed = true; } }
    if (!b) { b = addBotBuilding(nat, type, i, j, !!done); b.mirror = true; b.rid = id; b.lvl = 1; b.era = 0; changed = true; }
    if ((b.lvl || 1) !== lvl || (b.era || 0) !== era) { b.lvl = lvl; b.era = era; rebuildMirrorMesh(b); }
    if (!!b.done !== !!done) { b.done = !!done; changed = true; if (b.done && FIELD_T[type] && V.mask) setField(b, S.explored[b.k]); }
    b.prog = prog; if (r && b.r !== r) { b.r = r; changed = true; } if (name) b.name = name; if (hpMax) { b.hp = hp; b.hpMax = hpMax; }
    if (b.mesh) { const bs = bigOf(type) ? 1 : 1.45; b.mesh.scale.y = bs * (b.done ? 1 : 0.25 + 0.75 * prog); } }
  for (const b of S.others) if (b.owner === 1 && b.mirror && b.type !== 'ruin' && (b.rid >= 0 ? !ids.has(b.rid) : S.time - (b.mirrorT || 0) > 15)) { removeMirror(b); changed = true; }
  const rs = new Set(m.rd); let rch = false;
  for (let k = 0; k < N * N; k++) if (S.roadBy[k] === 2 && !rs.has(k)) { S.roadBy[k] = 0; S.road[k] = 0; drawRoad(k); rch = true; }
  for (const k of m.rd) if (!S.road[k] && S.occ[k] === -1) { S.road[k] = 1; S.roadBy[k] = 2; if (S.woodCap[k] > 0) { S.wood[k] = 0; S.woodCap[k] = 0; S.game[k] = 0; S.berriesCap[k] = 0; S.berries[k] = 0; } drawRoad(k); rch = true; }
  if (rch) { treesDirty(); recomputeConn(); }
  if (changed) { recomputeOwned(); recolor(); treesDirty(); } }
function applyUnits(m) { const nat = S.nat[1]; if (!nat) return; const seen = new Set();
  for (const a of m.l) { const [id, type, x, z, hp, sup, str, fight, c] = a; seen.add(id); let u = NET.mirrorsU.get(id) || S.units.find((v) => v.mirror && v.rid === id);
    if (!u) { u = { id: 1e6 + id, rid: id, mirror: true, owner: 1, type, x: x / 10, z: z / 10, hp: hp / 10, supply: sup, load: 0, path: null, pi: 0, target: null, city: null, home: { i: x / 10, j: z / 10 } }; S.units.push(u); }
    NET.mirrorsU.set(id, u); u.type = type; u.x = x / 10; u.z = z / 10; u.hp = hp / 10; u.supply = sup; u.rstr = str / 100; u.fighting = !!fight; u.city = c >= 0 && S.buildings[c] && S.buildings[c].type !== 'ruin' ? S.buildings[c] : null; }
  for (const u of S.units) if (u.mirror && !seen.has(u.rid)) { u.dead = true; NET.mirrorsU.delete(u.rid); }
  if (S.units.some((u) => u.dead)) S.units = S.units.filter((u) => !u.dead);
  for (const [id, hp] of m.ch || []) { const c = S.others.find((b) => b.owner === 1 && b.mirror && b.rid === id && b.type !== 'ruin'); if (c) c.hp = hp; } }
function applyWood(m) { const d = m.d; for (let q = 0; q + 2 < d.length; q += 3) { const k = d[q]; if (S.owned[k] === 1) continue; S.wood[k] = d[q + 1]; S.woodCap[k] = d[q + 2]; } treesDirty(); }

// ---------- события: война, мир, обмен, подарки, чат, захват ----------
function onEv(e) { const nat = S.nat[1]; if (!nat) return; const nm = nat.name;
  switch (e.k) {
    case 'war': nat.rel = 'war'; nat.warSince = S.time; nat.peaceIn = nat.peaceOut = false; msg(nm + ' объявляет вам войну!', 'warn', citiesOf(1)[0] && citiesOf(1)[0].k); haptic(); break;
    case 'peaceAsk': if (nat.rel === 'war') { nat.peaceIn = true; msg(nm + ' предлагает мир. Ответ — в «Соседях» (J).', 'good'); } break;
    case 'peaceOk': nat.rel = 'peace'; nat.peaceIn = nat.peaceOut = false; for (const u of S.units) if (u.city && u.city.owner === 1) u.city = null; msg(nm + ': мир заключён.', 'good'); break;
    case 'peaceNo': nat.peaceOut = false; msg(nm + ' отказывается от мира.', 'warn'); break;
    case 'offer': if (TRADE_RES.includes(e.give) && TRADE_RES.includes(e.want)) { S.offers.push({ id: ++S.offerSeq, oid: e.oid, from: 1, human: true, give: e.give, ga: +e.ga, want: e.want, wa: +e.wa, t: S.time }); msg(nm + ' предлагает ' + (+e.ga) + ' ' + RES_NAME[e.give].toLowerCase() + ' за ' + (+e.wa) + ' ' + RES_NAME[e.want].toLowerCase() + '. Ответ — в «Соседях» (J).', 'good'); } break;
    case 'offerOk': { const o = S.mp.my.find((x) => x.oid === e.oid); if (o) { S.res[o.want] = (S.res[o.want] || 0) + o.wa; S.mp.my = S.mp.my.filter((x) => x !== o); msg(nm + ' принял обмен: +' + o.wa + ' ' + RES_NAME[o.want].toLowerCase() + '.', 'good'); } break; }
    case 'offerNo': case 'offerGone': { const o = S.mp.my.find((x) => x.oid === e.oid); if (o) { S.res[o.give] = (S.res[o.give] || 0) + o.ga; S.mp.my = S.mp.my.filter((x) => x !== o); msg(e.k === 'offerNo' ? nm + ' отказался от обмена — ваши ресурсы вернулись.' : 'Предложение отозвано, ресурсы вернулись.', e.k === 'offerNo' ? 'warn' : ''); } break; }
    case 'offerCancel': { const o = S.offers.find((x) => x.human && x.oid === e.oid); if (o) { S.offers = S.offers.filter((x) => x !== o); sendEv({ k: 'offerGone', oid: e.oid }); msg(nm + ' отозвал предложение обмена.'); } break; }
    case 'gift': if (TRADE_RES.includes(e.res) && e.n > 0) { S.res[e.res] = (S.res[e.res] || 0) + +e.n; msg(nm + ' дарит вам: ' + RES_NAME[e.res].toLowerCase() + ' ' + (+e.n) + '.', 'good'); } break;
    case 'chat': { const t = String(e.text || '').slice(0, 200); NET.chat.push({ who: nm, text: t }); if (NET.chat.length > 40) NET.chat.shift(); msg(esc(nm) + ': ' + esc(t), 'chat'); haptic(); break; }
    case 'lost': adoptCapture(e); break;
    case 'over': if (!S.over) { nat.alive = false; S.over = 'win'; showEnd('Победа!', esc(nm) + ' потерял все города. Партия шла ' + fmtT(S.time) + '.'); } break;
  }
  renderRes(); if (UI.selected && UI.selected.diplo) renderSide(); }
function netCityLost(city, moved) { const ks = new Set(); for (const b of moved) for (const k of tilesIn(b.i, b.j, b.type === 'center' ? S.borderR : b.type === 'city' ? b.r || 8 : 2)) ks.add(k);
  const tiles = [...ks].filter((k) => S.owned[k] === 1).map((k) => [k, ...TILE_KEYS.map((key) => Math.round(S[key][k] * 100) / 100)]);
  sendEv({ k: 'lost', ids: moved.map((b) => b.id), city: city.id, tiles }); }
function adoptCapture(e) { const list = S.others.filter((b) => b.owner === 1 && b.mirror && b.type !== 'ruin' && e.ids.includes(b.rid)), city = list.find((b) => b.rid === e.city);
  if (!city) { msg('Сеть: захваченный город не найден у вас на карте — сверю данные при следующем обмене.', 'warn'); return; }
  for (const t of e.tiles || []) { const k = t[0]; TILE_KEYS.forEach((key, q) => { if (t[q + 1] != null) S[key][k] = t[q + 1]; }); }
  captureCity(city, 0, list); updateTrees(true); }
function netAcceptOffer(o) { if ((S.res[o.want] || 0) < o.wa) { msg('Не хватает: ' + RES_NAME[o.want].toLowerCase() + '.', 'warn'); return; }
  S.res[o.want] -= o.wa; S.res[o.give] = (S.res[o.give] || 0) + o.ga; sendEv({ k: 'offerOk', oid: o.oid }); S.offers = S.offers.filter((x) => x !== o); msg(S.nat[1].name + ': обмен состоялся.', 'good'); renderSide(); renderRes(); }
function humanPanel(nat) { const f = NET.form, opts = (sel) => TRADE_RES.map((r) => `<option value="${r}" ${r === sel ? 'selected' : ''}>${RES_NAME[r]}</option>`).join('');
  const st = NET.conn && NET.conn.open ? '<span class="tag ok">на связи</span>' : '<span class="tag bad">нет связи</span>';
  let h = kv('Связь', st) + kv('Отношения', nat.rel === 'war' ? '<b style="color:var(--bad)">война</b>' : 'мир') + kv('Городов', citiesOf(nat.id).length) + kv('Жителей', nat.pop) + kv('Эпоха', ERAS[nat.era] ? ERAS[nat.era].n : '—') + kv('Сила армии', Math.round(armyPower(nat.id)) + ' (ваша ' + Math.round(armyPower(0)) + ')');
  if (nat.rel === 'war') h += nat.peaceIn ? `<p>${esc(nat.name)} предлагает мир.</p><div class="wrow"><button type="button" data-hpeaceok>Принять мир</button><button type="button" data-hpeaceno>Отказать</button></div>` : nat.peaceOut ? '<p class="muted">Предложение мира отправлено — ждём ответа.</p>' : `<button type="button" data-peace="${nat.id}">Предложить мир</button>`;
  else h += `<button type="button" data-war="${nat.id}">Объявить войну</button>`;
  h += '<h3 class="nh">Обмен и подарки</h3>' + S.mp.my.map((o) => `<div class="kv"><span>Вы даёте ${o.ga} ${RES_NAME[o.give].toLowerCase()} за ${o.wa} ${RES_NAME[o.want].toLowerCase()} — ждём ответа</span></div><div class="wrow"><button type="button" data-hcancel="${o.oid}">Отозвать</button></div>`).join('');
  h += `<div class="trade"><label>Отдаю <select data-form="give">${opts(f.give)}</select></label><input type="number" min="1" inputmode="numeric" data-form="ga" value="${f.ga}" aria-label="Сколько отдать"><label>Прошу <select data-form="want">${opts(f.want)}</select></label><input type="number" min="1" inputmode="numeric" data-form="wa" value="${f.wa}" aria-label="Сколько получить"><button type="button" data-hoffer>Предложить обмен</button></div>`;
  h += `<div class="trade"><label>Подарить <select data-form="gift">${opts(f.gift)}</select></label><input type="number" min="1" inputmode="numeric" data-form="gn" value="${f.gn}" aria-label="Сколько подарить"><button type="button" data-hgift>Подарить</button></div>`;
  h += '<p class="muted small">Отдаваемое уходит сразу и ждёт ответа; при отказе вернётся.</p>';
  h += '<h3 class="nh">Чат</h3><div class="chatlog">' + (NET.chat.slice(-8).map((c) => `<p><b>${esc(c.who)}:</b> ${esc(c.text)}</p>`).join('') || '<p class="muted">Сообщений пока нет.</p>') + `</div><div class="trade"><input type="text" maxlength="200" data-form="chat" placeholder="Сообщение" value="${esc(f.chat)}" aria-label="Сообщение брату"><button type="button" data-hchat>Отправить</button></div>`;
  return h; }
function netSideClick(e) { const nat = S.nat && S.nat[1], f = NET.form; if (!nat || !nat.human || !S.mp) return false;
  if (e.target.closest('[data-hpeaceok]')) { nat.rel = 'peace'; nat.peaceIn = nat.peaceOut = false; sendEv({ k: 'peaceOk' }); for (const u of S.units) if (u.city && u.city.owner === 1) u.city = null; msg(nat.name + ': мир заключён.', 'good'); renderSide(); return true; }
  if (e.target.closest('[data-hpeaceno]')) { nat.peaceIn = false; sendEv({ k: 'peaceNo' }); renderSide(); return true; }
  if (e.target.closest('[data-hoffer]')) { const ga = Math.floor(+f.ga), wa = Math.floor(+f.wa);
    if (!(ga > 0 && wa > 0) || f.give === f.want) { msg('Обмен: укажите разные ресурсы и количества больше нуля.', 'warn'); return true; }
    if ((S.res[f.give] || 0) < ga) { msg('Не хватает: ' + RES_NAME[f.give].toLowerCase() + '.', 'warn'); return true; }
    S.res[f.give] -= ga; const oid = Math.random().toString(36).slice(2, 10); S.mp.my.push({ oid, give: f.give, ga, want: f.want, wa, t: S.time }); sendEv({ k: 'offer', oid, give: f.give, ga, want: f.want, wa }); msg('Предложение обмена отправлено. Пока брат не ответит, отданное лежит в залоге.'); renderRes(); renderSide(); return true; }
  const hc = e.target.closest('[data-hcancel]'); if (hc) { sendEv({ k: 'offerCancel', oid: hc.dataset.hcancel }); msg('Отзываю предложение — ресурсы вернутся, если брат его ещё не принял.'); return true; }
  if (e.target.closest('[data-hgift]')) { const n = Math.floor(+f.gn); if (!(n > 0) || (S.res[f.gift] || 0) < n) { msg('Не хватает: ' + RES_NAME[f.gift].toLowerCase() + '.', 'warn'); return true; } S.res[f.gift] -= n; sendEv({ k: 'gift', res: f.gift, n }); msg('Подарок отправлен: ' + n + ' ' + RES_NAME[f.gift].toLowerCase() + '.', 'good'); renderRes(); return true; }
  if (e.target.closest('[data-hchat]')) { netChat(); return true; }
  return false; }
function netChat() { const t = String(NET.form.chat || '').trim().slice(0, 200); if (!t) return; sendEv({ k: 'chat', text: t }); NET.chat.push({ who: 'Вы', text: t }); NET.form.chat = ''; const a = document.activeElement; if (a && a.blur) a.blur(); renderSide(); }
side.addEventListener('input', (e) => { const k = e.target.dataset && e.target.dataset.form; if (k) NET.form[k] = e.target.type === 'number' ? +e.target.value : e.target.value; });
side.addEventListener('change', (e) => { const k = e.target.dataset && e.target.dataset.form; if (k) NET.form[k] = e.target.type === 'number' ? +e.target.value : e.target.value; });
side.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset && e.target.dataset.form === 'chat') { e.preventDefault(); NET.form.chat = e.target.value; netChat(); } });

export { pubMsg, sendPub, sendEv, netTimeMul, applyPub, applyUnits, applyWood, onEv, netCityLost, netAcceptOffer, humanPanel, netSideClick };
