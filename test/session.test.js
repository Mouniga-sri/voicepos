import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildIndex } from '../src/parser.js';
import { BillStore } from '../src/billing.js';
import { OrderSession } from '../src/session.js';

const menu = JSON.parse(readFileSync(new URL('../data/menu.json', import.meta.url), 'utf8'));
const index = buildIndex(menu);
const fresh = () => new OrderSession({ menu, index, store: new BillStore(join(mkdtempSync(join(tmpdir(), 'vp-')), 'o.json')) });
const cart = (s) => Object.fromEntries(s.state().items.map((i) => [i.id, i.qty]));

test('spec step 2: first order', () => {
  const s = fresh();
  const r = s.handle('Two masala dosa, three idli and one filter coffee.');
  assert.deepEqual(cart(s), { masala_dosa: 2, idli: 3, filter_coffee: 1 });
  assert.equal(r.reply, 'Added two Masala Dosa, three Idli and one Filter Coffee. Your total is ₹220.');
});

test('spec step 3: follow-up changes use cart context', () => {
  const s = fresh();
  s.handle('Two masala dosa, three idli and one filter coffee');
  s.handle('Make the idli five.');
  assert.equal(cart(s).idli, 5);
  s.handle('Remove the coffee.');
  assert.equal(cart(s).filter_coffee, undefined);
  s.handle('Add one more dosa.'); // only masala dosa is in the cart
  assert.equal(cart(s).masala_dosa, 3);
  const t = s.handle("What's the total?");
  assert.match(t.reply, /Your total is ₹295 for 8 items/);
});

test('spec step 4: bill with GST', () => {
  const s = fresh();
  s.handle('Two masala dosa, three idli and one filter coffee');
  const r = s.handle('Generate bill');
  const bill = r.state.bill;
  assert.equal(bill.totals.subtotal, 220);
  assert.equal(bill.totals.cgst, 5.5);
  assert.equal(bill.totals.sgst, 5.5);
  assert.equal(bill.totals.grandTotal, 231);
  assert.ok(bill.billNo > 1000);
});

test('mixed Tamil-English: ambiguous dosa asks, then resolves', () => {
  const s = fresh();
  const r = s.handle('Two dosa add pannunga');
  assert.equal(r.reply, 'Did you say two Masala Dosa or two Plain Dosa?');
  assert.deepEqual(cart(s), {});
  const r2 = s.handle('masala');
  assert.deepEqual(cart(s), { masala_dosa: 2 });
  assert.match(r2.reply, /Added two Masala Dosa/);
});

test('mixed Kannada-English', () => {
  const s = fresh();
  s.handle('Ondu coffee add maadi');
  assert.deepEqual(cart(s), { filter_coffee: 1 });
  s.handle('eradu idli mattu mooru vade beku');
  assert.deepEqual(cart(s), { filter_coffee: 1, idli: 2, medu_vada: 3 });
});

test('Hindi romanised and Devanagari', () => {
  const s = fresh();
  s.handle('do samosa aur ek chai dedo');
  assert.deepEqual(cart(s), { samosa: 2, masala_chai: 1 });
  s.handle('तीन समोसा और एक लस्सी');
  assert.deepEqual(cart(s), { samosa: 5, masala_chai: 1, sweet_lassi: 1 });
  s.handle('chai hatao');
  assert.equal(cart(s).masala_chai, undefined);
});

test('Tamil script with suffixes', () => {
  const s = fresh();
  s.handle('ரெண்டு இட்லியும் ஒரு காபியும்');
  assert.deepEqual(cart(s), { idli: 2, filter_coffee: 1 });
  s.handle('மூணு பூரி போடுங்க');
  assert.equal(cart(s).poori, 3);
});

test('Kannada script', () => {
  const s = fresh();
  s.handle('ಎರಡು ಮಸಾಲೆ ದೋಸೆ ಮತ್ತು ಒಂದು ಕಾಫಿ');
  assert.deepEqual(cart(s), { masala_dosa: 2, filter_coffee: 1 });
});

