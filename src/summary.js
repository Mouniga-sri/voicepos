// Day sales summary for the owner, worked out from the saved bills (all money maths in paise).
import { dayOf, hourOf, clockOf } from './billing.js';

const P = (rupees) => Math.round((rupees || 0) * 100);
const R = (paise) => paise / 100;

export function daySummary(bills, day) {
  const ofDay = bills.filter((b) => dayOf(b.createdAt) === day);
  const issued = ofDay.filter((b) => b.status === 'issued');
  const cancelled = ofDay.filter((b) => b.status !== 'issued');

  let sales = 0, subtotal = 0, gst = 0, cgst = 0, sgst = 0, parcelCharges = 0, items = 0, parcelBills = 0;
  const dishes = new Map();
  const hours = new Map();
  const prepMinutes = [];
  const pay = { upi: { bills: 0, amount: 0 }, cash: { bills: 0, amount: 0 }, unpaid: { bills: 0, amount: 0 } };
  for (const b of issued) {
    const t = b.totals;
    sales += P(t.grandTotal); subtotal += P(t.subtotal); gst += P(t.gst); cgst += P(t.cgst); sgst += P(t.sgst);
    parcelCharges += P(t.parcelCharges);
    items += t.itemCount;
    if (b.items.some((l) => l.parcelQty)) parcelBills++;
    const pm = pay[b.payment] || pay.unpaid;
    pm.bills++; pm.amount += P(t.grandTotal);
    for (const l of b.items) {
      const d = dishes.get(l.id) || { id: l.id, name: l.name, qty: 0, amount: 0 };
      d.qty += l.qty; d.amount += P(l.amount);
      dishes.set(l.id, d);
    }
    const h = hourOf(b.createdAt);
    const hr = hours.get(h) || { hour: h, bills: 0, sales: 0 };
    hr.bills++; hr.sales += P(t.grandTotal);
    hours.set(h, hr);
    if (b.readyAt) prepMinutes.push((new Date(b.readyAt) - new Date(b.createdAt)) / 60000);
  }

  // every hour from the first to the last bill, so quiet hours show as gaps in the chart
  const hourList = [];
  if (hours.size) {
    const hs = [...hours.keys()];
    for (let h = Math.min(...hs); h <= Math.max(...hs); h++) {
      const x = hours.get(h) || { hour: h, bills: 0, sales: 0 };
      hourList.push({ hour: h, bills: x.bills, sales: R(x.sales) });
    }
  }
  prepMinutes.sort((a, b) => a - b);
  const median = prepMinutes.length ? prepMinutes[Math.floor((prepMinutes.length - 1) / 2)] : null;
  const times = issued.map((b) => b.createdAt).sort();

  return {
    day,
    bills: issued.length,
    sales: R(sales),
    averageBill: issued.length ? R(Math.round(sales / issued.length)) : 0,
    items,
    subtotal: R(subtotal), gst: R(gst), cgst: R(cgst), sgst: R(sgst), parcelCharges: R(parcelCharges),
    parcelBills, dineInBills: issued.length - parcelBills,
    payments: Object.fromEntries(Object.entries(pay).map(([k, v]) => [k, { bills: v.bills, amount: R(v.amount) }])),
    cancelled: { bills: cancelled.length, amount: R(cancelled.reduce((s, b) => s + P(b.totals.grandTotal), 0)) },
    topDishes: [...dishes.values()].sort((a, b) => b.qty - a.qty || b.amount - a.amount).slice(0, 8)
      .map((d) => ({ ...d, amount: R(d.amount) })),
    byHour: hourList,
    kitchenMinutes: median === null ? null : Math.round(median * 10) / 10,
    firstBill: times[0] || null,
    lastBill: times.at(-1) || null,
  };
}

// Days that have bills, newest first (for the date picker).
export const billDays = (bills) => [...new Set(bills.map((b) => dayOf(b.createdAt)))].sort().reverse();

// Sales compared with the day before. For today it compares with yesterday *up to the same time*,
// so a morning never looks like a loss against yesterday's full day.
export function compareWithDayBefore(bills, day, { today, now = new Date().toISOString() } = {}) {
  const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 1);
  const prevDay = d.toISOString().slice(0, 10);
  const sameTime = day === today;
  const cutoff = clockOf(now);
  const total = (list) => R(list.reduce((sum, b) => sum + P(b.totals.grandTotal), 0));
  const prev = bills.filter((b) => b.status === 'issued' && dayOf(b.createdAt) === prevDay && (!sameTime || clockOf(b.createdAt) <= cutoff));
  const cur = bills.filter((b) => b.status === 'issued' && dayOf(b.createdAt) === day);
  const sales = total(cur), prevSales = total(prev);
  return {
    prevDay, sameTime, prevSales,
    change: Math.round((sales - prevSales) * 100) / 100,
    percent: prevSales > 0 ? Math.round(((sales - prevSales) / prevSales) * 1000) / 10 : null,
  };
}
