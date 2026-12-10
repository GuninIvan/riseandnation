// Стратег Гейм · ui-build.js — Интерфейс: док и меню строительства, подсказки, картинки построек.
import './ui.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import * as THREE from 'three';
import { RES_NAME, BUILD } from './data.js';
import { S } from './mapgen.js';
import { renderer, MOBILE, scene, tex } from './gfx.js';
import { makeDistrict, makeBuilding, ICON } from './models.js';
import { UI } from './core.js';
import { bigOf } from './city.js';
import { has, unlocked } from './science.js';
import { note, setMode, showBanner, openSheet } from './ui-panels.js';

const buildList = document.getElementById('buildList');
const CATS = [['food', '🌾', 'Еда'], ['build', '🪵', 'Материалы'], ['home', '🏠', 'Жильё'], ['road', '🛤️', 'Дороги'], ['city', '🏛️', 'Город'], ['know', '📜', 'Знания'], ['goods', '🧺', 'Товары'], ['metal', '⚒️', 'Металл'], ['army', '⚔️', 'Армия']];
const CAT_FALLBACK = { food: '🌾', build: '🪵', home: '🏠', road: '🛤️', city: '🏛️', know: '📜', goods: '🧺', metal: '⚒️', army: '⚔️' };
function uiCat(t) { if (t === 'road' || t === 'unroad') return 'road'; if (['market', 'city', 'admin', 'outpost'].includes(t)) return 'city'; return BUILD[t].cat || 'build'; }
const BUILD_ORDER = Object.keys(BUILD).sort((a, b) => (BUILD[a].know || 0) - (BUILD[b].know || 0));
function catTypes(cat) { return BUILD_ORDER.filter((t) => uiCat(t) === cat && !(BUILD[t].tech && !has(BUILD[t].tech)) && !(BUILD[t].minEra && S.era < BUILD[t].minEra)); }
let buildSig = '';
const THUMB = {}, dockEl = document.getElementById('dock'), flyEl = document.getElementById('fly'), btip = document.getElementById('btip');
const costChips = (t) => { const d = BUILD[t]; if (t === 'unroad') return '<b>бесплатно</b>'; return Object.entries(d.cost).map(([r, v]) => `<b class="${(S.res[r] || 0) >= v ? '' : 'no'}" title="${RES_NAME[r]}">${ICON[r] || ''}${v}</b>`).join('') + (t === 'road' ? ' за клетку' : ''); };
const poorOf = (t) => Object.entries(BUILD[t].cost).some(([r, v]) => (S.res[r] || 0) < v);
function renderDock() { let h = '';
  for (const [c, ic, nm] of CATS) { const L = catTypes(c); if (!L.length) continue; const open = L.filter((t) => unlocked(t)).length;
    h += `<button type="button" data-cat="${c}" aria-pressed="${UI.buildCat === c}" class="${open ? '' : 'locked'}" title="${nm}${open ? '' : ': откроется со знаниями'}"><span class="ic">${ic}</span><span>${nm}</span></button>`; }
  h += `<hr><button type="button" data-b="scout" aria-pressed="${UI.mode === 'scout'}" title="Послать разведчика (R)"><span class="ic">🔭</span><span>Разведка</span></button>`;
  dockEl.innerHTML = h; }
