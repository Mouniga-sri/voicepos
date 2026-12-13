// Menu editor: validation, saving, and open orders following the edited menu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, copyFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MenuStore } from '../src/menuStore.js';
import { OrderSession } from '../src/session.js';

function fresh() {
  const dir = mkdtempSync(join(tmpdir(), 'voicepos-menu-'));
  copyFileSync('data/menu.sample.json', join(dir, 'menu.json'));
  const menus = new MenuStore(join(dir, 'menu.json'), 'data/menu.sample.json');
  const store = { create: () => ({ number: 1 }), void: () => {} };
  const s = new OrderSession({ menu: menus.menu, index: menus.index, store });
  menus.onChange(() => s.syncMenu());
  return { menus, s, file: join(dir, 'menu.json') };
}

test('a new item is saved to the file and can be ordered by voice at once', () => {
  const { menus, s, file } = fresh();
  const item = menus.saveItem({ name: 'Kuzhi Paniyaram', category: 'Tiffin', price: 45, veg: true, aliases: ['paniyaram', 'குழிப்பணியாரம்', 'paniyaram'] });
  assert.equal(item.id, 'kuzhi_paniyaram');
  assert.deepEqual(item.aliases, ['paniyaram', 'குழிப்பணியாரம்']);
  assert.ok(JSON.parse(readFileSync(file, 'utf8')).items.some((i) => i.id === 'kuzhi_paniyaram'));
  const r = s.handle('rendu paniyaram');
  assert.match(r.reply, /two Kuzhi Paniyaram/);
  assert.equal(s.totals().itemsTotal, 90);
});

test('a price change applies to the open order', () => {
  const { menus, s } = fresh();
  s.handle('two idli');
  const idli = menus.menu.items.find((i) => i.id === 'idli');
  menus.saveItem({ ...idli, price: 25 });
  assert.equal(s.totals().itemsTotal, 50);
});

test('deleting an item removes it from open orders and from ambiguous groups', () => {
  const { menus, s } = fresh();
  s.handle('one plain dosa and one coffee');
  menus.deleteItem('plain_dosa');
  assert.deepEqual([...s.cart.keys()], ['filter_coffee']);
  assert.ok(!menus.menu.groups.some((g) => g.options.includes('plain_dosa')));
  assert.match(s.handle('one dosa').reply, /Masala Dosa/); // no longer asks masala or plain
});

test('bad input is refused with a clear message', () => {
  const { menus } = fresh();
  assert.throws(() => menus.saveItem({ name: '', category: 'Tiffin', price: 10 }), /name is required/);
  assert.throws(() => menus.saveItem({ name: 'idli', category: 'Tiffin', price: 10 }), /already on the menu/);
  assert.throws(() => menus.saveItem({ name: 'Paniyaram', category: 'Tiffin', price: -5 }), /Price/);
  assert.throws(() => menus.saveItem({ name: 'Paniyaram', category: 'Tiffin', price: 10.555 }), /2 decimal/);
  assert.throws(() => menus.saveRestaurant({ name: 'X', gstin: 'abc', gstRatePercent: 5, parcelChargePerItem: 5 }), /GSTIN/);
  assert.throws(() => menus.saveRestaurant({ name: 'X', gstRatePercent: 40, parcelChargePerItem: 5 }), /GST rate/);
});

test('restaurant details and reset', () => {
  const { menus, s } = fresh();
  menus.saveRestaurant({ name: 'Hotel Test', address: '', gstin: '', gstRatePercent: 12, parcelChargePerItem: 0 });
  s.handle('one idli');
  assert.equal(s.totals().gst, 2.4);
  menus.reset();
  assert.equal(menus.menu.restaurant.gstRatePercent, 5);
});

test('owner types only the English name: other languages and short names work on their own', () => {
  const { menus, s } = fresh();
  menus.saveItem({ name: 'Kuzhi Paniyaram', category: 'Tiffin', price: 45 });
  const cases = [
    ['rendu paniyaram', { kuzhi_paniyaram: 2 }],        // short name
    ['oru குழி பணியாரம்', { kuzhi_paniyaram: 1 }],       // Tamil script
    ['one thayir sadam', { curd_rice: 1 }],              // Tamil words for curd rice
    ['ondu mosaranna', { curd_rice: 1 }],                // Kannada name
    ['ek dahi chawal', { curd_rice: 1 }],                // Hindi words
    ['two filter kaapi', { filter_coffee: 2 }],
    ['एक इडली', { idli: 1 }],                           // Hindi spelling drops the "a"
  ];
  for (const [text, want] of cases) {
    s.reset();
    s.handle(text);
    assert.deepEqual(Object.fromEntries(s.cart), want, text);
  }
  s.reset();
  assert.match(s.handle('one rice').reply, /Curd Rice or one Lemon Rice/); // shared short name asks
  s.reset();
  assert.match(s.handle('two pizza').reply, /not on the menu/);            // never guesses a dish
});
