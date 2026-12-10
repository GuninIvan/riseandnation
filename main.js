// Стратег Гейм · main.js — Цикл: кадр, шаг времени, запуск, крючки для проверки.
import './update.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import * as THREE from 'three';
import { clamp, lerp, N, HALF, DT, RES, BUILD, DISTRICTS } from './data.js';
import { S, NET, balance } from './mapgen.js';
import { renderer, MOBILE, scene, camera, CAM_OFF, controls, composer, QQ, gtao, setupPost, render, QUAL, applyQuality, qualityTick, setGfx, tmp, setI, hAt, UT } from './gfx.js';
import { setCount, SHD, shadowsDirty, shadowTick, V, recolor, updateTrees, lodTick, updateDeposits, depStatic, depAnim, fillBridges, updateBorder } from './gfx-world.js';
import { makeDistrict0, makeBuilding0 } from './models.js';
import { updateDecor, updateWear } from './ground.js';
import { BB_K, bbCell, bbBegin, bbPush, bbEnd, smokeTick, PROTO, batSync, alarmsTick, drawAlarms, unitsDraw } from './gfx-fast.js';
import { UI, msg, findPath, canPlace, available, place } from './core.js';
import { bigOf, paintRoad, recomputeConn, housing, conditions, setDistrictMesh } from './city.js';
import { moodOf, topReasons } from './people.js';
import { citiesOf, armyPower, spawnUnit, recruit, order, captureCity } from './army.js';
import { declareWar, botThink, botsTick } from './bots.js';
import { has, addKnowledge, scienceTick } from './science.js';
import { stockOf, goodsTick } from './goods.js';
import { payOf, alloc, deposit, financeTick, upkeep } from './finance.js';
import { step, sustainable, overUse } from './sim.js';
import { tip, renderRes } from './ui.js';
import { THUMB, renderBuildList, THUMBS, makeThumbs } from './ui-build.js';
import { toggleLog, renderSide } from './ui-panels.js';
import { setSpeed, selectAll, pick, hover, keyPan, flyTo, zoomTick } from './ui-input.js';
import { snapshot, saveGame, loadGame } from './save.js';
import { newGame, begin } from './start.js';
import { netSend } from './net.js';
import { pubMsg, sendPub, netTimeMul } from './net-sync.js';
import { checkUpdate } from './update.js';

