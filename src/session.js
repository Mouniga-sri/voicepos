// One cashier's running order: applies parsed operations to the cart, keeps context for
// follow-ups ("make it five", "one more dosa"), asks when unsure, and writes the replies.
import { parse, phonetic, normalize } from './parser.js';
import { lineItems, totals } from './billing.js';
import { numberWord } from './lexicon.js';

const CERTAIN = 0.85;
const rupees = (n) => `₹${Number.isInteger(n) ? n : n.toFixed(2)}`;

function joinList(parts) {
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}

export class OrderSession {
  constructor({ menu, index, store }) {
    this.menu = menu;
    this.index = index;
    this.store = store;
    this.reset();
  }

  reset() {
    this.cart = new Map(); // id → qty, in the order items were added
    this.parcel = new Map(); // id → how many of that item are parcel (≤ qty)
    this.history = [];
    this.pending = null;
    this.lastItemId = null;
    this.bill = null;
    this.keepToken = null; // token of a cancelled bill, reused when the order is billed again
  }

  // The owner edited the menu: drop items that no longer exist (prices update on their own).
  syncMenu() {
    const gone = [...this.cart.keys()].filter((id) => !this.index.items.has(id));
    for (const id of gone) { this.cart.delete(id); this.parcel.delete(id); }
    if (gone.length) { this.history = []; if (gone.includes(this.lastItemId)) this.lastItemId = null; }
    this.pending = null; // an open question may name an item that changed
  }

  name(id) { return this.index.items.get(id).name; }
  qtyName(qty, id) { return `${numberWord(qty)} ${this.name(id)}`; }

  // ---------------------------------------------------------------------------------- public

  // What the LLM needs to know about this order (see llm.js).
  context() { return { cart: this.cart, lastItemId: this.lastItemId, pending: this.pending }; }

  // `understood` comes from the LLM (llm.js); without it the built-in matcher reads the text.
  handle(text, understood = null) {
    const p = understood || parse(text, this.index);
    if (understood) { // the menu may have been edited while the LLM was answering
      const ok = (id) => this.index.items.has(id);
      p.ops = p.ops.filter((o) => o.target.type === 'last' || (o.target.type === 'item' ? ok(o.target.id) : o.target.options.every(ok)));
    }
    if (!p.tokens.length) return this.respond(["I didn't catch that. Please say the order again."]);

    if (this.pending) {
      const resolved = this.resolvePending(p);
      if (resolved) return resolved;
      this.pending = null; // a fresh instruction replaces the open question
    }

    const lines = [];
    if (p.intents.has('cancelOrder') && !p.ops.length) return this.respond([this.cancelOrder()]);
    if (p.intents.has('cancelBill')) {
      const msg = this.cancelBill();
      if (!p.ops.length) return this.respond([msg]);
      lines.push(msg);
    }
    if (p.intents.has('newOrder') && !p.ops.length) {
      this.reset();
      return this.respond(["New order started. I'm listening."]);
    }
    if (p.intents.has('undo') && !p.ops.length) return this.respond([this.undo()]);

    if (this.bill && p.ops.some((o) => o.op === 'add')) {
      this.reset();
      lines.push('Started a new order.');
    }

    const unsure = p.ops.filter((o) => o.score < CERTAIN);
    if (unsure.length) {
      this.pending = { type: 'confirm', ops: p.ops, intents: [...p.intents], unknowns: p.unknowns };
      return this.respond([`Did you say ${this.describeOps(p.ops)}?`]);
    }

    return this.run(p.ops, [...p.intents], p.unknowns, lines);
  }

  manual(id, { delta, qty }) {
    if (!this.index.items.has(id)) throw new Error('Unknown item');
    if (this.bill) this.reset();
    this.snapshot();
    const cur = this.cart.get(id) || 0;
    const next = qty !== undefined ? qty : cur + delta;
    if (next > 0) this.cart.set(id, next); else this.cart.delete(id);
    this.clampParcel(id);
    this.lastItemId = id;
    this.pending = null;
    return this.respond([], { silent: true });
  }

  // Tap "Parcel" on an order line: the whole line becomes parcel, or back to dine-in.
  setParcel(id, on) {
    if (!this.cart.has(id)) throw new Error('Item is not in the order');
    if (this.bill) this.bill = null;
    this.snapshot();
    if (on) this.parcel.set(id, this.cart.get(id)); else this.parcel.delete(id);
    this.pending = null;
    return this.respond([], { silent: true });
  }

