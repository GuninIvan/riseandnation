// Стратег Гейм · ui.js — Интерфейс: общие элементы, полоса ресурсов, журнал.
import './sim.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import { N, RES } from './data.js';
import { S } from './mapgen.js';
import { moodColor } from './gfx-world.js';
import { ICON } from './models.js';
import { UI, fmtT, freeWorkers } from './core.js';
import { housing } from './city.js';
import { UNREST } from './people.js';
import { ERAS } from './science.js';
import { flyTo } from './ui-input.js';

// ======================= ИНТЕРФЕЙС =======================
const resEl = document.getElementById('res'), clockEl = document.getElementById('clock'), side = document.getElementById('side'), advEl = document.getElementById('adv'), tip = document.getElementById('tip');
const sideW = { set innerHTML(h) { if (h !== side._h) { side._h = h; side.innerHTML = h; } } };
function fmtN(x) { x = Math.floor(x); return x >= 10000 ? Math.round(x / 1000) + 'к' : String(x); }
function renderRes() {
  const busy = S.pop - freeWorkers();
  const html = RES.map(([k, n, c]) => { const r = UI.rates[k] || 0; const rs = Math.abs(r) < 0.05 ? '' : (r > 0 ? '+' : '−') + Math.abs(r).toFixed(r > -10 && r < 10 ? 1 : 0) + '/мин';
    return `<span class="chip" title="${n}"><i style="background:${c}"></i><em class="icon">${ICON[k] || ''}</em><span class="lbl">${n}</span> <b>${fmtN(S.res[k])}</b>${rs ? `<small class="${r < 0 ? 'neg' : ''}">${rs}</small>` : ''}</span>`; }).join('')
    + `<span class="chip" title="Рабочие руки: заняты / всего"><i style="background:#e9dfc6"></i><em class="icon">👷</em><span class="lbl">Рабочие</span> <b>${busy}/${S.pop}</b></span>`
    + `<span class="chip" title="Жильё: занято / мест"><i style="background:#d9cfb4"></i><em class="icon">🏠</em><span class="lbl">Жильё</span> <b>${S.pop}/${housing()}</b></span>`
    + (S.soldiers ? `<span class="chip" title="Солдаты в строю"><i style="background:#c8402f"></i>Войско <b>${S.soldiers}</b></span>` : '')
    + `<span class="chip era" title="Эпоха и знания"><i style="background:#8FB4D8"></i><span class="lbl">${ERAS[S.era].n}</span></span>`
    + `<span class="chip" title="Настроение народа"><i style="background:rgb(${moodColor(S.mood).map((x) => Math.round(x * 255)).join(',')})"></i><em class="icon">${S.mood >= 60 ? '🙂' : S.mood >= 40 ? '😐' : '😠'}</em><span class="lbl">Настроение</span> <b>${Math.round(S.mood)}</b>${S.unrest ? `<small class="neg">${UNREST[S.unrest]}</small>` : ''}</span>`
    + `<span class="chip" title="Товары: инструменты ускоряют добычу на 25%"><i style="background:#7a8a99"></i><em class="icon">🔨</em><span class="lbl">Инструменты</span> <b>${Math.floor(S.res.tools)}</b></span>`;
  const ck = fmtT(S.time); if (ck !== renderRes.ck) { renderRes.ck = ck; clockEl.textContent = ck; }
  renderRes.n = (renderRes.n || 0) + 1; if (html === renderRes.h && renderRes.n % 8) return; if (html !== renderRes.h) { renderRes.h = html; resEl.innerHTML = html; }
  const th = document.querySelector('.top').offsetHeight + 8; if (th !== renderRes.th) { renderRes.th = th; document.documentElement.style.setProperty('--top', th + 'px'); } }
function renderAdv() { advEl.innerHTML = S.msgs.slice(0, 40).map((m, i) => `<li class="${m.cls}" data-i="${i}" tabindex="0"><time>${fmtT(m.t)}</time><span>${m.text}</span></li>`).join('') || '<li style="color:var(--muted)">Пока всё спокойно.</li>'; }
advEl.addEventListener('click', (e) => { const li = e.target.closest('li[data-i]'); if (!li) return; const m = S.msgs[+li.dataset.i]; if (m && m.at != null) flyTo(m.at % N, (m.at / N) | 0); });

export { side, tip, sideW, renderRes, renderAdv };
