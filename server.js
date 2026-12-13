// New Bill server — zero dependencies. Run: node server.js  (PORT env optional, default 4310)
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join, extname, dirname, normalize as normPath } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID, randomBytes } from 'node:crypto';
import { buildIndex, parse } from './src/parser.js';
import { MenuStore } from './src/menuStore.js';
import { BillStore, today } from './src/billing.js';
import { daySummary, billDays, compareWithDayBefore } from './src/summary.js';
import { networkInterfaces } from 'node:os';
import { OrderSession } from './src/session.js';
import { llmConfig, understand } from './src/llm.js';
import { voiceMenuEdit } from './src/menuVoice.js';

const ROOT = dirname(fileURLToPath(import.meta.url));
try { process.loadEnvFile(join(ROOT, '.env')); } catch { /* no .env: runs without an LLM */ }
const llm = llmConfig();
const ask = (text, ctx, m, idx) => understand(text, ctx, { menu: m, index: idx, config: llm, log: console.log });
const PUBLIC = join(ROOT, 'public');
const PORT = Number(process.env.PORT || 4310);

// Dish photos (resized in the browser to a small JPEG) live in data/images/<dish id>.jpg and are served at /img/.
const IMAGES = process.env.IMAGES_DIR || join(ROOT, 'data/images');
const imageFile = (id) => join(IMAGES, `${String(id).replace(/[^a-z0-9_-]/gi, '')}.jpg`);
const menus = new MenuStore(process.env.MENU_FILE || join(ROOT, 'data/menu.json'), join(ROOT, 'data/menu.sample.json'));
const { menu, index } = menus; // shared, updated in place when the owner edits the menu
const store = new BillStore(process.env.ORDERS_FILE || join(ROOT, 'data/orders.json')); // ORDERS_FILE: tests use a temp file
const sessions = new Map();
let lastMenuUndo = null; // menu before the last voice change
menus.onChange(() => { for (const s of sessions.values()) s.syncMenu(); });

// "Try it" on the menu page: what would New Bill understand from this sentence with the edited item?
async function tryPhrase(draft, text) {
  const { menu: m, item } = menus.withItem(draft);
  const idx = buildIndex(m);
  text = String(text || '').slice(0, 300);
  const p = (await ask(text, {}, m, idx)) || parse(text, idx);
  const found = p.ops.filter((o) => o.target).map((o) => {
    const t = o.target;
    if (t.type === 'last') return null;
    const names = t.type === 'item' ? [idx.items.get(t.id).name] : t.options.map((id) => idx.items.get(id).name);
    return { qty: o.qty ?? null, heard: o.heard, names, ask: t.type === 'group' || o.score < 0.85,
      isThis: t.type === 'item' ? t.id === item.id : t.options.includes(item.id) };
  });
  return { found: found.filter(Boolean), unknowns: p.unknowns };
}

function session(id) {
  if (!id || !sessions.has(id)) {
    id = randomUUID();
    sessions.set(id, new OrderSession({ menu, index, store }));
  }
  return { id, s: sessions.get(id) };
}

// Address phones on the same Wi-Fi can open (for the token QR code). PUBLIC_URL wins, e.g. in Docker.
function lanAddress() {
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) return a.address;
  }
  return null;
}