  generateBill() {
    if (!this.cart.size) return { text: 'There is nothing to bill yet.' };
    if (!this.bill) {
      this.bill = this.store.create(this.lines(), this.menu.restaurant, { token: this.keepToken });
      this.keepToken = null;
    }
    return { text: `${this.bill.token ? `Token ${this.bill.token}. ` : ''}Bill number ${this.bill.billNo} is ready. Grand total is ${rupees(this.bill.totals.grandTotal)} including GST.` };
  }

  // The customer paid (by voice: "UPI aachu", "cash"; or the Paid buttons). null undoes a wrong tap.
  pay(mode) {
    if (!this.bill) return { text: 'Please generate the bill first.' };
    this.bill = this.store.setPayment(this.bill.billNo, mode);
    const total = rupees(this.bill.totals.grandTotal);
    return { text: mode === 'upi' ? `Paid ${total} by UPI. Thank you!` : mode === 'cash' ? `Paid ${total} in cash. Thank you!` : 'Marked as not paid.' };
  }

  // Void the generated bill but keep the order open so it can be corrected and billed again.
  cancelBill() {
    this.pending = null;
    if (!this.bill) {
      return this.cart.size
        ? 'No bill has been generated yet. The order is still open.'
        : 'There is no bill to cancel.';
    }
    const no = this.bill.billNo;
    this.store.void(no);
    this.keepToken = this.bill.token;
    this.bill = null;
    return `Bill number ${no} is cancelled. The order is still open — you can change it or generate the bill again.`;
  }

  // Throw the whole order away (voiding its bill, if one was made).
  cancelOrder() {
    if (!this.cart.size && !this.bill) { this.reset(); return 'There is no order to cancel.'; }
    const no = this.bill?.billNo;
    if (no) this.store.void(no);
    this.reset();
    return `Order cancelled${no ? ` and bill number ${no} voided` : ''}. Ready for the next order.`;
  }

  undo() {
    const prev = this.history.pop();
    if (!prev) return 'There is nothing to undo.';
    this.cart = prev.cart;
    this.parcel = prev.parcel;
    this.bill = null;
    return `Undone. Your total is ${rupees(this.totals().subtotal)}.`;
  }

  lines() { return lineItems(this.cart, this.index.items, this.parcel, this.menu.restaurant.parcelChargePerItem || 0); }
  totals() { return totals(this.lines(), this.menu.restaurant.gstRatePercent); }

  state() {
    return {
      items: this.lines(),
      totals: this.totals(),
      pending: this.pending ? { question: this.pending.question, choices: this.pending.choices } : null,
      bill: this.bill,
    };
  }

  // ---------------------------------------------------------------------------------- internals

  snapshot() {
    this.history.push({ cart: new Map(this.cart), parcel: new Map(this.parcel) });
    if (this.history.length > 30) this.history.shift();
  }

  clampParcel(id) {
    const q = this.cart.get(id) || 0, p = this.parcel.get(id) || 0;
    if (!q || !p) this.parcel.delete(id); else if (p > q) this.parcel.set(id, q);
  }

  respond(lines, { silent = false } = {}) {
    const text = lines.filter(Boolean).join(' ');
    if (this.pending) this.pending.question = this.pending.question || text;
    return { reply: text, silent, state: this.state() };
  }

  describeOps(ops) {
    const parts = ops.map((o) => {
      const label = o.target.type === 'item' ? this.name(o.target.id)
        : o.target.type === 'group' ? o.target.alias : 'that';
      const q = o.qty ? `${numberWord(o.qty)} ` : '';
      if (o.op === 'remove') return `remove ${q}${label}`;
      if (o.op === 'set') return `change ${label} to ${o.qty ?? '?'}`;
      return `${q || 'one '}${label}`;
    });
    return joinList(parts);
  }