test('Wispr-style formatting: digits, plurals, punctuation', () => {
  const s = fresh();
  s.handle('2 masala dosas, 3 idlis and 1 filter coffee.');
  assert.deepEqual(cart(s), { masala_dosa: 2, idli: 3, filter_coffee: 1 });
});

test('never invents items: unknown dish is reported, not added', () => {
  const s = fresh();
  const r = s.handle('two pizza and one idli');
  assert.deepEqual(cart(s), { idli: 1 });
  assert.match(r.reply, /pizza is not on the menu/);
});

test('close mishearing is accepted silently', () => {
  const s = fresh();
  s.handle('two masla dossa');
  assert.deepEqual(cart(s), { masala_dosa: 2 });
});

test('vague mishearing asks for confirmation before touching the cart', () => {
  const s = fresh();
  const r = s.handle('two masa dose');
  assert.deepEqual(cart(s), {});
  assert.match(r.reply, /^Did you say/);
  s.handle('yes');
  assert.deepEqual(cart(s), { masala_dosa: 2 });
});

test('"make it" refers to last item; undo restores', () => {
  const s = fresh();
  s.handle('one lassi');
  s.handle('make it three');
  assert.equal(cart(s).sweet_lassi, 3);
  s.handle('undo');
  assert.equal(cart(s).sweet_lassi, 1);
});

test('postfix quantity on an existing item updates it', () => {
  const s = fresh();
  s.handle('three idli');
  s.handle('idli five');
  assert.equal(cart(s).idli, 5);
});

test('hindi "kar do" is not read as the number two', () => {
  const s = fresh();
  s.handle('ek parotta add kar do');
  assert.deepEqual(cart(s), { parotta: 1 });
});

test('biryani group asks, remove of absent item explains', () => {
  const s = fresh();
  assert.match(s.handle('one biryani').reply, /Veg Biryani or one Chicken Biryani/);
  s.handle('chicken');
  assert.deepEqual(cart(s), { chicken_biryani: 1 });
  assert.match(s.handle('remove the lassi').reply, /Sweet Lassi is not in the order/);
});

test('new order clears cart', () => {
  const s = fresh();
  s.handle('one idli');
  s.handle('new order');
  assert.deepEqual(cart(s), {});
});

test('cancel / remove the bill never creates a bill; voids an existing one', () => {
  const s = fresh();
  s.handle('two idli');
  for (const t of ['remove the bill', 'cancel bill', "don't generate the bill", 'bill venda', 'bill cancel karo']) {
    const r = s.handle(t);
    assert.equal(r.state.bill, null, t);
    assert.match(r.reply, /No bill has been generated yet/, t);
  }
  const billed = s.handle('generate bill').state.bill;
  assert.ok(billed);
  const r = s.handle('cancel the bill');
  assert.equal(r.state.bill, null);
  assert.match(r.reply, new RegExp(`Bill number ${billed.billNo} is cancelled`));
  assert.equal(s.store.bills.at(-1).status, 'cancelled');
  assert.deepEqual(cart(s), { idli: 2 }); // order stays open for corrections
});

test('cancel the order in several languages clears the cart and voids its bill', () => {
  for (const t of ['cancel the order', 'cancel this order', 'order cancel pannunga', 'order beda', 'order venda',
    'clear the cart', 'start over', 'order cancel kar do']) {
    const s = fresh();
    s.handle('one coffee');
    s.handle('generate bill');
    const r = s.handle(t);
    assert.deepEqual(cart(s), {}, t);
    assert.equal(r.state.bill, null, t);
    assert.match(r.reply, /Order cancelled and bill number \d+ voided/, t);
    assert.equal(s.store.bills.at(-1).status, 'cancelled', t);
  }
});

test('cancel answers an open question instead of adding', () => {
  const s = fresh();
  s.handle('two dosa');
  s.handle('cancel');
  assert.deepEqual(cart(s), {});
  assert.equal(s.state().pending, null);
});