// ── Phone as mic ─────────────────────────────────────────────────────────────────────────────
// The billing screen shows a QR code; the cashier scans it and the phone becomes a wireless mic for
// that billing screen. Each pairing has its own secret key. Results are pushed to the billing screen
// over Server-Sent Events so it updates (and speaks the reply) the moment the phone is used.
const phones = new Map();   // key → sessionId
const watchers = new Map(); // sessionId → Set of SSE responses
function push(sessionId, event) {
  for (const res of watchers.get(sessionId) || []) res.write(`data: ${JSON.stringify(event)}\n\n`);
}
function phoneSession(k) {
  const id = phones.get(String(k || ''));
  if (!id || !sessions.has(id)) { const e = new Error('This phone link has expired. Scan the QR code on the billing screen again.'); e.status = 410; throw e; }
  return { id, s: sessions.get(id) };
}
// HTTPS address for phones: PUBLIC_URL, a running Cloudflare tunnel (scripts/phone-tunnel.sh writes it
// here), or a running ngrok (`ngrok http 4310`), found through ngrok's local status page.
const TUNNEL_FILE = join(ROOT, 'data/.tunnel-url');
let ngrokCache = { at: 0, url: null };
async function ngrokUrl() {
  if (Date.now() - ngrokCache.at < 5000) return ngrokCache.url;
  let url = null;
  try {
    const r = await fetch('http://127.0.0.1:4040/api/tunnels', { signal: AbortSignal.timeout(400) });
    const t = (await r.json()).tunnels || [];
    url = t.find((x) => x.public_url?.startsWith('https://') && String(x.config?.addr || '').endsWith(`:${PORT}`))?.public_url
      || t.find((x) => x.public_url?.startsWith('https://'))?.public_url || null;
  } catch { /* ngrok not running */ }
  ngrokCache = { at: Date.now(), url };
  return url;
}
async function publicUrl() {
  const env = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');
  if (env) return env;
  try { const u = readFileSync(TUNNEL_FILE, 'utf8').trim(); if (/^https:\/\/[\w.-]+$/.test(u)) return u; } catch { /* no tunnel */ }
  return ngrokUrl();
}
// Requests from the internet (a tunnel such as ngrok or Cloudflare) may only reach the phone mic and the
// customer token page; billing, menu, settings and sales stay on this computer and the local network.
const TUNNEL_PAGES = new Set(['/phone', '/t']);
const TUNNEL_API = new Set(['GET /api/phone/state', 'POST /api/phone/say', 'POST /api/phone/action', 'GET /api/token']);
function fromLocalNetwork(req) {
  if (req.headers['cf-ray'] || req.headers['x-forwarded-for']) return false; // came through a tunnel
  const host = String(req.headers.host || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '').toLowerCase();
  return host === 'localhost' || host === '::1' || host.endsWith('.local') || host.endsWith('.localhost')
    || /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
}
function tunnelAllowed(req, path) {
  if (fromLocalNetwork(req)) return true;
  if (path.startsWith('/api/')) return TUNNEL_API.has(`${req.method} ${path}`);
  return TUNNEL_PAGES.has(path) || /\.(js|css|png|svg)$/.test(path);
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png' };

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  let data = '';
  for await (const chunk of req) {
    data += chunk;
    if (data.length > 700_000) throw new Error('Body too large'); // room for one dish photo
  }
  return data ? JSON.parse(data) : {};
}