  resolvePending(p) {
    const pend = this.pending;
    if (pend.type === 'confirm') {
      if (p.intents.has('yes') && !p.ops.length) {
        this.pending = null;
        return this.run(pend.ops.map((o) => ({ ...o, score: 1 })), pend.intents, pend.unknowns, []);
      }
      if ((p.intents.has('no') || p.tokens.some((t) => t === 'cancel')) && !p.ops.length &&
          !p.intents.has('cancelOrder') && !p.intents.has('cancelBill')) {
        this.pending = null;
        return this.respond(['Okay, I left that out. Please say it again.']);
      }
      if (!p.ops.length && !p.intents.size) return this.respond([`Sorry, please say yes or no. ${pend.question}`]);
      return null;
    }

    // type 'choose': pick one of several menu items (e.g. masala dosa / plain dosa)
    let choice = null;
    const direct = p.ops.find((o) => o.target.type === 'item' && pend.options.includes(o.target.id));
    if (direct) choice = direct.target.id;
    if (!choice && p.ordinal !== null && pend.options[p.ordinal]) choice = pend.options[p.ordinal];
    if (!choice) {
      const keys = new Set(p.tokens.map(phonetic));
      const names = pend.options.map((id) => normalize(this.name(id)).split(' '));
      const distinct = names.map((words) => words.filter((w) => !names.every((n) => n.includes(w))));
      const idx = distinct.findIndex((words) => words.some((w) => keys.has(phonetic(w))));
      if (idx >= 0) choice = pend.options[idx];
    }
    if (choice) {
      this.pending = null;
      const op = { ...pend.op, target: { type: 'item', id: choice }, qty: direct?.qty ?? pend.op.qty };
      return this.run([op, ...pend.rest], pend.intents, pend.unknowns, [], pend.changes);
    }
    if ((p.intents.has('no') || p.tokens.some((t) => t === 'cancel')) && !p.ops.length &&
        !p.intents.has('cancelOrder') && !p.intents.has('cancelBill')) {
      this.pending = null;
      return this.respond(['Okay, I left that out.']);
    }
    if (!p.ops.length && !p.intents.size) return this.respond([`Sorry, ${pend.question}`]);
    return null;
  }

  resolveTarget(op) {
    const t = op.target;
    if (t.type === 'item') return { id: t.id };
    if (t.type === 'last') {
      return this.lastItemId && this.cart.has(this.lastItemId) ? { id: this.lastItemId } : { error: 'Which item do you mean?' };
    }
    const inCart = t.options.filter((id) => this.cart.has(id));
    if (inCart.length === 1) return { id: inCart[0] };
    if (op.op !== 'add' && inCart.length === 0) return { error: `There is no ${t.alias} in the order.` };
    const candidates = inCart.length ? inCart : t.options;
    const q = op.qty ? `${numberWord(op.qty)} ` : '';
    const question = op.op === 'add'
      ? `Did you say ${joinList(candidates.map((id) => `${q}${this.name(id)}`)).replace(/ and ([^,]*)$/, ' or $1')}?`
      : `Which ${t.alias}: ${candidates.map((id) => this.name(id)).join(' or ')}?`;
    return { ask: { options: candidates, question } };
  }

