// Small helpers shared by the kitchen, counter display, sales summary and token pages.
export const $ = (s, root = document) => root.querySelector(s);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const inr = (n, digits = 0) => '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: 2 });
export const time = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
export const minutesSince = (iso) => Math.max(0, Math.floor((Date.now() - new Date(iso)) / 60000));

export async function api(path, body) {
  const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || 'Request failed');
  return j;
}

// Light / dark toggle, same setting as the billing page.
export function setupTheme(button, label) {
  const apply = (t) => {
    document.documentElement.dataset.theme = t;
    localStorage.setItem('voicepos.theme', t);
    if (label) label.textContent = t === 'dark' ? 'Light' : 'Dark';
  };
  apply(localStorage.getItem('voicepos.theme') || 'light');
  if (button) button.onclick = () => apply(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
}

// Run fn now and every `ms`, without piling up requests if the network is slow.
export function poll(fn, ms) {
  let stopped = false;
  const tick = async () => {
    try { await fn(); } catch { /* try again next tick */ }
    if (!stopped) setTimeout(tick, ms);
  };
  tick();
  return () => { stopped = true; };
}

// A short two-tone chime (for new kitchen tokens). Browsers allow sound only after a tap.
let audio;
export function chime() {
  try {
    audio = audio || new AudioContext();
    if (audio.state === 'suspended') audio.resume();
    [880, 1320].forEach((f, i) => {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.18;
      o.frequency.value = f; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.4);
    });
  } catch { /* no sound available */ }
}
