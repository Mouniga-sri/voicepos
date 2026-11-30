// VoicePOS front end. Speech-to-text comes from Wispr Flow (it types into the focused
// "You said" box) or, as a backup, the browser's SpeechRecognition API.
// All order understanding and billing happen on the server.

const $ = (s) => document.querySelector(s);
const el = {
  mic: $('#mic'), micLabel: $('#mic-label'),
  form: $('#heard-form'), input: $('#heard-input'),
  reply: $('#reply'), replyText: $('#reply-text'), choices: $('#choices'),
  search: $('#menu-search'), tabs: $('#categories'), grid: $('#menu-grid'),
  orderCard: $('.order'), orderView: $('#order-view'), billView: $('#bill-view'), receipt: $('#receipt'),
  count: $('#order-count'), empty: $('#empty'), lines: $('#lines'), summary: $('#summary'),
  sub: $('#s-sub'), itemsTotal: $('#s-items'), parcelRow: $('#s-parcel-row'), parcel: $('#s-parcel'), rate: $('#s-rate'), gst: $('#s-gst'), total: $('#s-total'),
  bill: $('#bill'), undo: $('#undo'), cancelOrder: $('#cancel-order'),
  print: $('#print'), cancelBill: $('#cancel-bill'), next: $('#next-order'),
  mode: $('#stt-mode'), lang: $('#stt-lang'), langSetting: $('#lang-setting'),
  speak: $('#speak-toggle'), clear: $('#heard-clear'), theme: $('#theme-toggle'), themeLabel: $('#theme-label'),
};

const pref = {
  get: (k, d) => localStorage.getItem(`voicepos.${k}`) ?? d,
  set: (k, v) => localStorage.setItem(`voicepos.${k}`, v),
};

let sessionId = sessionStorage.getItem('voicepos.session');
let menu = { items: [], restaurant: {} };
let state = { items: [], totals: {}, pending: null, bill: null };
let listening = false, busy = false, speaking = false;
let category = 'All';

const inr = (n, d = 0) => `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: 2 })}`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ───────────────────────────── api

async function api(path, body) {
  const res = await fetch(path, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId, ...body }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || res.statusText);
  if (data.sessionId) { sessionId = data.sessionId; sessionStorage.setItem('voicepos.session', sessionId); }
  return data;
}

// ───────────────────────────── voice reply (text-to-speech)

function pickVoice() {
  const v = speechSynthesis.getVoices();
  return v.find((x) => x.lang === 'en-IN') || v.find((x) => x.lang.startsWith('en')) || null;
}

function say(text) {
  return new Promise((resolve) => {
    if (!el.speak.checked || !('speechSynthesis' in window) || !text) return resolve();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text
      .replace(/₹\s?([\d,.]+)/g, (_, n) => `${n.replace(/,/g, '').replace(/\.00$/, '')} rupees`)
      .replace(/\bGST\b/g, 'G S T'));
    const v = pickVoice();
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-IN';
    u.rate = 1.05;
    speaking = true; pauseMic();
    const done = () => { speaking = false; resumeMic(); resolve(); };
    u.onend = done; u.onerror = done;
    speechSynthesis.speak(u);
  });
}
if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = pickVoice;

// ───────────────────────────── speech input

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recog = null;
const mode = () => el.mode.value;

function startMic() {
  if (!Recognition) { showReply('This browser has no speech recognition. Use Wispr Flow.', 'err'); return; }
  recog = new Recognition();
  recog.lang = el.lang.value;
  recog.continuous = true;
  recog.interimResults = true;
  recog.maxAlternatives = 3;
  recog.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (!r.isFinal) { interim += r[0].transcript; continue; }
      const t = r[0].transcript.trim();
      if (t.length < 2) continue; // ignore noise
      el.input.value = t; syncClear();
      if (r[0].confidence > 0 && r[0].confidence < 0.35) {
        showReply(`Not sure I heard that right. Please repeat, or correct the text and press Send.`, 'ask');
        continue;
      }
      submit(t);
    }
    if (interim) { el.input.value = interim; syncClear(); }
  };
  recog.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
      showReply('Microphone permission was denied. Allow it in the browser, or use Wispr Flow.', 'err');
      stopListening();
    }
  };
  recog.onend = () => { if (listening && mode() === 'browser' && !speaking) try { recog.start(); } catch {} };
  try { recog.start(); } catch {}
}
function pauseMic() { if (recog) try { recog.abort(); } catch {} }
function resumeMic() { if (listening && mode() === 'browser' && recog) try { recog.start(); } catch {} }
function stopMic() { if (recog) { recog.onend = null; try { recog.abort(); } catch {} recog = null; } }