const routes = {
  'GET /api/menu': () => ({
    restaurant: menu.restaurant,
    items: menu.items.map(({ id, name, category, price, veg, image }) => ({ id, name, category, price, veg, ...(image ? { image } : {}) })),
  }),
  'GET /api/menu/full': () => menus.full(),
  'POST /api/menu/item': (b) => ({ item: menus.saveItem(b.item || {}), menu: menus.full() }),
  'POST /api/menu/item/delete': (b) => {
    menus.deleteItem(String(b.id));
    rmSync(imageFile(b.id), { force: true });
    return { menu: menus.full() };
  },
  'POST /api/menu/image': (b) => {
    const item = menus.full().items.find((i) => i.id === String(b.id));
    if (!item) throw new Error('That item is no longer on the menu.');
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(b.data || ''));
    const buf = m && Buffer.from(m[1], 'base64');
    if (!buf || buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error('Please choose a photo (JPEG, PNG or similar).');
    if (buf.length > 450_000) throw new Error('That photo is too large.');
    mkdirSync(IMAGES, { recursive: true });
    writeFileSync(imageFile(item.id), buf);
    return { item: menus.saveItem({ ...item, image: `/img/${item.id}.jpg?v=${Date.now()}` }), menu: menus.full() };
  },
  'POST /api/menu/image/delete': (b) => {
    const item = menus.full().items.find((i) => i.id === String(b.id));
    if (!item) throw new Error('That item is no longer on the menu.');
    rmSync(imageFile(item.id), { force: true });
    return { item: menus.saveItem({ ...item, image: '' }), menu: menus.full() };
  },
  'POST /api/menu/restaurant': (b) => ({ restaurant: menus.saveRestaurant(b.restaurant || {}), menu: menus.full() }),
  'POST /api/menu/reset': () => { menus.reset(); return { menu: menus.full() }; },
  // Menu changes by voice; one step of undo.
  'POST /api/menu/voice': async (b) => {
    const text = String(b.text || '').slice(0, 300);
    const before = menus.snapshot();
    const r = await voiceMenuEdit(text, { menus, index, defaultCategory: String(b.category || ''), config: llm, log: console.log });
    if (r.done.length) lastMenuUndo = before;
    console.log(`[menu] (${r.engine}) ${JSON.stringify(text)} -> ${[...r.done, ...r.problems].join(' | ')}`);
    return { ...r, canUndo: !!r.done.length, menu: menus.full() };
  },
  'POST /api/menu/undo': () => {
    if (!lastMenuUndo) throw new Error('Nothing to undo.');
    menus.restore(lastMenuUndo); lastMenuUndo = null;
    return { menu: menus.full() };
  },
  'POST /api/menu/try': (b) => tryPhrase(b.item || {}, b.text),
  'GET /api/bills': () => ({ bills: store.recent() }),
  'GET /api/info': async () => ({ publicUrl: await publicUrl(), lanIp: lanAddress() }),
  // Phone mic: pair (billing screen), then state / say / action (phone).
  'POST /api/phone/pair': async (b) => {
    const { id } = session(b.sessionId);
    let key = [...phones].find(([, sid]) => sid === id)?.[0];
    if (!key) { key = randomBytes(9).toString('base64url'); phones.set(key, id); }
    const pub = await publicUrl(), lan = lanAddress();
    const base = pub || (lan ? `http://${lan}:${PORT}` : `http://localhost:${PORT}`);
    return { sessionId: id, key, url: `${base}/phone?k=${key}`, https: base.startsWith('https://') };
  },
  'GET /api/phone/state': (b, url) => {
    const { id, s } = phoneSession(url.searchParams.get('k'));
    if (url.searchParams.get('hello')) push(id, { type: 'phone-connected' });
    return { restaurant: menu.restaurant.name, state: s.state() };
  },
  'POST /api/phone/say': async (b) => {
    const { id, s } = phoneSession(b.k);
    const text = String(b.text || '').slice(0, 500);
    if (!text.trim()) throw new Error('Nothing heard.');
    const understood = await ask(text, s.context(), menu, index);
    const out = s.handle(text, understood);
    const engine = understood ? 'llm' : 'built-in';
    console.log(`[phone] (${engine}) ${JSON.stringify(text)} -> ${out.reply}`);
    push(id, { type: 'phone', heard: text, engine, ...out });
    return { heard: text, engine, ...out };
  },
  'POST /api/phone/action': (b) => {
    const { id, s } = phoneSession(b.k);
    const actions = {
      bill: () => s.generateBill().text,
      undo: () => s.undo(),
      new: () => { s.reset(); return 'New order started.'; },
      upi: () => s.pay('upi').text,
      cash: () => s.pay('cash').text,
    };
    const run = actions[b.action];
    if (!run) throw new Error('Unknown action.');
    const reply = run();
    push(id, { type: 'phone', reply, state: s.state() });
    return { reply, state: s.state() };
  },
  'GET /api/tokens': () => ({ day: today(), restaurant: menu.restaurant.name, enabled: !!menu.restaurant.tokens, tokens: store.tokens() }),
  'POST /api/tokens/status': (b) => ({ token: store.setKitchen(b.billNo, String(b.status)), tokens: store.tokens() }),
  'GET /api/token': (b, url) => {
    const t = store.byKey(url.searchParams.get('k'));
    if (!t) throw new Error('Token not found');
    return t;
  },
  'GET /api/summary': (b, url) => {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('date') || '') ? url.searchParams.get('date') : today();
    const days = billDays(store.bills);
    return { ...daySummary(store.bills, day), compare: compareWithDayBefore(store.bills, day, { today: today() }), restaurant: menu.restaurant.name, tokens: !!menu.restaurant.tokens, today: today(), days };
  },
  'POST /api/session': (b) => { const { id, s } = session(b.sessionId); return { sessionId: id, state: s.state() }; },
  'POST /api/utterance': async (b) => {
    const { id, s } = session(b.sessionId);
    const text = String(b.text || '').slice(0, 500);
    const understood = await ask(text, s.context(), menu, index);
    const out = s.handle(text, understood);
    const engine = understood ? 'llm' : 'built-in';
    console.log(`[text] (${engine}) ${JSON.stringify(text)} -> ${out.reply}`);
    return { sessionId: id, heard: text, engine, ...out };
  },
  'POST /api/cart': (b) => {
    const { id, s } = session(b.sessionId);
    return { sessionId: id, ...s.manual(String(b.itemId), { delta: Number(b.delta) || 0, qty: b.qty === undefined ? undefined : Number(b.qty) }) };
  },
  'POST /api/parcel': (b) => {
    const { id, s } = session(b.sessionId);
    return { sessionId: id, ...s.setParcel(String(b.itemId), !!b.parcel) };
  },
  'POST /api/bill': (b) => {
    const { id, s } = session(b.sessionId);
    const { text } = s.generateBill();
    return { sessionId: id, reply: text, state: s.state() };
  },
  'POST /api/pay': (b) => {
    const { id, s } = session(b.sessionId);
    const mode = b.mode === 'upi' || b.mode === 'cash' ? b.mode : null;
    return { sessionId: id, reply: s.pay(mode).text, state: s.state() };
  },
  'POST /api/bill/cancel': (b) => { const { id, s } = session(b.sessionId); return { sessionId: id, reply: s.cancelBill(), state: s.state() }; },
  'POST /api/order/cancel': (b) => { const { id, s } = session(b.sessionId); return { sessionId: id, reply: s.cancelOrder(), state: s.state() }; },
  'POST /api/undo': (b) => { const { id, s } = session(b.sessionId); return { sessionId: id, reply: s.undo(), state: s.state() }; },
  'POST /api/new': (b) => {
    const { id, s } = session(b.sessionId);
    s.reset();
    return { sessionId: id, reply: "New order started. I'm listening.", state: s.state() };
  },
};

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (!tunnelAllowed(req, url.pathname)) return send(res, 403, { error: 'Not available over the internet link.' });
  // Live updates for a billing screen (phone mic results).
  if (req.method === 'GET' && url.pathname === '/api/events') {
    const id = url.searchParams.get('sessionId');
    if (!id || !sessions.has(id)) return send(res, 404, { error: 'Unknown session' });
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    res.write(': connected\n\n');
    if (!watchers.has(id)) watchers.set(id, new Set());
    watchers.get(id).add(res);
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    req.on('close', () => { clearInterval(ping); watchers.get(id)?.delete(res); });
    return;
  }
  const route = routes[`${req.method} ${url.pathname}`];
  if (route) {
    try {
      const body = req.method === 'POST' ? await readBody(req) : {};
      return send(res, 200, await route(body, url));
    } catch (err) {
      return send(res, err.status || 400, { error: err.message });
    }
  }
  if (req.method !== 'GET') return send(res, 404, { error: 'Not found' });
  if (url.pathname.startsWith('/img/')) { // dish photos
    const name = url.pathname.slice(5);
    const file = join(IMAGES, name);
    if (!/^[a-z0-9_-]+\.jpg$/i.test(name) || !existsSync(file)) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable' });
    return res.end(readFileSync(file));
  }
  const pages = { '/': 'index.html', '/menu': 'menu.html', '/kitchen': 'kitchen.html', '/display': 'display.html',
    '/summary': 'summary.html', '/t': 'token.html', '/settings': 'settings.html', '/phone': 'phone.html' };
  const rel = pages[url.pathname] || decodeURIComponent(url.pathname).replace(/^\/+/, '');
  const file = normPath(join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404); return res.end('Not found');
  }
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
}).listen(PORT, () => {
  console.log(`New Bill running → http://localhost:${PORT}`);
  console.log(llm ? `Order understanding: ${llm.model} via OpenRouter (built-in matcher as backup)`
    : 'Order understanding: built-in matcher (add OPENROUTER_API_KEY to .env to use an LLM)');
});