function renderBuildList(force) {
  if (MOBILE && !UI.buildCat) UI.buildCat = 'food';
  const L = UI.buildCat ? catTypes(UI.buildCat) : [], open = L.filter((t) => unlocked(t)), locked = L.filter((t) => !unlocked(t)).slice(0, 2);
  const sig = [UI.buildCat, UI.mode, S.era, Math.floor(S.res.knowledge), Object.keys(THUMB).length, open.map((t) => t + (poorOf(t) ? 0 : 1)).join(','), CATS.map(([c]) => catTypes(c).filter((t) => unlocked(t)).length).join(''), MOBILE].join('|');
  if (!force && sig === buildSig) return; buildSig = sig; renderDock();
  flyEl.hidden = !UI.buildCat; if (!UI.buildCat) return;
  const cat = CATS.find((c) => c[0] === UI.buildCat); document.getElementById('flyTitle').textContent = cat[2];
  const pic = (t) => THUMB[t] ? `<img src="${THUMB[t]}" alt="" draggable="false">` : `<i>${t === 'road' ? '🛤️' : t === 'unroad' ? '🧹' : CAT_FALLBACK[uiCat(t)]}</i>`;
  buildList.innerHTML = open.map((t) => { const d = BUILD[t], poor = poorOf(t);
      return `<button type="button" class="tile${poor ? ' poor' : ''}" data-b="${t}" aria-pressed="${UI.mode === t}"><span class="pic">${pic(t)}</span><span class="nm">${d.name}</span><span class="cost">${costChips(t)}</span></button>`; }).join('')
    + locked.map((t) => `<button type="button" class="tile lock" data-lock="${t}"><span class="pic">${pic(t)}<em>🔒 ${BUILD[t].know} 📜</em></span><span class="nm">${BUILD[t].name}</span></button>`).join('');
  const more = L.length - open.length - locked.length;
  document.getElementById('lockInfo').textContent = !open.length ? 'Здесь всё откроется со знаниями. Знания дают храм и само население.' : locked.length ? 'Замки открываются знаниями (📜 сейчас ' + Math.floor(S.res.knowledge) + ').' + (more > 0 ? ' Дальше ещё ' + more + '.' : '') : '';
  if (MOBILE) dockEl.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
function openCat(c) { UI.buildCat = UI.buildCat === c && !MOBILE ? null : c; delete document.body.dataset.log; btip.hidden = true; renderBuildList(true); }
dockEl.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.cat) openCat(b.dataset.cat); else if (b.dataset.b === 'scout') { setMode(UI.mode === 'scout' ? null : 'scout'); if (MOBILE && UI.mode) { openSheet(null); showBanner(); } } });
document.getElementById('flyClose').addEventListener('click', () => { UI.buildCat = null; btip.hidden = true; renderBuildList(true); });
buildList.addEventListener('click', (e) => { const lk = e.target.closest('[data-lock]'); if (lk) { const d = BUILD[lk.dataset.lock]; note('«' + d.name + '» откроется, когда накопите ' + d.know + ' знаний (сейчас ' + Math.floor(S.res.knowledge) + '). Знания дают храм и население.'); return; }
  const b = e.target.closest('[data-b]'); if (!b) return; const t = b.dataset.b;
  if (t !== UI.mode && poorOf(t)) { const lack = Object.entries(BUILD[t].cost).filter(([r, v]) => (S.res[r] || 0) < v).map(([r, v]) => (v - Math.floor(S.res[r] || 0)) + ' ' + RES_NAME[r].toLowerCase()).join(', '); note('Не хватает: ' + lack + '.', 'warn'); return; }
  setMode(UI.mode === t ? null : t); if (MOBILE && UI.mode) { openSheet(null); showBanner(); } });
function showTip(el) { const t = el.dataset.b || el.dataset.lock, d = BUILD[t]; if (!d || MOBILE) return; const r = el.getBoundingClientRect();
  const cost = t === 'unroad' ? 'бесплатно' : Object.entries(d.cost).map(([k, v]) => v + ' ' + RES_NAME[k].toLowerCase()).join(', ') + (t === 'road' ? ' за клетку' : '');
  const work = d.maxW ? '<p class="muted">Работников: до ' + (Array.isArray(d.maxW) ? d.maxW[d.maxW.length - 1] : d.maxW) + (d.out ? ' · даёт: ' + (RES_NAME[d.out] || d.out).toLowerCase() : '') + '</p>' : '';
  btip.innerHTML = `<b>${d.name}</b><p>${d.why || ''}</p><p class="muted">${d.need || ''}</p><p>Цена: ${cost}</p>${work}${el.dataset.lock ? '<p class="muted">🔒 Откроется при ' + d.know + ' знаниях (сейчас ' + Math.floor(S.res.knowledge) + ').</p>' : ''}${d.key ? '<p class="muted">Клавиша ' + d.key.toUpperCase() + '</p>' : ''}`;
  btip.hidden = false; const top = Math.min(innerHeight - btip.offsetHeight - 12, Math.max(8, r.top)); btip.style.left = Math.round(flyEl.getBoundingClientRect().right + 8) + 'px'; btip.style.top = Math.round(top) + 'px'; }