async function startListening() {
  listening = true; paintMic();
  focusInput();
  showReply("I'm listening. Please tell me the order.", 'info');
  await say("I'm listening. Please tell me the order.");
  if (mode() === 'browser' && listening) startMic();
  focusInput();
}
function stopListening() { listening = false; stopMic(); paintMic(); showReply('Tap the mic to start.', 'info'); }

// ── Wispr Flow control from the mic button ──
// The Wispr Flow desktop app registers wispr-flow://start-hands-free and wispr-flow://stop-hands-free.
// Opening them from a click starts/stops hands-free dictation; Wispr then pastes the transcript
// into whatever is focused — our "You said" box — and the input handler below sends it.
let wisprOn = false, transcribing = false, transcribeTimer = null, wisprWatch = null;

// A web page can't see whether Wispr Flow is installed. If it never sends text back, offer the
// browser microphone instead (one tap switches and starts listening).
function offerBrowserMic(message) {
  showReply(message, 'ask');
  const use = Object.assign(document.createElement('button'), { type: 'button', className: 'choice', textContent: 'Use browser mic' });
  const keep = Object.assign(document.createElement('button'), { type: 'button', className: 'choice cancel', textContent: 'Keep Wispr Flow' });
  use.onclick = () => {
    if (wisprOn) { openWispr('stop-hands-free'); wisprOn = false; }
    el.choices.hidden = true;
    el.mode.value = 'browser'; pref.set('mode', 'browser');
    transcribing = false; paintMic();
    startListening();
  };
  keep.onclick = () => { el.choices.hidden = true; };
  el.choices.replaceChildren(use, keep);
  el.choices.hidden = false;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function openWispr(command) {
  const a = document.createElement('a');
  a.href = `wispr-flow://${command}`;
  a.click();
}

async function wisprStart() {
  listening = true;
  focusInput();
  if (!state.items.length && !state.bill) {
    // Greet once per order, and finish speaking before Wispr's mic opens so it isn't transcribed.
    showReply("I'm listening. Please tell me the order.", 'info');
    await Promise.race([say("I'm listening. Please tell me the order."), wait(3000)]);
    speechSynthesis.cancel();
  } else {
    speechSynthesis.cancel();
    showReply('Listening… tap the mic again when you finish.', 'info');
  }
  focusInput();
  openWispr('start-hands-free');
  wisprOn = true;
  paintMic();
  clearTimeout(wisprWatch);
  wisprWatch = setTimeout(() => {
    if (wisprOn) offerBrowserMic('Still waiting for Wispr Flow… If it is not installed on this computer, use the browser microphone.');
  }, 15000);
}

function wisprStop() {
  focusInput();
  openWispr('stop-hands-free');
  wisprOn = false;
  transcribing = true;
  paintMic();
  clearTimeout(wisprWatch);
  clearTimeout(transcribeTimer);
  transcribeTimer = setTimeout(() => {
    if (!transcribing) return;
    transcribing = false; paintMic();
    offerBrowserMic("Wispr Flow didn't send any text. If it isn't installed or running on this computer, use the browser microphone.");
  }, 6000);
}

// × button inside "You said": shown only when there is text.
function syncClear() { el.clear.hidden = !el.input.value; }
el.clear.onclick = () => {
  clearTimeout(settle);
  el.input.value = ''; lastLen = 0;
  syncClear();
  el.input.focus();
};

// Keep the last heard text visible but selected, so the next dictation replaces it.
function focusInput() { el.input.focus(); el.input.select(); syncClear(); }

// Wispr Flow inserts the whole transcript at once → auto-send. Typing waits for Enter / Send.
let settle = null, lastLen = 0;
el.input.addEventListener('input', (e) => {
  syncClear();
  const grew = el.input.value.length - lastLen;
  lastLen = el.input.value.length;
  const dictated = e.inputType === 'insertFromPaste' || e.inputType === 'insertReplacementText' ||
    (e.data && e.data.length > 2) || grew > 3;
  clearTimeout(settle);
  // Pasted text = Wispr Flow (fn key or mic button). Auto-send it in either speech mode;
  // the browser mic writes the box from code, which never fires this event.
  if (dictated) {
    if (mode() === 'wispr') { listening = true; wisprOn = false; }
    transcribing = false; clearTimeout(transcribeTimer); clearTimeout(wisprWatch);
    el.choices.hidden = !state.pending;
    paintMic();
    settle = setTimeout(() => submit(el.input.value), 700);
  }
});
el.form.addEventListener('submit', (e) => { e.preventDefault(); clearTimeout(settle); submit(el.input.value); });

// Wispr Flow pastes wherever the keyboard focus is. If that isn't a text box (e.g. after clicking
// a menu item or button), catch the paste and put it into "You said" instead of losing it.
const isTextField = (n) => n && (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA' || n.isContentEditable);
document.addEventListener('paste', (e) => {
  if (isTextField(e.target)) return; // normal paste into "You said" or the menu search box
  const text = (e.clipboardData && e.clipboardData.getData('text/plain') || '').trim();
  if (!text) return;
  e.preventDefault();
  el.input.focus();
  el.input.value = text; lastLen = 0;
  el.input.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste', data: text, bubbles: true }));
});

// After clicking anything that isn't a text field or dropdown, put the cursor back in "You said",
// so the next Wispr Flow dictation lands there.
document.addEventListener('click', (e) => {
  const t = e.target;
  if (isTextField(t) || t.closest('select, label.setting')) return;
  setTimeout(() => {
    if (!isTextField(document.activeElement) && document.activeElement?.tagName !== 'SELECT') el.input.focus({ preventScroll: true });
  }, 0);
});

async function submit(text) {
  text = (text || '').trim();
  if (!text || busy) return;
  busy = true; paintMic();
  try {
    const r = await api('/api/utterance', { text });
    el.input.value = text; lastLen = text.length; syncClear();
    render(r.state);
    showReply(r.reply, kindOf(r));
    busy = false; paintMic();
    await say(r.reply);
  } catch (err) {
    showReply(`Something went wrong: ${err.message}`, 'err');
  } finally {
    busy = false; paintMic();
    if (listening) focusInput();
  }
}

function kindOf(r) {
  if (r.state?.pending) return 'ask';
  const problem = /Sorry|not on the menu|is not in the order|There is no|nothing to|No bill/i.test(r.reply);
  const changed = /\b(Added|Changed|Removed)\b/.test(r.reply);
  if (problem) return changed ? 'ask' : 'err';
  return 'ok';
}

// ───────────────────────────── rendering

function paintMic() {
  const m = mode();
  const active = m === 'wispr' ? wisprOn : listening;
  const waiting = busy || transcribing;
  el.mic.setAttribute('aria-pressed', String(active && !waiting));
  el.mic.setAttribute('aria-label', active ? 'Tap to finish speaking' : 'Tap to speak');
  el.mic.classList.toggle('busy', waiting);
  el.micLabel.textContent = busy ? 'Working…' : transcribing ? 'Transcribing…'
    : active ? (m === 'browser' ? 'Listening' : 'Tap to finish') : 'Tap to speak';
  el.langSetting.hidden = m !== 'browser';
  el.input.placeholder = m === 'wispr' ? 'Tap the mic (or hold fn) and speak — or type the order'
    : 'Speak now, or type the order';
}

function showReply(text, kind = 'ok') {
  el.reply.className = `reply ${kind}`;
  el.replyText.innerHTML = esc(text).replace(/₹[\d,.]+/g, (m) => `<span class="amt">${m}</span>`);
}

function render(next) {
  const before = new Map(state.items.map((i) => [i.id, i.qty]));
  state = next;
  const { items, totals, pending, bill } = state;

  // order list
  el.count.textContent = `${totals.itemCount || 0} item${totals.itemCount === 1 ? '' : 's'}`;
  el.empty.hidden = items.length > 0;
  el.summary.hidden = !items.length;
  el.lines.replaceChildren(...items.map((l) => {
    const li = document.createElement('li');
    li.className = 'line' + (before.get(l.id) !== l.qty ? ' flash' : '');
    li.innerHTML = `
      <div><div class="line-name"></div><div class="line-unit">${inr(l.price)} each</div>
        <button type="button" class="parcel-chip${l.parcelQty ? ' on' : ''}" aria-pressed="${!!l.parcelQty}">
          ${l.parcelQty ? `Parcel${l.parcelQty < l.qty ? ` ×${l.parcelQty}` : ''} · +${inr(l.parcelAmount)}` : '+ Parcel'}
        </button></div>
      <div class="stepper"><button type="button" aria-label="Remove one">−</button><span>${l.qty}</span><button type="button" aria-label="Add one">+</button></div>
      <div class="line-amt">${inr(l.amount)}</div>`;
    li.querySelector('.line-name').textContent = l.name;
    const [minus, plus] = li.querySelectorAll('.stepper button');
    li.querySelector('.parcel-chip').onclick = () => toggleParcel(l.id, !l.parcelQty);
    minus.onclick = () => manual(l.id, -1);
    plus.onclick = () => manual(l.id, 1);
    return li;
  }));
  if (items.length) {
    el.itemsTotal.textContent = inr(totals.itemsTotal ?? totals.subtotal, 2);
    el.parcelRow.hidden = !totals.parcelCharges;
    el.parcel.textContent = inr(totals.parcelCharges || 0, 2);
    el.sub.textContent = inr(totals.subtotal, 2);
    el.rate.textContent = `${totals.gstRatePercent}%`;
    el.gst.textContent = inr(totals.gst, 2);
    el.total.textContent = inr(totals.grandTotal);
  }

  // clarifying question
  el.choices.hidden = !pending;
  if (pending) {
    const opts = pending.choices?.length ? pending.choices : ['Yes', 'No'];
    const buttons = opts.map((c) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'choice'; b.textContent = c;
      b.onclick = () => submit(c);
      return b;
    });
    if (pending.choices?.length) {
      const c = document.createElement('button');
      c.type = 'button'; c.className = 'choice cancel'; c.textContent = 'Cancel';
      c.onclick = () => submit('cancel');
      buttons.push(c);
    }
    el.choices.replaceChildren(...buttons);
  }

  // moving orange outline while the order has items (not on the bill screen)
  el.orderCard.classList.toggle('has-items', items.length > 0 && !bill);

  // bill
  el.orderView.hidden = !!bill;
  el.billView.hidden = !bill;
  if (bill) drawReceipt(bill);

  renderMenu();
}

function drawReceipt(b) {
  const t = b.totals, r = b.restaurant, when = new Date(b.createdAt);
  el.receipt.innerHTML = `
    <div class="r-head"><strong>${esc(r.name)}</strong><span>${esc(r.address)}</span><span>GSTIN ${esc(r.gstin)}</span></div>
    <div class="r-meta"><span>Bill No. <b>${b.billNo}</b></span>
      <span>${when.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}, ${when.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span></div>
    <table><thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
      <tbody>${b.items.map((l) => `<tr><td>${esc(l.name)}${l.parcelQty ? ` <span class="r-parcel">(parcel${l.parcelQty < l.qty ? ` ×${l.parcelQty}` : ''})</span>` : ''}</td><td>${l.qty}</td><td>${l.price.toFixed(2)}</td><td>${l.amount.toFixed(2)}</td></tr>`).join('')}</tbody></table>
    <div class="r-sums">
      ${t.parcelCharges ? `<div><span>Items</span><span>${t.itemsTotal.toFixed(2)}</span></div>
      <div><span>Parcel charges (${t.parcelCount})</span><span>${t.parcelCharges.toFixed(2)}</span></div>` : ''}
      <div><span>Subtotal</span><span>${t.subtotal.toFixed(2)}</span></div>
      <div><span>CGST ${t.gstRatePercent / 2}%</span><span>${t.cgst.toFixed(2)}</span></div>
      <div><span>SGST ${t.gstRatePercent / 2}%</span><span>${t.sgst.toFixed(2)}</span></div>
      <div><span>Round off</span><span>${t.roundOff >= 0 ? '+' : ''}${t.roundOff.toFixed(2)}</span></div>
    </div>
    <div class="r-total"><span>Total</span><span>${inr(t.grandTotal, 2)}</span></div>
    <p class="r-foot">${t.itemCount} items · Thank you, visit again!</p>`;
}

function renderMenu() {
  const cats = ['All', ...new Set(menu.items.map((i) => i.category))];
  el.tabs.replaceChildren(...cats.map((c) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'tab'; b.role = 'tab'; b.textContent = c;
    b.setAttribute('aria-selected', String(c === category));
    b.onclick = () => { category = c; renderMenu(); };
    return b;
  }));
  const q = el.search.value.trim().toLowerCase();
  const inCart = new Map(state.items.map((i) => [i.id, i.qty]));
  el.grid.replaceChildren(...menu.items
    .filter((i) => (category === 'All' || i.category === category) && (!q || i.name.toLowerCase().includes(q)))
    .map((i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'item' + (inCart.has(i.id) ? ' in' : '');
      b.innerHTML = `<span class="item-name"><span class="veg${i.veg ? '' : ' nv'}"></span><span class="n"></span></span>
        <span class="item-price">${inr(i.price)}</span>${inCart.has(i.id) ? `<span class="badge">${inCart.get(i.id)}</span>` : ''}`;
      b.querySelector('.n').textContent = i.name;
      b.setAttribute('aria-label', `Add ${i.name}, ${inr(i.price)}`);
      b.onclick = () => manual(i.id, 1);
      return b;
    }));
}

