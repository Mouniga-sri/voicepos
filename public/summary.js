// Day sales summary for the owner: totals, sales by hour, top dishes, parcel share, GST.
import { $, esc, inr, api, setupTheme, time } from './common.js';

setupTheme($('#theme-toggle'), $('#theme-label'));
const params = new URLSearchParams(location.search);
$('#print').onclick = () => print();
$('#day').onchange = () => { params.set('date', $('#day').value); history.replaceState(null, '', `?${params}`); load(); };

const hourLabel = (h) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
const dayLabel = (d, todayStr) => d === todayStr ? 'Today'
  : new Date(`${d}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

function niceMax(v) {
  if (v <= 0) return 100;
  const p = 10 ** Math.floor(Math.log10(v)), n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

// Single-series bar chart: one hue, thin bars with 4px rounded tops on the baseline, hover tooltip, table for screen readers.
function chart(byHour) {
  const box = $('#chart');
  if (!byHour.length) { box.innerHTML = '<p class="empty">No bills on this day.</p>'; return; }
  const W = 640, H = 240, L = 52, R = 8, T = 10, B = 26;
  const max = niceMax(Math.max(...byHour.map((h) => h.sales)));
  const slot = (W - L - R) / byHour.length, bw = Math.max(6, Math.min(36, slot - 2));
  const y = (v) => T + (H - T - B) * (1 - v / max);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => max * f);
  const every = Math.ceil(byHour.length / 12);
  let svg = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><g class="grid">`;
  svg += ticks.map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/>`).join('') + '</g><g class="axis">';
  svg += ticks.map((v) => `<text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v >= 1000 ? `₹${v / 1000}k` : `₹${v}`}</text>`).join('');
  svg += byHour.map((h, i) => (i % every ? '' : `<text x="${L + slot * i + slot / 2}" y="${H - 8}" text-anchor="middle">${hourLabel(h.hour)}</text>`)).join('') + '</g>';
  byHour.forEach((h, i) => {
    const x = L + slot * i + (slot - bw) / 2, top = y(h.sales), base = y(0), r = Math.min(4, bw / 2, base - top);
    svg += `<rect class="hit" x="${L + slot * i}" y="${T}" width="${slot}" height="${H - T - B}" data-i="${i}"/>`;
    if (h.sales > 0) svg += `<path class="bar" data-i="${i}" d="M${x} ${base}V${top + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${base}z"/>`;
  });
  svg += '</svg>';
  const table = `<table class="sr-only"><caption>Sales by hour</caption><tr><th>Hour</th><th>Bills</th><th>Sales</th></tr>${
    byHour.map((h) => `<tr><td>${hourLabel(h.hour)}</td><td>${h.bills}</td><td>${inr(h.sales)}</td></tr>`).join('')}</table>`;
  box.innerHTML = svg + table + '<div class="chart-tip" hidden></div>';
  const tip = box.querySelector('.chart-tip');
  box.querySelectorAll('.hit').forEach((hit) => {
    const i = Number(hit.dataset.i), h = byHour[i], bar = box.querySelector(`.bar[data-i="${i}"]`);
    hit.onmouseenter = () => {
      const sx = box.getBoundingClientRect().width / W, sy = sx;
      tip.innerHTML = `<b>${hourLabel(h.hour)} – ${hourLabel((h.hour + 1) % 24)}</b><br>${inr(h.sales)} · ${h.bills} bill${h.bills === 1 ? '' : 's'}`;
      tip.style.left = `${(L + slot * i + slot / 2) * sx}px`;
      tip.style.top = `${y(h.sales) * sy}px`;
      tip.hidden = false;
      bar?.classList.add('hover');
    };
    hit.onmouseleave = () => { tip.hidden = true; bar?.classList.remove('hover'); };
  });
}

function render(s) {
  $('#sub').textContent = `${s.restaurant} · ${dayLabel(s.day, s.today)}`;
  const days = s.days.includes(s.today) ? s.days : [s.today, ...s.days];
  $('#day').innerHTML = days.map((d) => `<option value="${d}"${d === s.day ? ' selected' : ''}>${esc(dayLabel(d, s.today))}</option>`).join('');
  const kpi = (label, value, sub = '') => `<div class="card kpi"><span class="k-label">${label}</span><span class="k-value">${value}</span><span class="k-sub">${sub}</span></div>`;
  // ▲ green / ▼ red: sales against the day before (same time of day when looking at today).
  const c = s.compare, vs = c.sameTime ? 'vs yesterday by this time' : 'vs previous day';
  const trend = !c || (!c.prevSales && !s.sales) ? ''
    : c.percent === null ? `<span class="trend flat">No sales ${c.sameTime ? 'yesterday by this time' : 'the previous day'}</span>`
    : c.change === 0 ? `<span class="trend flat">— Same as ${c.sameTime ? 'yesterday by this time' : 'previous day'}</span>`
    : `<span class="trend ${c.change > 0 ? 'up' : 'down'}" title="${inr(c.prevSales)} ${vs}">
        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="${c.change > 0 ? 'M6 2 11 9H1z' : 'M6 10 1 3h10z'}"/></svg>
        ${c.change > 0 ? 'Up' : 'Down'} ${Math.abs(c.percent)}% <span class="trend-vs">(${c.change > 0 ? '+' : '−'}${inr(Math.abs(c.change))}) ${vs}</span></span>`;
  $('#kpis').innerHTML = [
    kpi('Total sales', inr(s.sales), `${trend}including GST · ${s.items} items sold`),
    kpi('Bills', s.bills, s.cancelled.bills ? `${s.cancelled.bills} cancelled (${inr(s.cancelled.amount)})` : 'none cancelled'),
    // Kitchen time only means something when the kitchen screen is in use (tokens on).
    s.tokens && kpi('Kitchen time', s.kitchenMinutes === null ? '—' : `${s.kitchenMinutes} min`, 'typical time from bill to ready'),
  ].filter(Boolean).join('');
  $('#span').textContent = s.firstBill ? `${time(s.firstBill)} – ${time(s.lastBill)}` : '';
  chart(s.byHour);

  const topQty = s.topDishes[0]?.qty || 1;
  $('#dishes').innerHTML = s.topDishes.length ? `<table class="dish-table"><thead><tr><th>Dish</th><th class="n">Qty</th><th class="n">Sales</th></tr></thead><tbody>${
    s.topDishes.map((d) => `<tr><td>${esc(d.name)}<span class="qty-bar" style="width:${Math.max(4, (d.qty / topQty) * 100)}%"></span></td><td class="n">${d.qty}</td><td class="n">${inr(d.amount)}</td></tr>`).join('')
  }</tbody></table>` : '<p class="empty">No dishes sold.</p>';

  const total = s.parcelBills + s.dineInBills;
  $('#split').innerHTML = total ? `
    <div class="split" role="img" aria-label="${s.parcelBills} parcel bills, ${s.dineInBills} dine-in bills">
      ${s.parcelBills ? `<span class="a" style="flex:${s.parcelBills}"></span>` : ''}${s.dineInBills ? `<span class="b" style="flex:${s.dineInBills}"></span>` : ''}</div>
    <div class="legend"><span><i style="background:var(--bar)"></i>Parcel ${s.parcelBills} (${Math.round((s.parcelBills / total) * 100)}%)</span>
      <span><i style="background:var(--line-strong)"></i>Dine-in ${s.dineInBills}</span></div>
    <p class="k-sub" style="color:var(--muted);font-size:13px">Parcel charges collected: ${inr(s.parcelCharges, 2)}</p>` : '<p class="empty">No bills on this day.</p>';

  const p = s.payments, paidTotal = p.upi.bills + p.cash.bills + p.unpaid.bills;
  $('#payments').innerHTML = paidTotal ? `
    <div class="split" role="img" aria-label="UPI ${p.upi.bills} bills, cash ${p.cash.bills} bills, not marked ${p.unpaid.bills} bills">
      ${p.upi.amount ? `<span class="a" style="flex:${p.upi.amount}"></span>` : ''}${p.cash.amount ? `<span style="flex:${p.cash.amount};background:var(--bar2)"></span>` : ''}${p.unpaid.amount ? `<span class="b" style="flex:${p.unpaid.amount}"></span>` : ''}</div>
    <table class="tax-table"><tbody>
      <tr><td><span class="legend"><span><i style="background:var(--bar)"></i>UPI</span></span></td><td class="n">${p.upi.bills} bill${p.upi.bills === 1 ? '' : 's'}</td><td class="n">${inr(p.upi.amount, 2)}</td></tr>
      <tr><td><span class="legend"><span><i style="background:var(--bar2)"></i>Cash</span></span></td><td class="n">${p.cash.bills} bill${p.cash.bills === 1 ? '' : 's'}</td><td class="n">${inr(p.cash.amount, 2)}</td></tr>
      ${p.unpaid.bills ? `<tr><td><span class="legend"><span><i style="background:var(--line-strong)"></i>Not marked</span></span></td><td class="n">${p.unpaid.bills} bill${p.unpaid.bills === 1 ? '' : 's'}</td><td class="n">${inr(p.unpaid.amount, 2)}</td></tr>` : ''}
    </tbody></table>
    <p class="k-sub" style="color:var(--muted);font-size:13px">Cash in the drawer should be ${inr(p.cash.amount, 2)}.</p>` : '<p class="empty">No bills on this day.</p>';

  $('#tax').innerHTML = `<table class="tax-table"><tbody>
    <tr><td>Sales before tax</td><td class="n">${inr(s.subtotal, 2)}</td></tr>
    <tr><td>CGST</td><td class="n">${inr(s.cgst, 2)}</td></tr>
    <tr><td>SGST</td><td class="n">${inr(s.sgst, 2)}</td></tr>
    <tr><td><b>Total GST</b></td><td class="n"><b>${inr(s.gst, 2)}</b></td></tr></tbody></table>`;
}

async function load() {
  const date = params.get('date');
  render(await api(`/api/summary${date ? `?date=${date}` : ''}`));
}
load();
