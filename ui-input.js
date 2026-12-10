// Стратег Гейм · ui-input.js — Интерфейс: кнопки скорости и слоёв, мышь и пальцы, клавиши, полёт камеры.
import './ui-panels.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import * as THREE from 'three';
import { N, HALF, BUILD } from './data.js';
import { S, NET } from './mapgen.js';
import { renderer, MOBILE, camera, controls, QUAL, setGfx, gfxLabel, MAT, wx, wz, ti, tj, hAt } from './gfx.js';
import { V, recolor } from './gfx-world.js';
import { UI, msg, canPlace, place } from './core.js';
import { bigOf, paintRoad, recomputeConn } from './city.js';
import { bAt, atWar, citiesOf, tileOf, order } from './army.js';
import { tip, renderRes } from './ui.js';
import { btip, renderBuildList } from './ui-build.js';
import { note, toggleLog, setMode, showBanner, renderSide } from './ui-panels.js';
import { saveGame } from './save.js';
import { haptic } from './telegram.js';
import { newGame } from './start.js';
import { netSend } from './net.js';

document.querySelectorAll('[data-speed]').forEach((b) => b.addEventListener('click', () => setSpeed(+b.dataset.speed)));
function setSpeed(s, fromNet) { if (NET.mp && S && S.mp && !fromNet && UI.speed !== s) { NET.spT = performance.now(); netSend({ t: 'sp', v: s }); } UI.speed = s; document.querySelectorAll('[data-speed]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.speed === s))); }
const LAYERS = ['обычный', 'плодородие', 'залежи', 'настроение', 'товары и нехватки', 'возраст застройки'];
document.getElementById('layerBtn').addEventListener('click', toggleLayer);
function goHome() { const c = citiesOf(0)[0] || S.buildings[0]; if (c) flyTo(c.i, c.j, MOBILE ? 92 : 74); }
document.getElementById('homeBtn').addEventListener('click', goHome);
document.getElementById('saveBtn').addEventListener('click', () => saveGame()); document.getElementById('saveBtn2').addEventListener('click', () => saveGame());
function openFin() { UI.selected = { fin: true }; renderSide(); if (MOBILE) { document.body.dataset.sheet = 'side'; document.querySelectorAll('.tabbar button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sheet === 'fin'))); } }
document.getElementById('finBtn').addEventListener('click', openFin);
function openGoods() { UI.selected = { goods: true, good: null }; renderSide(); if (MOBILE) { document.body.dataset.sheet = 'side'; document.querySelectorAll('.tabbar button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sheet === 'goods'))); } }
document.getElementById('goodsBtn').addEventListener('click', openGoods);
function openSci() { UI.selected = { sci: true }; renderSide(); if (MOBILE) { document.body.dataset.sheet = 'side'; document.querySelectorAll('.tabbar button').forEach((b) => b.setAttribute('aria-pressed', 'false')); } }
document.getElementById('sciBtn').addEventListener('click', openSci);
function openPanel(sel) { UI.selected = sel; renderSide(); if (MOBILE) { document.body.dataset.sheet = 'side'; document.querySelectorAll('.tabbar button').forEach((b) => b.setAttribute('aria-pressed', 'false')); } }
function selectAll() { S.selUnits = S.units.filter((u) => !u.owner && u.hp > 0).map((u) => u.id); if (!S.selUnits.length) { msg('Войск пока нет: наберите их в военном районе.'); return; } openPanel({ army: true }); }
document.getElementById('diploBtn').addEventListener('click', () => openPanel({ diplo: true })); document.getElementById('diploBtn2').addEventListener('click', () => openPanel({ diplo: true })); document.getElementById('armyBtn2').addEventListener('click', selectAll); document.getElementById('sciBtn2').addEventListener('click', openSci);
function toggleLayer() { UI.layer = (UI.layer + 1) % 6; document.getElementById('layerBtn').textContent = '🗺️ Слой: ' + LAYERS[UI.layer]; document.getElementById('layerBtn2').textContent = 'Слой: ' + LAYERS[UI.layer]; recolor(); }
document.getElementById('newMap').addEventListener('click', () => newGame(Math.floor(Math.random() * 1e9)));
function gfxClick() { const next = { auto: 'fast', fast: 'best', best: 'auto' }[QUAL.mode]; setGfx(next); const fps = Math.round(QUAL.fps);
  note({ auto: '🎛️ Графика: авто — сама снижает чёткость, если тормозит', fast: '🎛️ Графика: быстрая — меньше чёткость, плавнее', best: '🎛️ Графика: красивая — полная чёткость' }[next] + (fps ? ' · сейчас ' + fps + ' кадров/с' : '')); }
document.getElementById('gfxBtn').addEventListener('click', gfxClick); document.getElementById('gfxBtn2').addEventListener('click', gfxClick); gfxLabel();

// ----- мышь -----
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
function pick(cx, cy) { const r = UI.stageRect || (UI.stageRect = renderer.domElement.getBoundingClientRect()); ndc.set((cx - r.left) / r.width * 2 - 1, -(cy - r.top) / r.height * 2 + 1); ray.setFromCamera(ndc, camera);
  let y = 1; for (let it = 0; it < 4; it++) { plane.constant = -y; if (!ray.ray.intersectPlane(plane, hit)) return null; const i = ti(hit.x), j = tj(hit.z); if (i < 0 || j < 0 || i >= N || j >= N) return null; y = hAt(j * N + i); }
  const i = ti(hit.x), j = tj(hit.z); return { i, j, k: j * N + i, x: hit.x, z: hit.z }; }
let down = null;
const pointers = new Set(); let painting = null;
renderer.domElement.addEventListener('pointerdown', (e) => { pointers.add(e.pointerId); down = { x: e.clientX, y: e.clientY, b: e.button, n: (down && down.t > performance.now() - 400) ? 2 : 1, t: performance.now() };
  if ((UI.mode === 'road' || UI.mode === 'unroad') && e.button === 0 && pointers.size === 1 && S.started) { const p = pick(e.clientX, e.clientY); painting = p ? { k: p.k } : null; if (p) paintRoad(p.k, UI.mode === 'unroad'); } else painting = null; });
function paintLine(k0, k1, rem) { let i0 = k0 % N, j0 = (k0 / N) | 0; const i1 = k1 % N, j1 = (k1 / N) | 0; let guard = 0;
  while ((i0 !== i1 || j0 !== j1) && guard++ < 200) { if (Math.abs(i1 - i0) >= Math.abs(j1 - j0)) i0 += Math.sign(i1 - i0); else j0 += Math.sign(j1 - j0); paintRoad(j0 * N + i0, rem); } }
addEventListener('pointerup', (e) => { pointers.delete(e.pointerId); if (painting) { painting = null; recomputeConn(); renderRes(); } });
addEventListener('pointercancel', (e) => { pointers.delete(e.pointerId); painting = null; });
renderer.domElement.addEventListener('pointerup', (e) => { if (!down) return; const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6, btn = down.b; down = null; if (moved || !S.started) return;
  if (btn === 2) { setMode(null); return; } const p = pick(e.clientX, e.clientY); if (!p) return; onClick(p); });
renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
renderer.domElement.addEventListener('pointermove', (e) => { if (painting && pointers.size === 1) { const p = pick(e.clientX, e.clientY); if (p && p.k !== painting.k) { paintLine(painting.k, p.k, UI.mode === 'unroad'); painting.k = p.k; } return; } if (pointers.size > 1) painting = null;
  if (!S || !S.started || !UI.mode) return; UI.hoverAt = { x: e.clientX, y: e.clientY }; });
function hover(p, cx, cy) {
  if (UI.mode === 'road' || UI.mode === 'unroad') { V.ghost.visible = true; V.ghost.material = MAT.ghostOk; V.ghost.scale.set(1, 0.2, 1); V.ghost.position.set(wx(p.i), hAt(p.k) + 0.1, wz(p.j)); V.ghostRing.visible = false;
    if (cx > -900) { tip.style.display = 'block'; tip.innerHTML = UI.mode === 'road' ? 'Зажмите и ведите. ' + (S.type[p.k] === 1 ? 'Мост: 6 дерева, 4 камня' : '2 дерева за клетку') : 'Зажмите и ведите по дороге'; tip.style.left = cx + 14 + 'px'; tip.style.top = cy + 14 + 'px'; } return; }
  if (UI.mode === 'scout') { tip.style.display = 'block'; tip.textContent = 'Отправить разведчика сюда'; tip.style.left = cx + 14 + 'px'; tip.style.top = cy + 14 + 'px'; return; }
  const [ok, why] = canPlace(UI.mode, p.i, p.j), d = BUILD[UI.mode];
  V.ghost.visible = V.ghostRing.visible = true; V.ghost.material = V.ghostRing.material = ok ? MAT.ghostOk : MAT.ghostBad;
  const big = bigOf(UI.mode); V.ghost.scale.set(big ? 3 : 1, big ? 0.4 : 1, big ? 3 : 1); V.ghost.position.set(wx(p.i), hAt(p.k) + (big ? 0.2 : 0.45), wz(p.j)); V.ghostRing.visible = !!d.R && !d.dist; V.ghostRing.scale.setScalar((d.R || 1) + 0.5); V.ghostRing.position.set(wx(p.i), hAt(p.k) + 0.12, wz(p.j));
  tip.style.display = 'block'; tip.innerHTML = `<b>${d.name}</b><br>${why}`; tip.style.left = cx + 14 + 'px'; tip.style.top = cy + 14 + 'px'; }
function onClick(p) {
  if (UI.mode === 'scout') { S.scout.tx = p.i; S.scout.tz = p.j; S.scout.path = null; S.scoutMark = p; msg('Разведчик отправлен.', '', p.k); setMode(null); return; }
  if (UI.mode === 'road' || UI.mode === 'unroad') return;
  if (UI.mode && MOBILE) { if (UI.pending && UI.pending.k === p.k) { build(p); return; } UI.pending = p; hover(p, -999, -999); tip.style.display = 'none'; showBanner(); return; }
  if (UI.mode) { build(p); return; }
  // отряды: выбрать свой или отдать приказ выбранным
  let near = null, nd = 1.3; for (const u of S.units) { const d = Math.hypot(u.x - (p.x + HALF - 0.5), u.z - (p.z + HALF - 0.5)); if (u.hp > 0 && d < nd && (u.owner === 0 || S.explored[tileOf(u)])) { nd = d; near = u; } }
  if (near && near.owner === 0) { S.selUnits = e_shift ? [...new Set([...S.selUnits, near.id])] : [near.id]; openPanel({ army: true }); return; }
  const sel = S.units.filter((u) => S.selUnits.includes(u.id) && u.hp > 0);
  if (sel.length && UI.selected && UI.selected.army) { const tb = bAt(p.k), city = tb && tb.owner && (tb.type === 'center' || tb.type === 'city') ? tb : null;
    if ((city && !atWar(0, city.owner)) || (near && near.owner && !atWar(0, near.owner))) { msg('С ' + S.nat[(city || near).owner].name + ' мир. Войну объявляют в «Соседях» (J).', 'warn'); return; }
    let ok = 0; sel.forEach((u, n) => { u.city = city; const ti = (near ? Math.round(near.x) : p.i) + (n % 3) - 1, tj = (near ? Math.round(near.z) : p.j) + Math.floor(n / 3) % 3 - (city ? -2 : 1); if (order(u, ti, tj)) ok++; });
    msg(ok ? (city ? 'Отряды идут на штурм.' : near ? 'Отряды атакуют.' : 'Отряды выступили.') : 'Туда не пройти.', ok ? '' : 'warn', p.k); return; }
  const fb = bAt(p.k); if (fb && fb.owner) { UI.selected = { foreign: fb.id }; renderSide(); if (MOBILE) { document.body.dataset.sheet = 'side'; } return; }
  const id = S.occ[p.k]; UI.selected = id >= 0 && S.buildings[id].type !== 'ruin' ? { b: id } : { k: p.k }; renderSide(); if (MOBILE) { document.body.dataset.sheet = 'side'; document.querySelectorAll('.tabbar button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sheet === 'side'))); } }
function build(p) { haptic(); const err = place(UI.mode, p.i, p.j); if (err) { msg('Нельзя построить: ' + err.toLowerCase(), 'warn'); return; } const b = S.buildings[S.buildings.length - 1]; UI.selected = { b: b.id }; if (!e_shift) setMode(null); renderSide(); renderRes(); renderBuildList(); }
let e_shift = false;
addEventListener('keydown', (e) => { e_shift = e.shiftKey; if (!S || !S.started) return; if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
  if (e.code === 'Space') { e.preventDefault(); setSpeed(UI.speed === 0 ? 1 : 0); }
  else if (e.key === 'h' || e.key === 'H' || e.key === 'р' || e.key === 'Р') goHome();
  else if (e.key === 'Escape') { setMode(null); UI.selected = null; S.selUnits = []; renderSide(); if (UI.buildCat) { UI.buildCat = null; renderBuildList(true); } toggleLog(false); btip.hidden = true; }
  else if (e.key === 'm' || e.key === 'M' || e.key === 'ь' || e.key === 'Ь') toggleLog();
  else if (e.key === 'r' || e.key === 'R' || e.key === 'к' || e.key === 'К') setMode('scout');
  else if (e.key === 'l' || e.key === 'L' || e.key === 'д' || e.key === 'Д') toggleLayer();
  else if (e.key === 'f' || e.key === 'F' || e.key === 'а' || e.key === 'А') openFin();
  else if (e.key === 'g' || e.key === 'G' || e.key === 'п' || e.key === 'П') openGoods();
  else if (e.key === 'k' || e.key === 'K' || e.key === 'л' || e.key === 'Л') openSci();
  else if (e.key === 'j' || e.key === 'J' || e.key === 'о' || e.key === 'О') openPanel({ diplo: true });
  else if (e.key === 'v' || e.key === 'V' || e.key === 'м' || e.key === 'М') selectAll();
  else { const t = Object.entries(BUILD).find(([, d]) => d.key === e.key); if (t) setMode(t[0]); }
  if (PAN_KEYS[e.code] && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); PANK.add(e.code); } });
addEventListener('keyup', (e) => { e_shift = e.shiftKey; PANK.delete(e.code); });
addEventListener('blur', () => PANK.clear());
const PAN_KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1] }, PANK = new Set(), _pan = new THREE.Vector3();
function keyPan(dt) { if (!PANK.size) return; let x = 0, z = 0; for (const c of PANK) { const v = PAN_KEYS[c]; x += v[0]; z += v[1]; } if (!x && !z) return;
  const L = Math.hypot(x, z), sp = 34 * Math.max(0.45, camera.position.distanceTo(controls.target) / 70) * dt; _pan.set(x / L * sp, 0, z / L * sp); controls.target.add(_pan); camera.position.add(_pan); UI.fly = null; }

// Плавное приближение: колесо (и щипок на тачпаде) меняет желаемое расстояние ZOOM.to, а zoomTick в кадре доводит камеру.
// Слушаем раньше OrbitControls (фаза перехвата на window) и не пускаем событие дальше — иначе он дёрнул бы камеру скачком.
const ZOOM = { to: null }, _zo = new THREE.Vector3();
addEventListener('wheel', (e) => { if (e.target !== renderer.domElement) return; e.preventDefault(); e.stopPropagation();
  const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY, d = ZOOM.to ?? camera.position.distanceTo(controls.target);
  ZOOM.to = Math.min(controls.maxDistance, Math.max(controls.minDistance, d * Math.pow(1.1, dy / 100))); UI.fly = null; }, { capture: true, passive: false });
function zoomTick(dt) { if (ZOOM.to == null) return; const off = _zo.copy(camera.position).sub(controls.target), d = off.length(), nd = d + (ZOOM.to - d) * (1 - Math.exp(-dt * 12));
  if (Math.abs(ZOOM.to - nd) < 0.02) { off.setLength(ZOOM.to); ZOOM.to = null; } else off.setLength(nd); camera.position.copy(controls.target).add(off); }

function flyTo(i, j, d) { ZOOM.to = null; const to = new THREE.Vector3(wx(i), 0, wz(j)); UI.fly = { from: controls.target.clone(), to, t: 0, dist: d }; }

export { setSpeed, openFin, openGoods, selectAll, toggleLayer, pick, hover, build, keyPan, flyTo, zoomTick };