buildList.addEventListener('mouseover', (e) => { const el = e.target.closest('[data-b],[data-lock]'); if (el) showTip(el); });
buildList.addEventListener('mouseleave', () => { btip.hidden = true; });
// картинки зданий: рисуем их же 3D-модели в маленькие кадры
const THUMBS = { pending: false, next: 0, loaded: false };
function thumbVer() { return GAME_VER + (MOBILE ? 'm' : 'd'); }
function makeThumbs() { THUMBS.next = performance.now() + 24;
  if (!THUMBS.loaded) { THUMBS.loaded = true; try { const j = JSON.parse(localStorage.getItem('strateg-thumbs') || 'null'); if (j && j.v === thumbVer()) for (const t in j.t) if (BUILD[t]) THUMB[t] = j.t[t]; } catch (e) {} }
  const list = Object.keys(BUILD).filter((t) => !THUMB[t] && t !== 'road' && t !== 'unroad'); if (!list.length) { THUMBS.pending = false; renderBuildList(true); return; }
  const W = 168, H = 126, pr = renderer.getPixelRatio(), w = Math.round(W * pr), h = Math.round(H * pr), gl = renderer.getContext(), px = new Uint8Array(w * h * 4);
  if (!makeThumbs.sc) { const sc = new THREE.Scene(); sc.environment = scene.environment; sc.add(new THREE.HemisphereLight(0xdfe8ff, 0x6a6040, 0.85)); const kl = new THREE.DirectionalLight(0xfff0d8, 2.8); kl.castShadow = true; kl.shadow.mapSize.set(512, 512); kl.shadow.bias = -0.002; kl.shadow.normalBias = 0.02; sc.add(kl, kl.target);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.05, 0.12, 48), new THREE.MeshStandardMaterial({ map: tex('grass'), normalMap: tex('grass_n', false), roughness: 0.95 })); disc.receiveShadow = true; sc.add(disc);
    makeThumbs.sc = { sc, kl, disc, cam: new THREE.PerspectiveCamera(30, W / H, 0.05, 200), cv: Object.assign(document.createElement('canvas'), { width: w, height: h }) }; }
  const { sc, kl, disc, cam, cv } = makeThumbs.sc, cx = cv.getContext('2d'), id = cx.createImageData(w, h), oldC = renderer.getClearColor(new THREE.Color()), oldA = renderer.getClearAlpha();
  const pri = UI.buildCat ? catTypes(UI.buildCat).filter((x) => !THUMB[x] && x !== 'road' && x !== 'unroad') : [], t = pri[0] || list[0], d = BUILD[t], m = d.dist ? makeDistrict(t, t === 'res' ? 2 : 1, 1) : makeBuilding(t); if (!bigOf(t)) m.scale.setScalar(1.45); if (m.userData.alarm) m.remove(m.userData.alarm); sc.add(m); m.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(m, true), size = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3()), R = Math.max(size.x, size.z) * 0.56 + 0.12;
  disc.scale.set(R * 1.1, 1, R * 1.1); disc.position.set(c.x, -0.06, c.z);
  const dist = Math.max(R * 2.05, size.y * 1.6) + 0.25; cam.position.set(c.x + dist * 0.62, c.y * 0.5 + dist * 0.66, c.z + dist * 0.8); cam.lookAt(c.x, c.y * 0.42, c.z); cam.updateProjectionMatrix();
  kl.position.set(c.x - 4, 8, c.z + 5); kl.target.position.copy(c); Object.assign(kl.shadow.camera, { left: -R * 1.6, right: R * 1.6, top: R * 1.6, bottom: -R * 1.6, near: 0.5, far: 30 }); kl.shadow.camera.updateProjectionMatrix();
  renderer.setRenderTarget(null); renderer.setScissorTest(true); renderer.setViewport(0, 0, W, H); renderer.setScissor(0, 0, W, H); renderer.setClearColor(0x1f2623, 1); renderer.clear(); renderer.shadowMap.needsUpdate = true; renderer.render(sc, cam);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); renderer.setScissorTest(false); renderer.setViewport(0, 0, innerWidth, innerHeight); renderer.setClearColor(oldC, oldA);
  for (let y = 0; y < h; y++) id.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); cx.putImageData(id, 0, 0); THUMB[t] = cv.toDataURL('image/jpeg', 0.86);
  sc.remove(m);
  if (list.length <= 1) { THUMBS.pending = false; renderBuildList(true); try { localStorage.setItem('strateg-thumbs', JSON.stringify({ v: thumbVer(), t: THUMB })); } catch (e) {} } else if (list.length % 6 === 0) renderBuildList(true); }
setTimeout(() => { THUMBS.pending = true; }, 400);
// короткие уведомления у нижнего края; всё остальное — в журнале

export { THUMB, btip, renderBuildList, THUMBS, makeThumbs };