test('any native-script spelling matches by sound (Wispr writes words as heard)', () => {
  const s = fresh();
  s.handle('மூணு சப்பாத்தி, ஒரு curd rice, ஒன் சோலை பட்டூரி.');
  assert.deepEqual(cart(s), { chapati: 3, curd_rice: 1, chole_bhature: 1 });
  s.handle('ரெண்டு பரோட்டாவும் ஒரு லெமன் சோடாவும்');
  s.handle('ಮೂರು ಚಪಾತಿ ಮತ್ತು ಒಂದು ಪನೀರ್ ಬಟರ್ ಮಸಾಲಾ');
  s.handle('एक छोले भटूरे और दो गुलाब जामुन');
  s.handle('ஒரு ஃபில்டர் காப்பி');
  assert.deepEqual(cart(s), { chapati: 6, curd_rice: 1, chole_bhature: 2, parotta: 2, lime_soda: 1,
    paneer_butter_masala: 1, gulab_jamun: 2, filter_coffee: 1 });
});

test('native-script variants of the same dish', () => {
  const s = fresh();
  s.handle('ரெண்டு மசால் தோசா');
  s.handle('ಎರಡು ಮಸಾಲ ದೋಸ');
  s.handle('दो मसाला दोसे');
  assert.deepEqual(cart(s), { masala_dosa: 6 });
});

test('number words written in another script are matched by sound (real Whisper output)', () => {
  const cases = [
    ['रेंडू मसाला दोसा आड़ पनुंगा?', { masala_dosa: 2 }],
    ['मूनु चपाती', { chapati: 3 }],
    ['மூனு சப்பாத்தி, ஒரு தயிர் சாதம்', { chapati: 3, curd_rice: 1 }],
    ['इरडु मसाले दोसे मत्तु उंदु कोफी।', { masala_dosa: 2, filter_coffee: 1 }],
    ['மூறு இட்லி மத்து ஏரடு வடே பேக்கு.', { idli: 3, medu_vada: 2 }],
  ];
  for (const [text, want] of cases) {
    const s = fresh();
    s.handle(text);
    assert.deepEqual(cart(s), want, text);
  }
});

test('sound-matched numbers never come from stray words', () => {
  const s = fresh();
  s.handle('undo coffee add madhi'); // "undo" here must not trigger undo or a quantity other than 1
  assert.deepEqual(cart(s), { filter_coffee: 1 });
});

test('dish written as one word (browser mic / Wispr) still matches', () => {
  const s = fresh();
  s.handle('ஒரு மெதுவடை');
  s.handle('two masaladosa');
  assert.deepEqual(cart(s), { medu_vada: 1, masala_dosa: 2 });
});

test('parcel: per item, whole order, dine-in, and charges in the bill', () => {
  const s = fresh();
  s.handle('two idli parcel and one filter coffee');
  let t = s.state().totals;
  assert.equal(t.parcelCharges, 10); // 2 × ₹5
  assert.equal(s.state().items.find((l) => l.id === 'filter_coffee').parcelQty, 0);
  s.handle('one veg biryani parcel'); // biryani parcel charge is ₹10
  assert.equal(s.state().totals.parcelCharges, 20);
  s.handle('no parcel');
  assert.equal(s.state().totals.parcelCharges, 0);
  s.handle('parcel pannunga'); // whole order: 2 idli ×5 + 1 coffee ×5 + 1 biryani ×10
  t = s.state().totals;
  assert.equal(t.parcelCharges, 25);
  assert.equal(t.subtotal, t.itemsTotal + 25);
  const bill = s.handle('generate bill').state.bill;
  assert.equal(bill.totals.parcelCharges, 25);
  assert.equal(bill.totals.gst, Math.round(bill.totals.subtotal * 5) / 100);
});

test('removing items never leaves more parcel than quantity', () => {
  const s = fresh();
  s.handle('three idli parcel');
  s.handle('remove one idli');
  const l = s.state().items[0];
  assert.equal(l.qty, 2);
  assert.equal(l.parcelQty, 2);
  s.handle('undo');
  assert.equal(s.state().items[0].parcelQty, 3);
});
