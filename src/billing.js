// All money maths lives here, in integer paise, using prices from the menu file only.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

export function lineItems(cart, itemsById, parcel = new Map(), defaultParcelCharge = 0) {
  return [...cart].map(([id, qty]) => {
    const item = itemsById.get(id);
    if (!item) throw new Error(`Unknown menu item: ${id}`);
    const parcelQty = Math.min(parcel.get(id) || 0, qty);
    const parcelRate = item.parcelCharge ?? defaultParcelCharge;
    return { id, name: item.name, price: item.price, qty, amount: item.price * qty,
      parcelQty, parcelRate, parcelAmount: parcelQty * parcelRate };
  });
}

export function totals(lines, gstRatePercent) {
  const itemsP = lines.reduce((s, l) => s + Math.round(l.price * 100) * l.qty, 0);
  const parcelP = lines.reduce((s, l) => s + Math.round((l.parcelAmount || 0) * 100), 0);
  const subtotalP = itemsP + parcelP; // packing is part of the taxable supply
  const gstP = Math.round((subtotalP * gstRatePercent) / 100);
  const cgstP = Math.floor(gstP / 2);
  const sgstP = gstP - cgstP;
  const exactP = subtotalP + gstP;
  const grandP = Math.round(exactP / 100) * 100;
  const r = (p) => p / 100;
  return {
    itemCount: lines.reduce((s, l) => s + l.qty, 0),
    parcelCount: lines.reduce((s, l) => s + (l.parcelQty || 0), 0),
    itemsTotal: r(itemsP),
    parcelCharges: r(parcelP),
    subtotal: r(subtotalP),
    gstRatePercent,
    cgst: r(cgstP),
    sgst: r(sgstP),
    gst: r(gstP),
    roundOff: r(grandP - exactP),
    grandTotal: r(grandP),
  };
}

// Calendar day and hour in the restaurant's time zone (not the server's, which is UTC in Docker).
const TZ = process.env.APP_TZ || 'Asia/Kolkata';
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' });
const clockFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
/** Seconds since midnight in the restaurant's time zone. */
export const clockOf = (iso) => { const [h, m, s] = clockFmt.format(new Date(iso)).split(':').map(Number); return h * 3600 + m * 60 + s; };
export const dayOf = (iso) => dayFmt.format(new Date(iso)); // "2026-12-13"
export const hourOf = (iso) => Number(hourFmt.format(new Date(iso)));
export const today = () => dayOf(new Date().toISOString());

const KITCHEN = ['preparing', 'ready', 'collected'];

export class BillStore {
  constructor(file) {
    this.file = file;
    this.bills = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
    this.listeners = new Set();
  }
  save() {
    writeFileSync(this.file, JSON.stringify(this.bills, null, 2));
    for (const fn of this.listeners) fn();
  }
  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  nextNumber() {
    return this.bills.reduce((m, b) => Math.max(m, b.billNo), 1000) + 1;
  }
  // Token numbers start at 1 every day.
  nextToken() {
    const d = today();
    return this.bills.reduce((m, b) => (b.token && dayOf(b.createdAt) === d ? Math.max(m, b.token) : m), 0) + 1;
  }
  // `token`: keep the customer's token when a cancelled bill is corrected and billed again.
  create(lines, restaurant, { token } = {}) {
    const now = new Date().toISOString();
    const bill = {
      billNo: this.nextNumber(),
      token: restaurant.tokens ? token || this.nextToken() : null,
      key: randomBytes(6).toString('hex'), // secret part of the customer's QR link
      createdAt: now,
      status: 'issued',
      kitchen: restaurant.tokens ? 'preparing' : null,
      kitchenAt: restaurant.tokens ? now : null,
      payment: null, // 'upi' | 'cash' once paid
      restaurant,
      items: lines,
      totals: totals(lines, restaurant.gstRatePercent),
    };
    this.bills.push(bill);
    this.save();
    return bill;
  }
  void(billNo) {
    const bill = this.bills.find((b) => b.billNo === billNo);
    if (!bill || bill.status === 'cancelled') return;
    bill.status = 'cancelled';
    bill.cancelledAt = new Date().toISOString();
    this.save();
  }
  // Mark a bill paid by UPI or cash (null = not paid yet, to fix a wrong tap).
  setPayment(billNo, mode) {
    if (mode !== null && !['upi', 'cash'].includes(mode)) throw new Error('Unknown payment mode');
    const bill = this.bills.find((b) => b.billNo === Number(billNo));
    if (!bill || bill.status !== 'issued') throw new Error('No such bill');
    bill.payment = mode;
    bill.paidAt = mode ? new Date().toISOString() : null;
    this.save();
    return bill;
  }
  // Kitchen moves a token along: preparing → ready → collected (and back, if tapped by mistake).
  setKitchen(billNo, kitchen) {
    if (!KITCHEN.includes(kitchen)) throw new Error('Unknown kitchen status');
    const bill = this.bills.find((b) => b.billNo === Number(billNo));
    if (!bill || bill.status !== 'issued' || !bill.kitchen) throw new Error('No such token');
    bill.kitchen = kitchen;
    bill.kitchenAt = new Date().toISOString();
    if (kitchen === 'ready') bill.readyAt = bill.kitchenAt;
    if (kitchen === 'collected') bill.collectedAt = bill.kitchenAt;
    if (kitchen === 'preparing') { delete bill.readyAt; delete bill.collectedAt; }
    this.save();
    return bill;
  }
  // Today's tokens for the kitchen and counter displays.
  tokens() {
    const d = today();
    return this.bills
      .filter((b) => b.status === 'issued' && b.kitchen && dayOf(b.createdAt) === d)
      .map(publicToken);
  }
  byKey(key) {
    const b = typeof key === 'string' && key.length >= 8 ? this.bills.find((x) => x.key === key) : null;
    return b ? { ...publicToken(b), restaurant: b.restaurant.name, total: b.totals.grandTotal, cancelled: b.status !== 'issued' } : null;
  }
  recent(n = 20) {
    return this.bills.slice(-n).reverse();
  }
}

// What the kitchen, counter screen and customer page may see (no GST details, no secret key).
function publicToken(b) {
  return {
    billNo: b.billNo, token: b.token, kitchen: b.kitchen, createdAt: b.createdAt,
    readyAt: b.readyAt || null, collectedAt: b.collectedAt || null,
    items: b.items.map((l) => ({ name: l.name, qty: l.qty, parcelQty: l.parcelQty || 0 })),
  };
}
