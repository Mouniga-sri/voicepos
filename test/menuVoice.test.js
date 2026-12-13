// Changing the menu by voice: built-in patterns (no key) and LLM replies (faked), with undo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MenuStore } from '../src/menuStore.js';
import { voiceMenuEdit } from '../src/menuVoice.js';

function store() {
  const dir = mkdtempSync(join(tmpdir(), 'vp-'));
  copyFileSync(new URL('../data/menu.sample.json', import.meta.url), join(dir, 'menu.json'));
  copyFileSync(new URL('../data/menu.sample.json', import.meta.url), join(dir, 'sample.json'));
  return new MenuStore(join(dir, 'menu.json'), join(dir, 'sample.json'));
}
const edit = (menus, text, extra = {}) => voiceMenuEdit(text, { menus, index: menus.index, defaultCategory: 'Tiffin', config: null, ...extra });
const find = (menus, re) => menus.full().items.find((i) => re.test(i.name));

test('built-in: add, price, remove, several in one sentence', async () => {
  const m = store();
  let r = await edit(m, 'add kesari bath 40 and idli price 22');
  assert.deepEqual(r.done, ['Added Kesari Bath — ₹40 (Tiffin)', 'Idli price ₹20 → ₹22']);
  assert.equal(find(m, /^Kesari Bath$/).price, 40);
  r = await edit(m, 'change masala dosa to 70 rupees');
  assert.equal(find(m, /^Masala Dosa$/).price, 70);
  r = await edit(m, 'remove samosa');
  assert.equal(find(m, /^Samosa$/), undefined);
  r = await edit(m, 'add chicken 65 for 150');
  assert.equal(find(m, /^Chicken 65$/).veg, false, 'chicken is non-veg');
  assert.ok(find(m, /^Chicken Biryani$/), 'did not touch Chicken Biryani');
});

test('built-in: asks for a missing price; reports dishes not on the menu', async () => {
  const m = store();
  let r = await edit(m, 'add pongal');
  assert.match(r.problems[0], /What price for Pongal/);
  r = await edit(m, 'pizza price 200');
  assert.match(r.problems[0], /Couldn't find “pizza”/);
  assert.equal(r.done.length, 0);
});

test('LLM reply is checked: unknown ids ignored, rename and veg work, undo restores', async () => {
  const m = store();
  const before = m.snapshot();
  const reply = { actions: [
    { action: 'rename', item: 'medu_vada', name: 'Uddina Vada', price: 0, category: '', veg: '' },
    { action: 'veg', item: 'paneer_butter_masala', name: '', price: 0, category: '', veg: 'nonveg' },
    { action: 'price', item: 'not_a_dish', name: '', price: 99, category: '', veg: '' },
    { action: 'add', item: '', name: 'Rava Kesari', price: 45, category: 'Desserts', veg: 'veg' },
  ], unknown: [] };
  const fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify(reply) } }] }) });
  const r = await edit(m, 'rename vada to uddina vada, paneer is non veg, add rava kesari 45 in desserts',
    { config: { key: 'k', model: 'm', url: 'u', timeoutMs: 500 }, fetchImpl });
  assert.equal(r.engine, 'llm');
  assert.deepEqual(r.done, ['Renamed Medu Vada → Uddina Vada', 'Paneer Butter Masala is now non-veg', 'Added Rava Kesari — ₹45 (Desserts)']);
  assert.equal(r.problems[0], 'That dish is not on the menu.');
  m.restore(before);
  assert.ok(find(m, /^Medu Vada$/)); assert.equal(find(m, /^Rava Kesari$/), undefined);
});
