// Kitchen display: tokens from billing appear here; the cook taps Ready, then Collected.
import { $, esc, api, setupTheme, poll, chime, minutesSince } from './common.js';

setupTheme($('#theme-toggle'), $('#theme-label'));
let tokens = [];
let seen = null; // bill numbers already shown, so new ones can chime
let sound = false;

$('#sound').onclick = () => {
  sound = !sound;
  $('#sound').setAttribute('aria-pressed', String(sound));
  $('#sound-label').textContent = sound ? 'Sound on' : 'Sound off';
  if (sound) chime();
};

const items = (t) => `<ul class="t-items">${t.items.map((l) => `<li><b>${l.qty}×</b><span>${esc(l.name)}</span>${
  l.parcelQty ? ` <span class="tag">parcel${l.parcelQty < l.qty ? ` ${l.parcelQty}` : ''}</span>` : ''}</li>`).join('')}</ul>`;

function ticket(t) {
  const age = minutesSince(t.createdAt);
  const cls = t.kitchen === 'ready' ? 'ready' : age >= 15 ? 'very-late' : age >= 10 ? 'late' : '';
  const actions = t.kitchen === 'preparing'
    ? `<button class="btn btn-ok" data-act="ready" data-bill="${t.billNo}">Ready ✓</button>`
    : `<button class="btn btn-outline" data-act="preparing" data-bill="${t.billNo}">Back</button>
       <button class="btn btn-ok" data-act="collected" data-bill="${t.billNo}">Collected</button>`;
  const when = t.kitchen === 'ready' ? `ready ${minutesSince(t.readyAt)} min` : age ? `${age} min` : 'new';
  return `<article class="ticket ${cls}">
    <div class="t-top"><span class="t-no"><small>Token</small>${t.token}</span><span class="t-age">${when}</span></div>
    ${items(t)}
    <div class="t-actions">${actions}</div></article>`;
}

function render() {
  const prep = tokens.filter((t) => t.kitchen === 'preparing').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const ready = tokens.filter((t) => t.kitchen === 'ready').sort((a, b) => a.readyAt.localeCompare(b.readyAt));
  const done = tokens.filter((t) => t.kitchen === 'collected').sort((a, b) => b.collectedAt.localeCompare(a.collectedAt)).slice(0, 12);
  $('#prep-count').textContent = prep.length;
  $('#ready-count').textContent = ready.length;
  $('#prep').innerHTML = prep.map(ticket).join('') || '<p class="empty">No orders waiting. New bills appear here.</p>';
  $('#ready').innerHTML = ready.map(ticket).join('') || '<p class="empty">Nothing waiting for pickup.</p>';
  $('#done').innerHTML = done.map((t) => `<span class="done-chip">#${t.token}<button data-act="ready" data-bill="${t.billNo}" title="Not collected yet">undo</button></span>`).join('')
    || '<span class="empty" style="padding:0">None yet.</span>';
}

async function load() {
  const r = await api('/api/tokens');
  $('#sub').textContent = `${r.restaurant} · ${new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}`;
  $('#off').hidden = r.enabled;
  const ids = new Set(r.tokens.map((t) => t.billNo));
  if (seen && sound && r.tokens.some((t) => !seen.has(t.billNo) && t.kitchen === 'preparing')) chime();
  seen = ids;
  tokens = r.tokens;
  render();
}

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  b.disabled = true;
  try { tokens = (await api('/api/tokens/status', { billNo: Number(b.dataset.bill), status: b.dataset.act })).tokens; render(); }
  catch { b.disabled = false; }
});

poll(load, 2000);
setInterval(render, 30000); // keep the "x min" ages fresh
