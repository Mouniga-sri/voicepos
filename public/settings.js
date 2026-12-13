// Settings: restaurant name, address, GSTIN, GST rate, parcel charge, UPI ID, tokens on/off, voice reply (this computer), reset menu.
import { $, setupTheme } from './common.js';

setupTheme($('#theme-toggle'), $('#theme-label'));
const form = $('#rest-form'), msg = $('#rest-msg'), toastEl = $('#toast');
const FIELDS = ['name', 'address', 'gstin', 'gstRatePercent', 'parcelChargePerItem', 'upiId'];
let menu = null;

async function api(path, body) {
  const res = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}
function toast(text) { toastEl.textContent = text; toastEl.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { toastEl.hidden = true; }, 2200); }

function fill() {
  const f = form.elements, r = menu.restaurant;
  for (const k of FIELDS) f[k].value = r[k] ?? '';
  f.tokens.checked = !!r.tokens;
  $('#restaurant-name').textContent = r.name || '';
}

form.onsubmit = async (e) => {
  e.preventDefault();
  const f = form.elements;
  const body = Object.fromEntries(FIELDS.map((k) => [k, f[k].value]));
  body.tokens = f.tokens.checked;
  msg.className = 'msg';
  try {
    menu = (await api('/api/menu/restaurant', { restaurant: body })).menu;
    fill();
    msg.textContent = 'Saved. New bills use these details.';
  } catch (err) { msg.className = 'msg err'; msg.textContent = err.message; }
};

$('#reset').onclick = () => { $('#reset').hidden = true; $('#reset-confirm').hidden = false; };
$('#reset-no').onclick = () => { $('#reset').hidden = false; $('#reset-confirm').hidden = true; };
$('#reset-yes').onclick = async () => {
  try { menu = (await api('/api/menu/reset', {})).menu; fill(); toast('Sample menu restored'); } catch (err) { toast(err.message); }
  $('#reset-no').onclick();
};

(async () => { menu = await api('/api/menu/full'); fill(); })();

// Voice reply is a per-computer choice (same key the billing screen reads); saves the moment it changes.
const speak = document.getElementById('speak-toggle');
speak.checked = (localStorage.getItem('voicepos.speak') ?? '1') === '1';
speak.onchange = () => {
  localStorage.setItem('voicepos.speak', speak.checked ? '1' : '0');
  if (!speak.checked) window.speechSynthesis?.cancel();
};