// ======================= ЦИКЛ =======================
const clock = new THREE.Clock(); let uiT = 0, visT = 0, fogT = 0, frames = 0, fpsT = 0; window.__fps = 0;
let acc = 0;
function advance(sec) { acc += sec; let n = 0; while (acc >= DT && n < 40) { step(DT); acc -= DT; n++; } if (n >= 40) acc = 0; }
function frame() {
  const dt = Math.min(clock.getDelta(), 0.1), now = clock.elapsedTime, tms = performance.now();
  if (QUAL.lastT) qualityTick(tms - QUAL.lastT); QUAL.lastT = tms;
  bbBegin();
  if (S && S.started) {
    advance(dt * UI.speed * netTimeMul()); smokeTick(UI.speed ? dt : 0);
    V.wt = (V.wt || 0) + dt * UI.speed; // время повозок, мельниц и прохожих: копится, поэтому при смене скорости и паузе ничего не прыгает
    uiT += dt; if (uiT > 0.25) { uiT = 0; const gdt = S.time - (UI.prevRes.t ?? S.time); if (gdt > 0) for (const [k] of RES) { const d = S.res[k] - (UI.prevRes[k] ?? S.res[k]); UI.rates[k] = lerp(UI.rates[k] || 0, d / gdt * 60, 0.15); } for (const [k] of RES) UI.prevRes[k] = S.res[k]; UI.prevRes.t = S.time; renderRes(); }
    visT += dt; if (visT > 0.5) { visT = 0; S.vis2 = (S.vis2 || 0) + 1; V.treesSoon = false; updateTrees(); depStatic(); alarmsTick(); if (V.envDirty) { V.envDirty = false; updateWear(); updateDecor(); } if (UI.selected && (!(UI.selected.fin || UI.selected.goods || UI.selected.sci || UI.selected.diplo) || S.vis2 % 4 === 0)) renderSide(); for (const b of S.others) if (b.mesh) b.mesh.visible = !!S.explored[b.k]; if (S.vis2 % 4 === 0 && V.borderDirty) updateBorder(); renderBuildList(); if (S.fogDirty || UI.layer > 0) { S.fogDirty = false; recolor(); } }
    else if (V.treesSoon) { V.treesSoon = false; updateTrees(); }
    fogT += dt; if (fogT > 4) { fogT = 0; recolor(); }
    depAnim(now); if (V.bridgeDirty) fillBridges();
    if (UI.hoverAt) { const h = UI.hoverAt; UI.hoverAt = null; if (UI.mode) { const p = pick(h.x, h.y); if (!p) { V.ghost.visible = V.ghostRing.visible = false; tip.style.display = 'none'; } else hover(p, h.x, h.y); } }
    if (S.scout) { const sc = S.scout, k = clamp(Math.round(sc.z), 0, N - 1) * N + clamp(Math.round(sc.x), 0, N - 1); V.scout.position.set(sc.x - HALF + 0.5, hAt(k), sc.z - HALF + 0.5); V.scout.position.y += sc.tx != null ? Math.abs(Math.sin(now * 9)) * 0.12 : 0; }
    // отряды и тревожные значки — общими пачками
    unitsDraw(dt, now); drawAlarms(now);
    // мельницы, стройка и повозки с грузом
    let c = 0;
    for (const b of S.buildings) { if (!b.mesh || b.type === 'ruin') continue; const d = BUILD[b.type];
      if (b.mesh.userData.spin && b.done && b.w > 0 && !b.missing) b.mesh.userData.spin.rotation.z = V.wt * 0.8;
      const bs = bigOf(b.type) ? 1 : 1.45; b.mesh.scale.y = bs * (b.done ? 1 : 0.25 + 0.75 * b.prog);
      if (!b.done || !d || !(d.res || d.out || d.recipe) || b.missing || b.w === 0 || b._idle || !b.conn || c >= 96) continue;
      if (!b.path || b.path.length < 3) continue; const P = b.path, L = P.length - 1, out = d.out || (d.recipe ? d._out1 || (d._out1 = Object.keys(d.recipe.out)[0]) : null) || d.res;
      // одна повозка, на длинном пути — две; идут медленно: туда с грузом, обратно пустые
      const nCarts = L > 22 ? 2 : 1;
      for (let q = 0; q < nCarts && c < 96; q++) {
        const u = ((V.wt * 0.55 / L) + b.ph + q / nCarts) % 1, go = u < 0.5, f = (go ? u * 2 : 2 - u * 2) * L, seg = Math.min(L - 1, Math.floor(f)), fr = f - seg;
        const ka = P[seg], kb = P[seg + 1], x = lerp(ka % N, kb % N, fr), z = lerp((ka / N) | 0, (kb / N) | 0, fr), kk = fr < 0.5 ? ka : kb, y = hAt(kk) + (S.road[kk] ? 0.08 : 0);
        const ang = Math.atan2(((kb / N) | 0) - ((ka / N) | 0), (kb % N) - (ka % N)), X = x - HALF + 0.5, Z = z - HALF + 0.5;
        setI(V.carriers, c, X, y + 0.32, Z, 1, -ang); tmp.position.set(X, y + 0.18, Z); tmp.rotation.set(Math.PI / 2, 0, 0); tmp.rotateOnWorldAxis(_YAX, -ang + Math.PI / 2); tmp.scale.setScalar(1); tmp.updateMatrix(); V.wheels.setMatrixAt(c, tmp.matrix);
        setI(V.loads, c, X, y + 0.58, Z, go ? 1 : 0, -ang); V.loads.setColorAt(c, loadCol(out));
        if (go) bbPush(X, y + 1.35, Z, 0.9 / BB_K, 1, bbCell(out)); c++; } }
    setCount(V.carriers, c); setCount(V.wheels, c); setCount(V.loads, c, true);
  }
  bbEnd();
  if (UI.fly) { UI.fly.t = Math.min(1, UI.fly.t + dt * 1.2); const k = UI.fly.t * UI.fly.t * (3 - 2 * UI.fly.t), p = _fp.copy(UI.fly.from).lerp(UI.fly.to, k); const off = _fo.copy(camera.position).sub(controls.target);
    if (UI.fly.dist) off.setLength(lerp(off.length(), UI.fly.dist, k)); controls.target.copy(p); camera.position.copy(p).add(off); if (UI.fly.t >= 1) UI.fly = null; }
  keyPan(dt); zoomTick(dt);
  controls.target.x = clamp(controls.target.x, -HALF, HALF); controls.target.z = clamp(controls.target.z, -HALF, HALF); controls.target.y = 0;
  const off = _fo.copy(camera.position).sub(controls.target).normalize(), want = _fw.copy(CAM_OFF).normalize(); if (off.distanceTo(want) > 1e-3) camera.position.copy(controls.target).add(want.multiplyScalar(camera.position.distanceTo(controls.target)));
  UT.value = now; if (V && V.wn) { V.wn[0].offset.set(now * 0.012, now * 0.008); V.wn[1].offset.set(-now * 0.006, now * 0.011); }
  controls.update(); lodTick(); if (V && V.bat) batSync();
  if (THUMBS.pending && tms >= THUMBS.next) makeThumbs();
  shadowTick(tms); if (QQ !== 'off' || window.__render) render();
  frames++; fpsT += dt; if (fpsT > 1) { window.__fps = frames / fpsT; frames = 0; fpsT = 0; }
  requestAnimationFrame(frame); }
