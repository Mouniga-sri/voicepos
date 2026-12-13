// The page a customer opens by scanning the QR code on their bill: live status of their token.
import { $, esc, inr, api, setupTheme, poll, time } from './common.js';

setupTheme();
const key = new URLSearchParams(location.search).get('k') || '';
const STEPS = [['preparing', 'Preparing'], ['ready', 'Ready'], ['collected', 'Collected']];
const TEXT = {
  preparing: 'Your order is being prepared',
  ready: 'Ready — please collect at the counter',
  collected: 'Collected. Enjoy your meal!',
  cancelled: 'This bill was cancelled. Please ask at the counter.',
};
let last = null;

async function load() {
  let t;
  try { t = await api(`/api/token?k=${encodeURIComponent(key)}`); }
  catch { $('#tk').innerHTML = '<p class="tk-status cancelled">We couldn’t find this order.</p><p class="tk-foot">Please ask at the counter.</p>'; return; }
  const state = t.cancelled ? 'cancelled' : t.kitchen;
  if (last === 'preparing' && state === 'ready' && navigator.vibrate) navigator.vibrate([200, 100, 200]);
  last = state;
  document.title = state === 'ready' ? `Token ${t.token} is ready!` : `Token ${t.token} · ${t.restaurant}`;
  const at = STEPS.findIndex(([s]) => s === state);
  $('#tk').innerHTML = `
    <p class="tk-rest">${esc(t.restaurant)}</p>
    <div><p class="tk-label">Your token</p><p class="tk-no">${t.token}</p></div>
    <p class="tk-status ${state}">${TEXT[state]}</p>
    ${state === 'cancelled' ? '' : `<div class="steps">${STEPS.map(([, label], i) => `<div class="step${i <= at ? ' on' : ''}"><i></i>${label}</div>`).join('')}</div>`}
    <div class="tk-items">
      ${t.items.map((l) => `<div><span>${l.qty} × ${esc(l.name)}${l.parcelQty ? ' (parcel)' : ''}</span></div>`).join('')}
      <div class="tk-total"><span>Total paid</span><span>${inr(t.total, 2)}</span></div>
    </div>
    <p class="tk-foot">Ordered at ${time(t.createdAt)} · this page updates by itself</p>`;
}

poll(load, 4000);
