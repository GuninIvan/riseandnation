// Стратег Гейм · telegram.js — Телеграм: подключение WebApp, отклик, кнопка «Продолжить».
import './save.js'; // порядок запуска: сначала выполняется предыдущий файл цепочки
import { readSave } from './save.js';
import { netTgReady } from './net.js';
import { viewOffset } from './main.js';

// ======================= ТЕЛЕГРАМ =======================
let TG = null;
(function initTelegram() {
  const inTg = /tgWebApp/.test(location.hash + location.search) || window.TelegramWebviewProxy;
  if (!inTg) return; const sc = document.createElement('script'); sc.src = 'https://telegram.org/js/telegram-web-app.js';
  sc.onload = () => { TG = window.Telegram && window.Telegram.WebApp; if (!TG) return; try { TG.ready(); TG.expand(); if (TG.disableVerticalSwipes) TG.disableVerticalSwipes(); TG.setHeaderColor && TG.setHeaderColor('#141a17'); TG.setBackgroundColor && TG.setBackgroundColor('#1b2220');
      const ins = () => { const a = TG.contentSafeAreaInset || {}, b = TG.safeAreaInset || {}; document.documentElement.style.setProperty('--tg-top', ((a.top || 0) + (b.top || 0)) + 'px'); document.documentElement.style.setProperty('--tg-bot', ((a.bottom || 0) + (b.bottom || 0)) + 'px'); viewOffset(); };
      ins(); TG.onEvent && TG.onEvent('contentSafeAreaChanged', ins); TG.onEvent && TG.onEvent('safeAreaChanged', ins); netTgReady(); checkContinue(); } catch (e) {} };
  document.head.appendChild(sc); })();
function haptic() { try { TG && TG.HapticFeedback && TG.HapticFeedback.impactOccurred('light'); } catch (e) {} }
async function checkContinue() { const z = await readSave(); const btn = document.getElementById('continueBtn'); if (btn) btn.style.display = z ? '' : 'none'; }

export { TG, haptic, checkContinue };