  run(ops, intents, unknowns, lines, priorChanges = []) {
    const changes = [...priorChanges];
    const notes = [];
    let snapshotted = false;
    const touch = () => { if (!snapshotted) { this.snapshot(); snapshotted = true; } };

    for (let k = 0; k < ops.length; k++) {
      const op = ops[k];
      const r = this.resolveTarget(op);
      if (r.error) { notes.push(r.error); continue; }
      if (r.ask) {
        this.pending = {
          type: 'choose', options: r.ask.options, op, rest: ops.slice(k + 1), intents, unknowns, changes,
          question: r.ask.question, choices: r.ask.options.map((id) => this.name(id)),
        };
        const before = this.describeChanges(changes);
        return this.respond([...lines, before, r.ask.question]);
      }
      const id = r.id;
      const cur = this.cart.get(id) || 0;
      this.lastItemId = id;

      if (op.op === 'remove') {
        if (!cur) { notes.push(`${this.name(id)} is not in the order.`); continue; }
        touch();
        const n = op.qty && op.qty < cur ? op.qty : cur;
        if (n === cur) this.cart.delete(id); else this.cart.set(id, cur - n);
        this.clampParcel(id);
        changes.push({ kind: 'removed', id, qty: n, all: n === cur });
      } else if (op.parcel && op.qty === null && cur && !op.explicitAdd) {
        // "make the idli parcel" / "idli parcel" for an item already in the order
        touch();
        this.parcel.set(id, cur);
        changes.push({ kind: 'parcel', id, qty: cur });
      } else if (op.op === 'set' || (op.numberAfter && !op.explicitAdd && cur)) {
        if (op.qty === null) { notes.push(`How many ${this.name(id)}?`); continue; }
        touch();
        if (op.qty <= 0) { this.cart.delete(id); changes.push({ kind: 'removed', id, qty: cur, all: true }); }
        else { this.cart.set(id, op.qty); changes.push({ kind: 'set', id, qty: op.qty }); }
        if (op.parcel) this.parcel.set(id, this.cart.get(id) || 0);
        this.clampParcel(id);
      } else {
        touch();
        const n = op.qty || 1;
        this.cart.set(id, cur + n);
        if (op.parcel) this.parcel.set(id, (this.parcel.get(id) || 0) + n);
        changes.push({ kind: 'added', id, qty: n, parcel: !!op.parcel });
      }
    }
    if (intents.includes('parcelAll') && this.cart.size) {
      touch();
      for (const [id, q] of this.cart) this.parcel.set(id, q);
      changes.push({ kind: 'parcelAll' });
    }
    if (intents.includes('dineIn') && this.parcel.size) {
      touch();
      this.parcel.clear();
      changes.push({ kind: 'dineIn' });
    }
    if ((intents.includes('parcelAll') || intents.includes('dineIn')) && !this.cart.size) notes.push('The order is empty.');
    if (snapshotted) this.bill = null;

    for (const u of unknowns) notes.push(`Sorry, ${u} is not on the menu.`);
    if (changes.length) lines.push(this.describeChanges(changes));
    lines.push(...notes);

    const t = this.totals();
    if (intents.includes('read')) {
      lines.push(this.cart.size
        ? `The order has ${joinList(this.lines().map((l) => this.qtyName(l.qty, l.id)))}.`
        : 'The order is empty.');
    }
    const pay = intents.includes('paidUpi') ? 'upi' : intents.includes('paidCash') ? 'cash' : null;
    if (pay) {
      if (!this.cart.size) lines.push('There is nothing to bill yet.');
      else {
        if (!this.bill) lines.push(this.generateBill().text);
        lines.push(this.pay(pay).text);
      }
    } else if (intents.includes('bill')) {
      lines.push(this.generateBill().text);
    } else if (intents.includes('total')) {
      lines.push(this.cart.size
        ? `Your total is ${rupees(t.subtotal)} for ${t.itemCount} items, ${rupees(t.grandTotal)} with GST.`
        : 'The order is empty.');
    } else if (changes.length) {
      lines.push(`Your total is ${rupees(t.subtotal)}.`);
    }
    if (!changes.length && !notes.length && !intents.some((i) => ['read', 'bill', 'total', 'dineIn', 'paidUpi', 'paidCash'].includes(i))) {
      lines.push(intents.includes('yes')
        ? "I'm listening. Please tell me the order."
        : "Sorry, I couldn't find a menu item in that. Please repeat, or tap the item on the menu.");
    }
    return this.respond(lines);
  }

  describeChanges(changes) {
    const added = changes.filter((c) => c.kind === 'added').map((c) => this.qtyName(c.qty, c.id) + (c.parcel ? ' (parcel)' : ''));
    const parcel = changes.filter((c) => c.kind === 'parcel').map((c) => this.name(c.id));
    const set = changes.filter((c) => c.kind === 'set').map((c) => `${this.name(c.id)} to ${numberWord(c.qty)}`);
    const removed = changes.filter((c) => c.kind === 'removed')
      .map((c) => (c.all ? this.name(c.id) : this.qtyName(c.qty, c.id)));
    const out = [];
    if (added.length) out.push(`Added ${joinList(added)}.`);
    if (set.length) out.push(`Changed ${joinList(set)}.`);
    if (removed.length) out.push(`Removed ${joinList(removed)}.`);
    if (parcel.length) out.push(`Marked ${joinList(parcel)} as parcel.`);
    if (changes.some((c) => c.kind === 'parcelAll')) out.push('The whole order is parcel.');
    if (changes.some((c) => c.kind === 'dineIn')) out.push('Parcel removed — dine-in order.');
    const t = this.totals();
    if (t.parcelCharges && changes.some((c) => c.parcel || ['parcel', 'parcelAll'].includes(c.kind))) {
      out.push(`Parcel charges ${rupees(t.parcelCharges)}.`);
    }
    return out.join(' ');
  }
}
