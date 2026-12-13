// LLM order understanding, tested with fake OpenRouter replies (no key or network needed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildIndex } from '../src/parser.js';
import { BillStore } from '../src/billing.js';
import { OrderSession } from '../src/session.js';
import { llmConfig, understand } from '../src/llm.js';

const menu = JSON.parse(readFileSync(new URL('../data/menu.json', import.meta.url), 'utf8'));
const index = buildIndex(menu);
const config = llmConfig({ OPENROUTER_API_KEY: 'test-key', OPENROUTER_MODEL: 'test/model', LLM_TIMEOUT_MS: '200' });
const newSession = () => new OrderSession({ menu, index, store: new BillStore(join(mkdtempSync(join(tmpdir(), 'vp-')), 'o.json')) });

// A fake fetch that answers with the given model output and remembers the request.
function fakeFetch(output, { status = 200 } = {}) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body), headers: init.headers });
    const content = typeof output === 'string' ? output : JSON.stringify(output);
    return { ok: status === 200, status, json: async () => (status === 200 ? { choices: [{ message: { content } }] } : { error: { message: 'Rate limit exceeded' } }) };
  };
  fn.calls = calls;
  return fn;
}
const item = (action, id, qty = 0, extra = {}) => ({ action, matches: [id], qty, heard: id.replace('_', ' '), parcel: false, ...extra });
const reply = (items, intents = [], unknown = []) => ({ items, intents, unknown });

async function say(s, text, output, opts = {}) {
  const fetchImpl = opts.fetchImpl || fakeFetch(output);
  const p = await understand(text, s.context(), { menu, index, config: 'config' in opts ? opts.config : config, fetchImpl });
  return { r: s.handle(text, p), p, fetchImpl };
}

test('no key → no LLM, built-in matcher is used', async () => {
  assert.equal(llmConfig({}), null);
  const s = newSession();
  const { p, r } = await say(s, 'two idli', reply([]), { config: null });
  assert.equal(p, null);
  assert.equal(r.state.items[0].qty, 2);
});

test('LLM order: Tamil words become cart lines; menu and order are sent, the key is a header', async () => {
  const s = newSession();
  const { r, fetchImpl } = await say(s, 'rendu masala dosai, oru filter kaapi',
    reply([item('add', 'masala_dosa', 2), item('add', 'filter_coffee', 1)]));
  assert.deepEqual(r.state.items.map((l) => [l.id, l.qty]), [['masala_dosa', 2], ['filter_coffee', 1]]);
  const { body, headers } = fetchImpl.calls[0];
  assert.equal(body.model, 'test/model');
  assert.match(body.messages[0].content, /masala_dosa \| Masala Dosa/);
  assert.match(body.messages[1].content, /Current order: empty/);
  assert.equal(headers.Authorization, 'Bearer test-key');
});

test('ids not on the menu are dropped; unknown dishes are refused; prices come from the menu', async () => {
  const s = newSession();
  const { r } = await say(s, 'two samosa and one pizza',
    reply([item('add', 'samosa', 2, { price: 1 }), item('add', 'pizza', 1),
      item('add', 'paneer_butter_masala', 1, { heard: 'pizza' })], [], ['ek pizza']));
  assert.deepEqual(r.state.items.map((l) => [l.id, l.qty]), [['samosa', 2]]);
  assert.equal(r.state.items[0].price, menu.items.find((i) => i.id === 'samosa').price);
  assert.match(r.reply, /pizza is not on the menu/);
});

test('more than one possible dish → always asks, then the answer is understood', async () => {
  const s = newSession();
  const { r } = await say(s, 'oru dosa',
    reply([{ action: 'add', matches: ['masala_dosa', 'plain_dosa'], qty: 1, heard: 'dosa', parcel: false }]));
  assert.equal(r.state.items.length, 0);
  assert.deepEqual(r.state.pending.choices, ['Masala Dosa', 'Plain Dosa']);
  const second = await say(s, 'plain', reply([item('add', 'plain_dosa')]));
  assert.match(second.fetchImpl.calls[0].body.messages[1].content, /Open question to the cashier: .*plain_dosa = Plain Dosa/);
  assert.deepEqual(second.r.state.items.map((l) => [l.id, l.qty]), [['plain_dosa', 1]]);
});

test('set, remove, "it", parcel and intents', async () => {
  const s = newSession();
  await say(s, 'three idli and a coffee', reply([item('add', 'idli', 3), item('add', 'filter_coffee', 1)]));
  let { r } = await say(s, 'make the idli five', reply([item('set', 'idli', 5)]));
  ({ r } = await say(s, 'make it six', reply([item('set', 'it', 6)])));
  assert.equal(r.state.items[0].qty, 6);
  ({ r } = await say(s, 'remove the coffee', reply([item('remove', 'filter_coffee')])));
  assert.deepEqual(r.state.items.map((l) => [l.id, l.qty]), [['idli', 6]]);
  ({ r } = await say(s, 'idli parcel', reply([item('parcel', 'idli')])));
  assert.equal(r.state.items[0].parcelQty, 6);
  ({ r } = await say(s, 'bill podu', reply([], ['bill'])));
  assert.ok(r.state.bill, 'bill generated');
  ({ r } = await say(s, 'cancel the bill', reply([], ['cancelBill', 'bill'])));
  assert.equal(r.state.bill, null, 'cancelBill wins over bill');
});

test('quantities are checked: negative ignored, huge capped', async () => {
  const s = newSession();
  const { r } = await say(s, 'idli', reply([item('add', 'idli', -4), item('add', 'poori', 5000)]));
  assert.deepEqual(r.state.items.map((l) => [l.id, l.qty]), [['idli', 1], ['poori', 99]]);
});

test('LLM failures fall back: rate limit, timeout, broken JSON; fenced JSON still works', async () => {
  const s = newSession();
  let { p } = await say(s, 'two idli', null, { fetchImpl: fakeFetch(reply([]), { status: 429 }) });
  assert.equal(p, null);
  const slow = (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
  ({ p } = await say(s, 'two idli', null, { fetchImpl: slow }));
  assert.equal(p, null);
  ({ p } = await say(s, 'two idli', 'sorry, I cannot help'));
  assert.equal(p, null);
  ({ p } = await say(s, 'two idli', '```json\n' + JSON.stringify(reply([item('add', 'idli', 2)])) + '\n```'));
  assert.equal(p.ops[0].target.id, 'idli');
});
