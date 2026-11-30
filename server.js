// VoicePOS server — zero dependencies. Run: node server.js  (PORT env optional, default 4310)
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, dirname, normalize as normPath } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { buildIndex } from './src/parser.js';
import { BillStore } from './src/billing.js';
import { OrderSession } from './src/session.js';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PUBLIC = join(ROOT, 'public');
const PORT = Number(process.env.PORT || 4310);

const menu = JSON.parse(readFileSync(join(ROOT, 'data/menu.json'), 'utf8'));
const index = buildIndex(menu);
const store = new BillStore(join(ROOT, 'data/orders.json'));
const sessions = new Map();

function session(id) {
  if (!id || !sessions.has(id)) {
    id = randomUUID();
    sessions.set(id, new OrderSession({ menu, index, store }));
  }
  return { id, s: sessions.get(id) };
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
    if (data.length > 100_000) throw new Error('Body too large');
  }
  return data ? JSON.parse(data) : {};
}

const routes = {
  'GET /api/menu': () => ({
    restaurant: menu.restaurant,
    items: menu.items.map(({ id, name, category, price, veg }) => ({ id, name, category, price, veg })),
  }),
  'GET /api/bills': () => ({ bills: store.recent() }),
  'POST /api/session': (b) => { const { id, s } = session(b.sessionId); return { sessionId: id, state: s.state() }; },
  'POST /api/utterance': (b) => {
    const { id, s } = session(b.sessionId);
    const text = String(b.text || '').slice(0, 500);
    const out = s.handle(text);
    console.log(`[text] ${JSON.stringify(text)} -> ${out.reply}`);
    return { sessionId: id, heard: text, ...out };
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
  const route = routes[`${req.method} ${url.pathname}`];
  if (route) {
    try {
      const body = req.method === 'POST' ? await readBody(req) : {};
      return send(res, 200, route(body));
    } catch (err) {
      return send(res, 400, { error: err.message });
    }
  }
  if (req.method !== 'GET') return send(res, 404, { error: 'Not found' });
  const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '');
  const file = normPath(join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404); return res.end('Not found');
  }
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
}).listen(PORT, () => {
  console.log(`VoicePOS running → http://localhost:${PORT}`);
});
