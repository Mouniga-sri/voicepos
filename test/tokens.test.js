// Tokens, kitchen status, the customer QR link and the day sales summary.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildIndex } from '../src/parser.js';
import { BillStore, today, dayOf } from '../src/billing.js';
import { OrderSession } from '../src/session.js';
import { daySummary } from '../src/summary.js';
import { qrMatrix } from '../public/qr.js';

const base = JSON.parse(readFileSync(new URL('../data/menu.json', import.meta.url), 'utf8'));
const menu = { ...base, restaurant: { ...base.restaurant, tokens: true, upiId: 'annapoorna@okaxis' } };
const index = buildIndex(menu);
const setup = () => {
  const store = new BillStore(join(mkdtempSync(join(tmpdir(), 'vp-')), 'o.json'));
  return { store, s: new OrderSession({ menu, index, store }) };
};

test('each bill gets the next token; the reply says it', () => {
  const { store, s } = setup();
  s.handle('two masala dosa'); const r1 = s.handle('bill');
  assert.match(r1.reply, /^Token 1\. Bill number \d+ is ready/);
  s.handle('one idli'); s.handle('bill');
  assert.deepEqual(store.tokens().map((t) => t.token), [1, 2]);
  assert.ok(store.tokens().every((t) => t.kitchen === 'preparing'));
});

test('a cancelled bill billed again keeps its token; a cancelled bill leaves the kitchen', () => {
  const { store, s } = setup();
  s.handle('two idli'); s.handle('bill');
  s.handle('cancel the bill');
  assert.equal(store.tokens().length, 0, 'cancelled token is not shown in the kitchen');
  s.handle('add one vada'); const r = s.handle('bill');
  assert.equal(r.state.bill.token, 1);
  s.handle('next'); s.reset(); s.handle('one coffee'); assert.equal(s.handle('bill').state.bill.token, 2);
});

test('kitchen moves a token preparing → ready → collected; customer link shows it without the key', () => {
  const { store, s } = setup();
  s.handle('one masala dosa parcel'); const bill = s.handle('bill').state.bill;
  assert.equal(store.setKitchen(bill.billNo, 'ready').kitchen, 'ready');
  const seen = store.byKey(bill.key);
  assert.equal(seen.token, 1); assert.equal(seen.kitchen, 'ready'); assert.equal(seen.items[0].parcelQty, 1);
  assert.equal(seen.key, undefined, 'secret key is not echoed');
  assert.equal(store.byKey('nope'), null);
  store.setKitchen(bill.billNo, 'collected');
  assert.ok(store.byKey(bill.key).collectedAt);
  assert.throws(() => store.setKitchen(bill.billNo, 'eaten'), /Unknown kitchen status/);
  assert.throws(() => store.setKitchen(99999, 'ready'), /No such token/);
});

test('day summary: sales, GST, top dishes, parcel share, cancelled, hours', () => {
  const { store, s } = setup();
  s.handle('two masala dosa and one filter coffee'); s.handle('bill');
  s.reset(); s.handle('three idli parcel'); s.handle('bill');
  s.reset(); s.handle('one samosa'); s.handle('bill'); s.handle('cancel the bill');
  const sum = daySummary(store.bills, today());
  const issued = store.bills.filter((b) => b.status === 'issued');
  assert.equal(sum.bills, 2);
  assert.equal(sum.sales, issued.reduce((a, b) => a + b.totals.grandTotal, 0));
  assert.equal(sum.gst, Math.round(issued.reduce((a, b) => a + b.totals.gst * 100, 0)) / 100);
  assert.equal(sum.parcelBills, 1); assert.equal(sum.dineInBills, 1);
  assert.equal(sum.cancelled.bills, 1);
  assert.equal(sum.topDishes[0].name, 'Idli'); assert.equal(sum.topDishes[0].qty, 3);
  assert.equal(sum.byHour.reduce((a, h) => a + h.bills, 0), 2);
  assert.equal(daySummary(store.bills, '2000-01-01').bills, 0);
  assert.equal(dayOf('2026-12-12T20:00:00Z'), '2026-12-13', 'days follow India time, not UTC');
});

test('tokens are off by default: no token, nothing in the kitchen', () => {
  const store = new BillStore(join(mkdtempSync(join(tmpdir(), 'vp-')), 'o.json'));
  const s = new OrderSession({ menu: base, index: buildIndex(base), store });
  s.handle('two idli'); const r = s.handle('bill');
  assert.match(r.reply, /^Bill number/);
  assert.equal(r.state.bill.token, null);
  assert.equal(store.tokens().length, 0);
});

test('payment by voice: "UPI aachu" bills and marks paid; "cash" on an open bill; summary splits cash / UPI', () => {
  const { store, s } = setup();
  s.handle('two masala dosa');
  let r = s.handle('gpay pannitaanga');
  assert.match(r.reply, /Bill number \d+ is ready\..*Paid ₹\d+ by UPI/);
  assert.equal(r.state.bill.payment, 'upi');
  s.reset(); s.handle('one idli'); s.handle('bill'); r = s.handle('cash');
  assert.equal(r.state.bill.payment, 'cash');
  assert.match(r.reply, /in cash/);
  s.reset(); s.handle('one vada'); s.handle('bill');
  assert.equal(s.pay(null).text, 'Marked as not paid.');
  const sum = daySummary(store.bills, today());
  assert.equal(sum.payments.upi.bills, 1); assert.equal(sum.payments.cash.bills, 1); assert.equal(sum.payments.unpaid.bills, 1);
  assert.equal(sum.payments.upi.amount + sum.payments.cash.amount + sum.payments.unpaid.amount, sum.sales);
  s.reset(); assert.match(s.handle('cash').reply, /nothing to bill/);
});

test('QR matrix has the right size and finder patterns', () => {
  const m = qrMatrix('http://192.168.1.23:4310/t?k=ab12cd34ef56');
  assert.equal(m.length, 29); // version 3
  for (const [x, y] of [[0, 0], [22, 0], [0, 22]]) {
    assert.equal(m[y][x], true); assert.equal(m[y + 1][x + 1], false); assert.equal(m[y + 3][x + 3], true);
  }
});

test('sales vs the day before: same time of day for today, full day otherwise', async () => {
  const { compareWithDayBefore } = await import('../src/summary.js');
  // Times in IST (UTC+5:30). Yesterday: ₹100 at 09:00, ₹300 at 20:00. Today: ₹150 at 09:30.
  const bill = (iso, total) => ({ status: 'issued', createdAt: iso, totals: { grandTotal: total } });
  const bills = [
    bill('2026-12-12T03:30:00Z', 100), bill('2026-12-12T14:30:00Z', 300),
    bill('2026-12-13T04:00:00Z', 150), { ...bill('2026-12-13T04:10:00Z', 999), status: 'cancelled' },
  ];
  // Viewed today at 10:00 IST → compare with yesterday until 10:00 (₹100): up 50%.
  const now = compareWithDayBefore(bills, '2026-12-13', { today: '2026-12-13', now: '2026-12-13T04:30:00Z' });
  assert.deepEqual(now, { prevDay: '2026-12-12', sameTime: true, prevSales: 100, change: 50, percent: 50 });
  // Viewed later as a past day → full yesterday (₹400): down 62.5%.
  const past = compareWithDayBefore(bills, '2026-12-13', { today: '2026-12-14' });
  assert.equal(past.prevSales, 400); assert.equal(past.change, -250); assert.equal(past.percent, -62.5);
  // Nothing the day before → no percentage.
  assert.equal(compareWithDayBefore(bills, '2026-12-12', { today: '2026-12-14' }).percent, null);
});
