// Phone as mic: pairing, ordering from the phone, live push to the billing screen, and the
// tunnel lock-down (requests through Cloudflare only reach the phone and token pages).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { copyFileSync, mkdtempSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const PORT = 4391, base = `http://localhost:${PORT}`;
let imagesDir;
let server;
before(async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'newbill-test-'));
  copyFileSync(fileURLToPath(new URL('../data/menu.json', import.meta.url)), join(tmp, 'menu.json'));
  imagesDir = join(tmp, 'images');
  server = spawn(process.execPath, [fileURLToPath(new URL('../server.js', import.meta.url))], {
    env: { ...process.env, PORT: String(PORT), OPENROUTER_API_KEY: '', PUBLIC_URL: '', ORDERS_FILE: join(tmp, 'orders.json'), MENU_FILE: join(tmp, 'menu.json'), IMAGES_DIR: join(tmp, 'images') }, stdio: 'ignore',
  });
  for (let i = 0; i < 50; i++) { try { await fetch(`${base}/api/info`); return; } catch { await new Promise((r) => setTimeout(r, 100)); } }
});
after(() => server?.kill());

const post = (path, body, headers = {}) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

test('phone pairs with a billing screen, orders, and the screen hears about it', async () => {
  const { sessionId } = await (await post('/api/session', {})).json();
  const pair = await (await post('/api/phone/pair', { sessionId })).json();
  assert.match(pair.url, /\/phone\?k=[\w-]{12}$/);
  assert.equal((await (await post('/api/phone/pair', { sessionId })).json()).key, pair.key, 'same key on a second scan');

  // Billing screen listens for live updates.
  const ctrl = new AbortController();
  const events = await fetch(`${base}/api/events?sessionId=${sessionId}`, { signal: ctrl.signal });
  const reader = events.body.getReader();
  const said = await (await post('/api/phone/say', { k: pair.key, text: 'two idli and one filter coffee' })).json();
  assert.equal(said.state.items.length, 2);
  let got = '';
  while (!got.includes('"type":"phone"')) got += new TextDecoder().decode((await reader.read()).value);
  assert.match(got, /two idli and one filter coffee/);
  ctrl.abort();

  // Buttons on the phone (no bill is made here, so the test leaves the day's sales untouched).
  const undone = await (await post('/api/phone/action', { k: pair.key, action: 'undo' })).json();
  assert.equal(undone.state.items.length, 0);
  assert.equal((await post('/api/phone/action', { k: pair.key, action: 'explode' })).status, 400);

  const bad = await post('/api/phone/say', { k: 'not-a-key', text: 'one idli' });
  assert.equal(bad.status, 410);
});

test('through the tunnel only the phone mic and token pages are reachable', async () => {
  const via = { 'cf-ray': 'test' };
  for (const p of ['/phone', '/t', '/phone.js']) assert.equal((await fetch(base + p, { headers: via })).status, 200, p);
  for (const p of ['/', '/menu', '/settings', '/summary', '/api/menu/full', '/api/summary']) assert.equal((await fetch(base + p, { headers: via })).status, 403, p);
  assert.equal((await post('/api/menu/item', { item: { name: 'X', price: 1, category: 'Y' } }, via)).status, 403);
  assert.equal((await post('/api/phone/pair', {}, via)).status, 403, 'pairing only from the billing screen');
  assert.equal((await fetch(`${base}/menu`)).status, 200, 'local network still works');
});

test('ngrok-style requests (forwarded, or a public host name) are locked down too', async () => {
  const { request } = await import('node:http');
  const status = (path, headers) => new Promise((resolve, reject) => {
    request({ host: 'localhost', port: PORT, path, headers }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject).end();
  });
  assert.equal(await status('/menu', { 'x-forwarded-for': '1.2.3.4' }), 403);
  assert.equal(await status('/menu', { host: 'abc123.ngrok-free.app' }), 403);
  assert.equal(await status('/phone', { host: 'abc123.ngrok-free.app' }), 200);
  assert.equal(await status('/menu', { host: '192.168.1.20:4310' }), 200, 'Wi-Fi address still works');
});

test('dish photo: upload, served at /img, removed', async () => {
  const j = async (r) => { const d = await r.json(); if (!r.ok) throw Object.assign(new Error(d.error), { status: r.status }); return d; };
  const id = (await j(await fetch(`${base}/api/menu/full`))).items[0].id;
  // smallest valid JPEG header + body is fine for the server check (it only stores the bytes)
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
  const up = await j(await post('/api/menu/image', { id, data: `data:image/jpeg;base64,${jpeg.toString('base64')}` }));
  assert.match(up.item.image, new RegExp(`^/img/${id}\\.jpg\\?v=\\d+$`));
  const img = await fetch(`${base}${up.item.image}`);
  assert.equal(img.status, 200); assert.equal(img.headers.get('content-type'), 'image/jpeg');
  assert.ok(existsSync(join(imagesDir, `${id}.jpg`)));
  assert.equal((await post('/api/menu/image', { id, data: 'data:image/jpeg;base64,aGVsbG8=' })).status, 400, 'not a JPEG');
  assert.equal((await post('/api/menu/item', { item: { ...up.item, image: '/etc/passwd' } })).status, 400, 'only our photo paths');
  const del = await j(await post('/api/menu/image/delete', { id }));
  assert.equal(del.item.image, undefined);
  assert.equal((await fetch(`${base}/img/${id}.jpg`)).status, 404);
  assert.equal((await fetch(`${base}/img/..%2Fmenu.json`)).status, 404);
});
