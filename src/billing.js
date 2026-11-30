// All money maths lives here, in integer paise, using prices from the menu file only.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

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
  const itemsP = lines.reduce((s, l) => s + l.price * 100 * l.qty, 0);
  const parcelP = lines.reduce((s, l) => s + (l.parcelAmount || 0) * 100, 0);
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

export class BillStore {
  constructor(file) {
    this.file = file;
    this.bills = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
  }
  nextNumber() {
    return this.bills.reduce((m, b) => Math.max(m, b.billNo), 1000) + 1;
  }
  create(lines, restaurant) {
    const bill = {
      billNo: this.nextNumber(),
      createdAt: new Date().toISOString(),
      status: 'issued',
      restaurant,
      items: lines,
      totals: totals(lines, restaurant.gstRatePercent),
    };
    this.bills.push(bill);
    writeFileSync(this.file, JSON.stringify(this.bills, null, 2));
    return bill;
  }
  void(billNo) {
    const bill = this.bills.find((b) => b.billNo === billNo);
    if (!bill || bill.status === 'cancelled') return;
    bill.status = 'cancelled';
    bill.cancelledAt = new Date().toISOString();
    writeFileSync(this.file, JSON.stringify(this.bills, null, 2));
  }
  recent(n = 20) {
    return this.bills.slice(-n).reverse();
  }
}
