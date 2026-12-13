// Phone as a wireless mic for one billing screen. The phone's browser turns speech into text
// (needs the https link); typing — including the phone keyboard's own mic button — works on any link.
const $ = (s) => document.querySelector(s);
const key = new URLSearchParams(location.search).get('k') || '';
const el = { rest: $('#rest'), link: $('#link'), mic: $('#mic'), micLabel: $('#mic-label'), live: $('#live'), form: $('#say-form'),
  say: $('#say'), note: $('#note'), reply: $('#reply'), choices: $('#choices'), items: $('#items'), count: $('#count'),
  total: $('#total'), actions: $('#actions') };
const inr = (n, d = 0) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: 2 })}`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
let busy = false, listening = false, recog = null;

async function call(path, body) {
  // (ngrok-skip-browser-warning: keeps ngrok's free-plan notice page out of these background requests)
  const headers = { 'ngrok-skip-browser-warning': '1' };
  const res = await fetch(path, body ? { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ k: key, ...body }) } : { headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || 'Not connected'); e.status = res.status; throw e; }
  return data;
}
function online(ok, text) { el.link.className = `ph-link ${ok ? 'on' : 'off'}`; el.link.title = text; if (!ok) el.rest.textContent = text; }

function render(st) {
  const { items = [], totals = {}, pending, bill } = st;
  el.items.innerHTML = items.length ? items.map((i) => `<li><span class="q">${i.qty}×</span><span class="n">${esc(i.name)}${i.parcelQty ? ' <em>parcel</em>' : ''}</span><span class="a">${inr(i.amount)}</span></li>`).join('')
    : '<li class="empty">No items yet</li>';
  const n = items.reduce((a, i) => a + i.qty, 0);
  el.count.textContent = `${n} item${n === 1 ? '' : 's'}`;
  el.total.textContent = inr(bill ? bill.totals.grandTotal : totals.grandTotal, bill ? 2 : 0);
  el.choices.hidden = !pending;
  if (pending) {
    const opts = pending.choices?.length ? [...pending.choices, 'Cancel'] : ['Yes', 'No'];
    el.choices.innerHTML = opts.map((c) => `<button type="button" class="choice${c === 'Cancel' ? ' cancel' : ''}">${esc(c)}</button>`).join('');
  }
  const btn = (a, label, cls = 'btn-outline') => `<button type="button" class="btn ${cls}" data-a="${a}">${label}</button>`;
  el.actions.innerHTML = !bill ? (items.length ? btn('undo', 'Undo') + btn('bill', 'Bill', 'btn-primary') : '')
    : bill.payment ? `<p class="ph-paid">Bill ${bill.billNo} · paid by ${bill.payment === 'upi' ? 'UPI' : 'cash'}</p>${btn('new', 'Next order', 'btn-primary')}`
    : `<p class="ph-paid">Bill ${bill.billNo} ready</p>${btn('upi', 'Paid · UPI')}${btn('cash', 'Paid · Cash')}${btn('new', 'Next order', 'btn-primary')}`;
}
function show(r) { el.reply.textContent = r.reply || ''; if (r.state) render(r.state); }

async function send(text) {
  text = text.trim();
  if (!text || busy) return;
  busy = true; paint();
  el.live.textContent = `“${text}”`;
  try { show(await call('/api/phone/say', { text })); el.say.value = ''; }
  catch (e) { el.reply.textContent = e.message; }
  finally { busy = false; paint(); }
}
el.form.onsubmit = (e) => { e.preventDefault(); send(el.say.value); };
el.choices.onclick = (e) => { const b = e.target.closest('button'); if (b) send(b.textContent); };
el.actions.onclick = async (e) => {
  const b = e.target.closest('[data-a]'); if (!b || busy) return;
  try { show(await call('/api/phone/action', { action: b.dataset.a })); } catch (err) { el.reply.textContent = err.message; }
};

// Language letters (shared with the billing screen's choice on this phone).
const dots = [...document.querySelectorAll('.lang-dot')];
let lang = localStorage.getItem('voicepos.lang') || 'en-IN';
const markLang = () => dots.forEach((d) => d.setAttribute('aria-checked', String(d.dataset.lang === lang)));
dots.forEach((d) => { d.setAttribute('role', 'radio'); d.onclick = () => { lang = d.dataset.lang; localStorage.setItem('voicepos.lang', lang); markLang(); }; });
markLang();

// Speech: tap to start, it stops by itself after you finish the sentence.
const Recog = window.SpeechRecognition || window.webkitSpeechRecognition;
function paint() {
  el.mic.setAttribute('aria-pressed', String(listening));
  el.mic.classList.toggle('busy', busy);
  el.micLabel.textContent = busy ? 'Working…' : listening ? 'Listening… speak now' : 'Tap and say the order';
}
el.mic.onclick = () => {
  if (busy) return;
  if (!Recog || !window.isSecureContext) {
    el.note.hidden = false;
    el.note.textContent = window.isSecureContext ? 'This browser has no speech input. Use the keyboard’s mic button in the box below.'
      : 'The phone mic needs the https link. Tap the box below and use your keyboard’s mic button instead.';
    el.say.focus();
    return;
  }
  if (listening) { recog?.stop(); return; }
  recog = new Recog();
  recog.lang = lang; recog.interimResults = true; recog.continuous = false;
  let final = '';
  recog.onresult = (ev) => {
    let interim = '';
    for (const r of ev.results) (r.isFinal ? (final = r[0].transcript) : (interim += r[0].transcript));
    el.live.textContent = final || interim;
  };
  recog.onerror = (ev) => { if (ev.error === 'not-allowed') { el.note.hidden = false; el.note.textContent = 'Allow microphone access for this page, then tap the mic again.'; } };
  recog.onend = () => { listening = false; paint(); if (final) send(final); };
  listening = true; paint();
  navigator.vibrate?.(30);
  recog.start();
};

// Keep in step with the billing screen (the cashier may also tap there).
async function refresh(hello = false) {
  try {
    const r = await call(`/api/phone/state?k=${encodeURIComponent(key)}${hello ? '&hello=1' : ''}`);
    el.rest.textContent = `Connected · ${r.restaurant}`; online(true, 'Connected to the billing screen');
    if (!busy) render(r.state);
  } catch (e) { online(false, e.status === 410 ? 'Link expired — scan the QR code again' : 'Not connected — check Wi-Fi / internet'); }
}
refresh(true);
setInterval(() => { if (!document.hidden) refresh(); }, 2500);