const _fp = new THREE.Vector3(), _fo = new THREE.Vector3(), _fw = new THREE.Vector3(), _YAX = new THREE.Vector3(0, 1, 0), LOADCOL = {};
function loadCol(out) { return LOADCOL[out] || (LOADCOL[out] = new THREE.Color((RES.find((r) => r[0] === out) || [0, 0, '#d9b071'])[2])); }
function viewOffset() { camera.aspect = innerWidth / innerHeight; const top = (document.querySelector('.top') || {}).offsetHeight || 0, bot = MOBILE ? 62 : 0; camera.setViewOffset(innerWidth, innerHeight, 0, (bot - top) / 2, innerWidth, innerHeight); camera.updateProjectionMatrix(); }
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); if (composer) composer.setSize(innerWidth, innerHeight); viewOffset(); UI.stageRect = null; renderRes.h = ''; });
setupPost().catch((e) => console.warn('постобработка не загрузилась — играем без неё', e));
setTimeout(viewOffset, 300);

newGame(20261205);
requestAnimationFrame(frame);
// для проверки и будущих ботов
window.dbg = { ver: GAME_VER, QUAL, SHD, gtao: () => gtao, setDistrictMesh: (b) => setDistrictMesh(b), protoBench: () => { const out = []; for (const t of DISTRICTS) for (let l = 1; l <= 3; l++) for (let e = 0; e < 3; e++) { const t0 = performance.now(); makeDistrict0(t, l, e); out.push([t + l + e, +(performance.now() - t0).toFixed(2)]); } for (const t of Object.keys(BUILD)) if (!BUILD[t].dist && t !== 'road' && t !== 'unroad') { const t0 = performance.now(); makeBuilding0(t); out.push([t, +(performance.now() - t0).toFixed(2)]); } for (const t of ['center', 'city']) { const t0 = performance.now(); makeBuilding0(t); out.push([t, +(performance.now() - t0).toFixed(2)]); } return out; }, setGfx, applyQuality, shadowsDirty, PROTO, lodTick, info: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, progs: renderer.info.programs.length, geos: renderer.info.memory.geometries, texs: renderer.info.memory.textures, batches: V.bat ? [...V.bat.pools.values()].reduce((a, p) => a + p.list.length, 0) : 0 }), checkUpdate: () => checkUpdate(), THUMB, msg: (t, c) => msg(t, c), toggleLog: (v) => toggleLog(v), renderer, scene, NET, placeFree: (t, i, j) => place(t, i, j, true), V: () => V, camera, controls, pubMsg: () => pubMsg(), sendPub: () => sendPub(), netSend: (m) => netSend(m), S: () => S, begin: (n) => begin(n), newGame: (s, o) => newGame(s, o), road: (k) => paintRoad(k), flyTo, reveal: () => { for (let k = 0; k < N * N; k++) S.explored[k] = 1; recolor(); updateTrees(true); updateDeposits(0); }, place: (t, i, j) => place(t, i, j), city: () => citiesOf(0)[0] };
window.game = { saveGame, loadGame, snapshot, sustainable, overUse, botThink, botsTick, recruit, spawnUnit, order, captureCity, declareWar, armyPower, citiesOf, selectAll, select: (id) => { UI.selected = id == null ? null : { b: id }; renderSide(); }, findPath, has, scienceTick, addKnowledge, goodsTick, stockOf, alloc, payOf, deposit, financeTick, moodOf, topReasons, get S() { return S; }, begin, place, step, advance, setSpeed, flyTo, available, balance, canPlace, newGame, BUILD, paintRoad, recomputeConn, conditions, housing, upkeep };

export { viewOffset };
