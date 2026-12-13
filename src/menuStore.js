// Menu editing: validates every change and writes data/menu.json. The menu file stays the only
// source of items and prices, so the voice parser can never add something the owner didn't list.
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { buildIndex } from './parser.js';

const MAX_ITEMS = 300;
const MAX_ALIASES = 40;

const clean = (v, max = 80) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

function fail(message) { const e = new Error(message); e.status = 400; throw e; }

function money(v, label, { min = 0, max = 100000, optional = false } = {}) {
  if (optional && (v === '' || v === null || v === undefined)) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) fail(`${label} must be a number between ${min} and ${max}.`);
  if (Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) fail(`${label} can have at most 2 decimal places.`);
  return Math.round(n * 100) / 100;
}

export function slug(name) {
  return clean(name).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'item';
}

export function cleanAliases(list, name) {
  const seen = new Set([clean(name).toLowerCase()]);
  const out = [];
  for (const raw of Array.isArray(list) ? list : String(list || '').split(',')) {
    const a = clean(raw, 40);
    if (!a || seen.has(a.toLowerCase())) continue;
    seen.add(a.toLowerCase());
    out.push(a);
  }
  if (out.length > MAX_ALIASES) fail(`An item can have at most ${MAX_ALIASES} spoken names.`);
  return out;
}

// Clean one item coming from the editor. `existing` is the menu it will join (to keep names unique).
export function cleanItem(input, existing) {
  const name = clean(input.name, 60);
  if (!name) fail('Item name is required.');
  const id = input.id && existing.some((i) => i.id === input.id) ? input.id : uniqueId(slug(name), existing);
  if (existing.some((i) => i.id !== id && i.name.toLowerCase() === name.toLowerCase())) fail(`"${name}" is already on the menu.`);
  const category = clean(input.category, 30);
  if (!category) fail('Category is required.');
  const item = { id, name, category, price: money(input.price, 'Price', { min: 0.01 }), veg: input.veg !== false };
  const parcel = money(input.parcelCharge, 'Parcel charge', { max: 1000, optional: true });
  if (parcel !== undefined) item.parcelCharge = parcel;
  // Spoken names are worked out automatically; names already stored for a dish are kept.
  const before = existing.find((i) => i.id === id);
  item.aliases = input.aliases === undefined ? (before?.aliases ?? []) : cleanAliases(input.aliases, name);
  // Dish photo: kept unless a new path is given; '' removes it. Only our own /img/<id>.jpg paths are stored.
  const image = input.image === undefined ? before?.image : input.image;
  if (image) {
    if (!/^\/img\/[a-z0-9_-]+\.jpg(\?v=\d+)?$/i.test(image)) fail('Bad photo.');
    item.image = image;
  }
  return item;
}

function uniqueId(base, items) {
  let id = base, n = 2;
  while (items.some((i) => i.id === id)) id = `${base}_${n++}`;
  return id;
}

// UPI ID like "annapoorna@okaxis" or "9876543210@ybl" (optional): shown as a pay-by-QR on the bill.
function cleanUpi(v) {
  const id = clean(v, 80).replace(/\s+/g, '').toLowerCase();
  if (id && !/^[a-z0-9._-]{2,64}@[a-z][a-z0-9.-]{1,40}$/.test(id)) fail('UPI ID should look like name@bank, for example annapoorna@okaxis.');
  return id;
}

export function cleanRestaurant(input) {
  const name = clean(input.name, 60);
  if (!name) fail('Restaurant name is required.');
  const gstin = clean(input.gstin, 15).toUpperCase();
  if (gstin && !/^[0-9]{2}[A-Z0-9]{13}$/.test(gstin)) fail('GSTIN should be 15 letters and numbers, starting with the 2-digit state code.');
  return {
    name,
    address: clean(input.address, 120),
    gstin,
    gstRatePercent: money(input.gstRatePercent, 'GST rate', { max: 28 }),
    parcelChargePerItem: money(input.parcelChargePerItem, 'Parcel charge per item', { max: 1000 }),
    upiId: cleanUpi(input.upiId),
    tokens: input.tokens === true || input.tokens === 'true' || input.tokens === 'on',
  };
}

// Groups ("dosa" → masala or plain) only keep options that still exist. A group left with one option
// still matches ("dosa" → the only dosa); a group with none is dropped.
function cleanGroups(groups, items) {
  const ids = new Set(items.map((i) => i.id));
  return (groups || [])
    .map((g) => ({ ...g, options: g.options.filter((id) => ids.has(id)) }))
    .filter((g) => g.options.length >= 1);
}

export class MenuStore {
  constructor(file, sampleFile) {
    this.file = file;
    this.sampleFile = sampleFile;
    this.menu = JSON.parse(readFileSync(file, 'utf8'));
    this.index = buildIndex(this.menu);
    this.listeners = [];
  }

  onChange(fn) { this.listeners.push(fn); }

  full() { return this.menu; }

  // Build a menu with one item added or replaced, without saving it (used by "try it").
  withItem(input) {
    const items = this.menu.items.filter((i) => i.id !== input.id);
    const item = cleanItem(input, this.menu.items);
    const pos = this.menu.items.findIndex((i) => i.id === item.id);
    if (pos >= 0) items.splice(pos, 0, item); else items.push(item);
    return { menu: { ...this.menu, items, groups: cleanGroups(this.menu.groups, items) }, item };
  }

  saveItem(input) {
    if (!input.id && this.menu.items.length >= MAX_ITEMS) fail(`The menu can have at most ${MAX_ITEMS} items.`);
    const { menu, item } = this.withItem(input);
    this.commit(menu);
    return item;
  }

  deleteItem(id) {
    const items = this.menu.items.filter((i) => i.id !== id);
    if (items.length === this.menu.items.length) fail('That item is no longer on the menu.');
    if (!items.length) fail('The menu needs at least one item.');
    this.commit({ ...this.menu, items, groups: cleanGroups(this.menu.groups, items) });
  }

  saveRestaurant(input) {
    this.commit({ ...this.menu, restaurant: cleanRestaurant(input) });
    return this.menu.restaurant;
  }

  // Undo for voice edits: a copy of the menu before the change, and putting it back.
  snapshot() { return structuredClone(this.menu); }
  restore(snap) { this.commit(structuredClone(snap)); }

  reset() {
    if (!existsSync(this.sampleFile)) fail('The sample menu file is missing.');
    this.commit(JSON.parse(readFileSync(this.sampleFile, 'utf8')));
  }

  commit(next) {
    const index = buildIndex(next);
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`);
    renameSync(tmp, this.file);
    // Update in place: every open order session holds these same two objects.
    for (const k of Object.keys(this.menu)) delete this.menu[k];
    Object.assign(this.menu, next);
    Object.assign(this.index, index);
    for (const fn of this.listeners) fn();
  }
}
