// Customer-facing counter screen: which tokens are being prepared and which are ready.
// Announces "Token 12 is ready" out loud once sound is turned on (browsers need one tap first).
import { $, api, setupTheme, poll, chime } from './common.js';

setupTheme($('#theme-toggle'), $('#theme-label'));
let readyBefore = null;
let fresh = new Set();
let sound = false;

$('#sound').onclick = () => {
  sound = !sound;
  $('#sound').setAttribute('aria-pressed', String(sound));
  $('#sound-label').textContent = sound ? 'Announcements on' : 'Tap to turn on announcements';
  if (sound) { chime(); speechSynthesis.speak(new SpeechSynthesisUtterance('Announcements are on')); }
};

function announce(nums) {
  if (!sound || !nums.length) return;
  chime();
  const u = new SpeechSynthesisUtterance(nums.length === 1 ? `Token ${nums[0]} is ready` : `Tokens ${nums.join(', ')} are ready`);
  u.lang = 'en-IN'; u.rate = 0.95;
  setTimeout(() => speechSynthesis.speak(u), 700);
}

async function load() {
  const r = await api('/api/tokens');
  $('#rest').textContent = r.restaurant;
  const prep = r.tokens.filter((t) => t.kitchen === 'preparing').sort((a, b) => a.token - b.token);
  const ready = r.tokens.filter((t) => t.kitchen === 'ready').sort((a, b) => a.readyAt.localeCompare(b.readyAt));
  const nowReady = new Set(ready.map((t) => t.token));
  if (readyBefore) {
    const newly = ready.map((t) => t.token).filter((n) => !readyBefore.has(n));
    newly.forEach((n) => fresh.add(n));
    announce(newly);
    setTimeout(() => { newly.forEach((n) => fresh.delete(n)); }, 4000);
  }
  readyBefore = nowReady;
  $('#prep').innerHTML = prep.map((t) => `<span class="num">${t.token}</span>`).join('') || '<p class="board-hint">—</p>';
  $('#ready').innerHTML = ready.map((t) => `<span class="num${fresh.has(t.token) ? ' fresh' : ''}">${t.token}</span>`).join('') || '<p class="board-hint">—</p>';
}

poll(load, 2000);