// ───────────────────────────── actions

async function toggleParcel(itemId, parcel) {
  render((await api('/api/parcel', { itemId, parcel })).state);
}

async function manual(itemId, delta) {
  const r = await api('/api/cart', { itemId, delta });
  render(r.state);
}

async function action(path) {
  const r = await api(path, {});
  render(r.state);
  showReply(r.reply, kindOf(r));
  say(r.reply);
  if (listening) focusInput();
}

function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  pref.set('theme', t);
  el.themeLabel.textContent = t === 'dark' ? 'Light' : 'Dark';
}

el.mic.onclick = () => {
  if (busy) return;
  if (mode() === 'wispr') return wisprOn ? wisprStop() : wisprStart();
  return listening ? stopListening() : startListening();
};
el.bill.onclick = () => action('/api/bill');
el.undo.onclick = () => action('/api/undo');
el.cancelOrder.onclick = () => action('/api/order/cancel');
el.cancelBill.onclick = () => action('/api/bill/cancel');
el.next.onclick = () => action('/api/new');
el.print.onclick = () => window.print();
el.search.oninput = renderMenu;
el.theme.onclick = () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');

el.mode.value = ['wispr', 'browser'].includes(pref.get('mode')) ? pref.get('mode') : 'wispr';
el.lang.value = pref.get('lang', 'en-IN');
el.speak.checked = pref.get('speak', '1') === '1';
el.mode.onchange = () => {
  if (wisprOn) { openWispr('stop-hands-free'); wisprOn = false; }
  pref.set('mode', mode()); stopMic();
  if (listening && mode() === 'browser') startMic();
  paintMic();
};
el.lang.onchange = () => { pref.set('lang', el.lang.value); if (listening && mode() === 'browser') { stopMic(); startMic(); } };
el.speak.onchange = () => { pref.set('speak', el.speak.checked ? '1' : '0'); if (!el.speak.checked) speechSynthesis.cancel(); };

(async function init() {
  applyTheme(pref.get('theme', 'light'));
  menu = await api('/api/menu');
  $('#restaurant-name').textContent = menu.restaurant.name;
  const r = await api('/api/session', {});
  render(r.state);
  showReply('Tap the mic and say the order — for example “two masala dosa and one filter coffee”.', 'info');
  paintMic();
})();
