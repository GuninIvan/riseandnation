// Стратег Гейм · save.js — Сохранение и загрузка партии.
import './ui-input.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import { ihash, N, BUILD } from './data.js';
import { S, setS, NET, generate, tilesIn } from './mapgen.js';
import { MOBILE, wx, wz, hAt } from './gfx.js';
import { V, buildWorld, recolor, updateTrees } from './gfx-world.js';
import { makeDistrict, makeBuilding } from './models.js';
import { UI, msg, fmtT, recomputeOwned } from './core.js';
import { bigOf, drawRoad, recomputeConn } from './city.js';
import { citiesOf } from './army.js';
import { tintOwner } from './bots.js';
import { alloc } from './finance.js';
import { renderRes } from './ui.js';
import { renderBuildList } from './ui-build.js';
import { renderSide } from './ui-panels.js';
import { flyTo } from './ui-input.js';
import { TG } from './telegram.js';
import { startEl } from './start.js';
import { netClose, netResume } from './net.js';

// ======================= СОХРАНЕНИЕ =======================
const SAVE_KEY = 'strateg-save-v1', ARRS = ['wood', 'woodCap', 'cut', 'stone', 'stoneAcc', 'stoneAcc0', 'copper', 'copperAcc', 'copperAcc0', 'gold', 'game', 'fish', 'berries', 'berriesCap', 'soil', 'explored', 'owned', 'road', 'roadBy', 'occ'];
const SKIP = new Set(['mesh', 'path', 'tiles', 'cnext', 'cdist', 'conn', 'moodTile', '_alarm', '_idle']);
function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
function unb64(t) { const s = atob(t), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
async function gz(str) { const cs = new Blob([str]).stream().pipeThrough(new CompressionStream('gzip')); return new Uint8Array(await new Response(cs).arrayBuffer()); }
async function ungz(u8) { const ds = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip')); return await new Response(ds).text(); }
const SNAP_C = {};
function arrSum(a) { const u = new Uint32Array(a.buffer, a.byteOffset, a.byteLength >> 2); let h1 = 2166136261, h2 = 5381; for (let i = 0; i < u.length; i++) { const x = u[i]; h1 = Math.imul(h1 ^ x, 16777619); h2 = (Math.imul(h2, 33) + x) | 0; } for (let i = u.length * 4; i < a.byteLength; i++) { const x = new Uint8Array(a.buffer, a.byteOffset + i, 1)[0]; h1 = Math.imul(h1 ^ x, 16777619); h2 = (Math.imul(h2, 33) + x) | 0; } return h1 + ':' + h2 + ':' + a.byteLength; }
function snapshot() {
  const arrs = {}; for (const a of ARRS) { const sum = arrSum(S[a]), c = SNAP_C[a]; if (c && c.sum === sum && c.seed === S.seed) arrs[a] = c.b; else { arrs[a] = b64(new Uint8Array(S[a].buffer.slice(0))); SNAP_C[a] = { sum, seed: S.seed, b: arrs[a] }; } }
  const strip = (b) => { const o = {}; for (const [k, v] of Object.entries(b)) if (!SKIP.has(k)) o[k] = v; return o; };
  const plain = {}; for (const [k, v] of Object.entries(S)) { if (ARRS.includes(k) || ArrayBuffer.isView(v) || ['buildings', 'others', 'H', 'h', 'type', 'fert0', 'clay', 'river', 'forestList', 'fishList', 'startStats', 'scout'].includes(k) || SKIP.has(k)) continue; plain[k] = v; }
  if (plain.units) plain.units = plain.units.map((u) => Object.assign({}, u, { city: u.city ? { ref: u.city.owner || 0, id: u.city.id } : null }));
  return JSON.stringify({ v: 1, seed: S.seed, arrs, plain, scout: S.scout && { x: S.scout.x, z: S.scout.z }, buildings: S.buildings.map(strip), others: S.others.map(strip) }); }
async function saveGame(quiet) { if (!S || !S.started || S.over) return; try { const z = b64(await gz(snapshot())); try { localStorage.setItem(SAVE_KEY, z); } catch (e) {}
    if (TG && TG.CloudStorage) { const parts = []; for (let i = 0; i < z.length; i += 4000) parts.push(z.slice(i, i + 4000)); if (parts.length < 900) { parts.forEach((p, n) => TG.CloudStorage.setItem('s' + n, p)); TG.CloudStorage.setItem('sn', String(parts.length)); } }
    if (!quiet) msg('Партия сохранена.', 'good'); } catch (e) { if (!quiet) msg('Не удалось сохранить: ' + e.message, 'warn'); } }
async function readSave() { let z = null; try { z = localStorage.getItem(SAVE_KEY); } catch (e) {}
  if (!z && TG && TG.CloudStorage) z = await new Promise((res) => TG.CloudStorage.getItem('sn', (e, n) => { n = +n || 0; if (!n) return res(null); const keys = Array.from({ length: n }, (_, q) => 's' + q); TG.CloudStorage.getItems(keys, (e2, v) => res(v ? keys.map((k) => v[k] || '').join('') : null)); }));
  return z; }
async function loadGame() {
  const z = await readSave(); if (!z) return false; if (NET.mp) { netClose(); NET.mp = false; NET.lobby = false; } const data = JSON.parse(await ungz(unb64(z)));
  setS(generate(data.seed)); S.started = true; UI.selected = null; UI.mode = null; buildWorld();
  for (const a of ARRS) { if (!data.arrs[a]) continue; const u8 = unb64(data.arrs[a]); S[a] = new S[a].constructor(u8.buffer); }
  Object.assign(S, data.plain); S.scout = data.scout ? { x: data.scout.x, z: data.scout.z, tx: null, tz: null } : null; V.scout.visible = !!S.scout;
  const rebuild = (b) => { const d = BUILD[b.type] || {}; b.tiles = d.dist ? tilesIn(b.i, b.j, 1.5) : d.R ? tilesIn(b.i, b.j, d.R) : []; if (b.type === 'ruin') return b;
    b.mesh = d.dist ? makeDistrict(b.type, b.lvl || 1, b.era || 0) : makeBuilding(b.type); if (!bigOf(b.type)) b.mesh.scale.setScalar(1.45); b.mesh.position.set(wx(b.i), hAt(b.k), wz(b.j)); b.mesh.rotation.y = Math.round(ihash(b.i, b.j, 9) * 4) * Math.PI / 2; V.bld.add(b.mesh); if (b.owner) tintOwner(b); return b; };
  S.buildings = data.buildings.map(rebuild); S.others = data.others.map(rebuild);
  for (const u of S.units || []) if (u.city && u.city.ref != null) { const r = u.city; u.city = (r.ref ? S.others : S.buildings).find((b) => b.id === r.id && (b.owner || 0) === r.ref) || null; }
  for (let k = 0; k < N * N; k++) if (S.road[k]) drawRoad(k);
  if (V.umesh) V.umesh.clear();
  recomputeOwned(); recomputeConn(); alloc(); recolor(); updateTrees(true); startEl.style.display = 'none'; UI.rates = {}; UI.prevRes = {};
  const c = citiesOf(0)[0] || S.buildings[0]; if (c) flyTo(c.i, c.j, MOBILE ? 92 : 74); renderBuildList(); renderRes(); renderSide(); msg('Партия загружена: ' + fmtT(S.time) + ' игрового времени.', 'good'); if (S.mp) { msg('Это сетевая партия: подключаюсь к брату…', 'good'); netResume(); } return true; }
setInterval(() => { if (S && S.started && UI.speed > 0) saveGame(true); }, 60000);
addEventListener('visibilitychange', () => { if (document.hidden) saveGame(true); });

export { snapshot, saveGame, readSave, loadGame };
