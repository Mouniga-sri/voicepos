// Turns a cashier utterance (any mix of English / Hindi / Tamil / Kannada, romanised or native
// script) into structured cart operations. Pure functions — no cart state, no AI, no prices.
// Every item it returns is a real menu id; anything else is reported as `unknown`.

import { romanize, hasIndic } from './translit.js';
import { FOOD_WORDS, DISH_NAMES, GENERIC } from './foodwords.js';
import {
  NUMBERS, WEAK_NUMBERS, REMOVE, SET, ADD, MORE, CONJUNCTIONS, TOTAL, BILL, UNDO, YES, NO,
  PHRASES, STOPWORDS, ORDINALS, NEGATE, ORDER_WORDS, PARCEL,
} from './lexicon.js';

const LATIN = /^[a-z0-9' ]+$/;
const LATIN_SUFFIXES = ['gaLu', 'galu', 'gal', 'kal', 'kaL', 'yum', 'vum', 'um', 'yu', 'vu', 'lu', 'es', 's', 'e', 'u', 'ai', 'a', 'i'];
const CERTAIN = 0.85; // fuzzy score at or above: accept silently
const POSSIBLE = 0.7; // between POSSIBLE and CERTAIN: ask the cashier to confirm

export function normalize(text) {
  return String(text || '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/₹\s*[\d,.]+/g, ' ')
    .replace(/[,;।॥]+/g, ' , ')
    .replace(/[.!?:"“”()[\]{}|\-–—/\\*#]+/g, ' ')
    .replace(/(\d+)/g, ' $1 ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Sound-alike key so every spelling of a dish collides: "dosai", "dose", "thosai", "தோசை", "ದೋಸೆ",
// "डोसा" → "tos". Indic scripts are romanised first; then sounds that Indian speakers and
// spellers use interchangeably (b/p, d/t, g/k, ch/s, f/p, w/v, long/short vowels) are merged.
export function phonetic(word) {
  let s = hasIndic(word) ? romanize(word) : word;
  s = s.toLowerCase().replace(/'/g, '');
  if (!LATIN.test(s)) return s;
  s = s.replace(/ph/g, 'f').replace(/chh/g, 'ch').replace(/ch/g, 's').replace(/sh/g, 's').replace(/zh/g, 'l')
    .replace(/([bdgjkpt])h/g, '$1')
    .replace(/c/g, 'k').replace(/q/g, 'k').replace(/x/g, 'ks')
    .replace(/b/g, 'p').replace(/d/g, 't').replace(/g/g, 'k').replace(/[jz]/g, 's').replace(/f/g, 'p')
    .replace(/w/g, 'v').replace(/y/g, 'i')
    .replace(/ee|ii/g, 'i').replace(/oo|uu|ou/g, 'u').replace(/aa/g, 'a');
  s = s.replace(/(.)\1+/g, '$1');
  return s.split(' ').map((t) => {
    if (t.length <= 3) return t;
    const cut = t.replace(/[aeiou]+$/, '');
    return cut.length >= 2 ? cut : t;
  }).join(' ');
}

// Words that mean the same food in different languages share one key: "காபி", "kaapi", "ಕಾಫಿ" and
// "coffee" all become coffee's key, so "filter kaapi" matches "Filter Coffee" with no extra aliases.
const CANON = new Map();
for (const [word, others] of Object.entries(FOOD_WORDS)) {
  const members = [word, ...others].map(phonetic);
  const key = members.map((m) => CANON.get(m)).find(Boolean) || phonetic(word); // "chai" joins "tea"
  for (const m of members) if (!CANON.has(m)) CANON.set(m, key);
}
const DICT_WORDS = new Set(Object.entries(FOOD_WORDS).flat(2).map((w) => normalize(w)));
const canonKey = (word) => { const k = phonetic(word); return CANON.get(k) ?? k; };

function levenshtein(a, b) {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}
const similarity = (a, b) => 1 - levenshtein(a, b) / Math.max(a.length, b.length, 1);

// ---------------------------------------------------------------------------------------------
// Menu index

export function buildIndex(menu) {
  const entries = [];
  const byKey = new Map(), byCanon = new Map();
  const add = (alias, target, auto = false) => {
    const words = normalize(alias).split(' ');
    // Speech engines often write a two-word dish as one word ("மெதுவடை", "meduvada", "masaladosa"),
    // so every multi-word alias is also indexed in its joined form.
    // (Skip it when normalize splits it again, e.g. "chicken65" → "chicken 65", or it would loop.)
    if (words.length > 1 && !normalize(words.join('')).includes(' ')) add(words.join(''), target, auto);
    const key = words.map(phonetic).join(' ');
    const ckey = words.map(canonKey).join(' ');
    const entry = { alias, words, key, ckey, size: words.length, target, auto };
    entries.push(entry);
    if (!byKey.has(key)) byKey.set(key, entry);
    if (!byCanon.has(ckey)) byCanon.set(ckey, entry);
  };
  for (const item of menu.items) {
    add(item.name, { type: 'item', id: item.id });
    for (const a of item.aliases || []) add(a, { type: 'item', id: item.id });
  }
  for (const g of menu.groups || []) {
    const target = g.options.length === 1 ? { type: 'item', id: g.options[0] } : { type: 'group', options: g.options, alias: g.aliases[0] };
    for (const a of g.aliases) add(a, target);
  }
  addAutomaticNames(menu, add);
  const maxSize = Math.max(...entries.map((e) => e.size));
  const items = new Map(menu.items.map((i) => [i.id, i]));
  const menuWords = new Set(entries.filter((e) => !e.auto).flatMap((e) => e.words.map(phonetic)));
  return { entries, byKey, byCanon, maxSize, items, menuWords };
}

// Names the owner never has to type. Added after the menu's own names, so those always win.
//  - Dishes known by a different word: "Curd Rice" → "mosaranna" (DISH_NAMES).
//  - Short forms: one word of a longer name — "paniyaram" → Kuzhi Paniyaram, "coffee" → Filter Coffee.
//    A word shared by several dishes ("rice": Curd Rice, Lemon Rice) asks which one.
function addAutomaticNames(menu, add) {
  const owners = new Map(); // word key → { word, ids }
  for (const item of menu.items) {
    for (const a of DISH_NAMES[normalize(item.name)] || []) add(a, { type: 'item', id: item.id }, true);
    const words = normalize(item.name).split(' ');
    if (words.length < 2) continue;
    for (const w of new Set(words)) {
      if (w.length < 4 || GENERIC.has(w) || isLexical(w) || /^\d+$/.test(w)) continue;
      const k = canonKey(w);
      if (!owners.has(k)) owners.set(k, { word: w, ids: new Set() });
      owners.get(k).ids.add(item.id);
    }
  }
  for (const { word, ids } of owners.values()) {
    const opts = [...ids];
    if (opts.length === 1) add(word, { type: 'item', id: opts[0] }, true);
    else if (opts.length <= 5) add(word, { type: 'group', options: opts, alias: word }, true);
  }
}

const isLexical = (t) =>
  t in NUMBERS || t in WEAK_NUMBERS || REMOVE.has(t) || SET.has(t) || ADD.has(t) || MORE.has(t) ||
  CONJUNCTIONS.has(t) || TOTAL.has(t) || BILL.has(t) || UNDO.has(t) || YES.has(t) || NO.has(t) ||
  STOPWORDS.has(t) || PARCEL.has(t) || t in ORDINALS || /^\d+$/.test(t);

// "idliyum" → "idli", "dosas" → "dosa", "தோசையும்" → "தோசை", "ದೋಸೆಗಳು" → "ದೋಸೆ"
function stripSuffix(token, aliasWord) {
  if (token === aliasWord) return true;
  if (isLexical(token)) return false; // "this", "add", "venda" are never dishes
  const t = hasIndic(token) ? romanize(token) : token;
  const a = hasIndic(aliasWord) ? romanize(aliasWord) : aliasWord;
  if (!LATIN.test(t) || !LATIN.test(a)) return false;
  for (const suf of LATIN_SUFFIXES) {
    if (t.length - suf.length >= 3 && t.endsWith(suf) && phonetic(t.slice(0, -suf.length)) === phonetic(a)) return true;
  }
  return false;
}

// Find menu mentions in a token list. Returns [{start, end, target, score, heard}]
export function findMentions(tokens, index) {
  const taken = new Array(tokens.length).fill(false);
  const found = [];
  const keys = tokens.map(phonetic);
  // Same-meaning key ("kaapi" → coffee), except for command words and words that are on the menu as they are.
  const ckeys = tokens.map((t, k) => (isLexical(t) || index.menuWords.has(keys[k]) ? keys[k] : canonKey(t)));
  // An automatic short name must start like the word that was said ("pizza" is not "bisi"),
  // unless the word was a known translation ("kaapi" for coffee) or written in an Indian script.
  const startsLike = (e, i) => {
    if (!e.auto || e.size > 1) return true;
    const t = tokens[i];
    if (hasIndic(t) || DICT_WORDS.has(t)) return true;
    const first = (w) => w[0].replace('c', 'k').replace('w', 'v');
    return e.words.some((w) => !hasIndic(w) && first(w) === first(t));
  };

  const claim = (i, n, target, score) => {
    found.push({ start: i, end: i + n, target, score, heard: tokens.slice(i, i + n).join(' ') });
    for (let k = i; k < i + n; k++) taken[k] = true;
  };
  const free = (i, n) => !taken.slice(i, i + n).some(Boolean);

  // Longest phrases first, so "masala dosas" beats the bare "dosas". For each length:
  // exact sound-alike match → match with a grammatical suffix → fuzzy (accents, mis-hearing).
  for (let n = index.maxSize; n >= 1; n--) {
    for (let i = 0; i + n <= tokens.length; i++) {
      if (!free(i, n)) continue;
      const entry = index.byKey.get(keys.slice(i, i + n).join(' '));
      if (entry && startsLike(entry, i)) { claim(i, n, entry.target, 1); continue; }
      const same = index.byCanon.get(ckeys.slice(i, i + n).join(' ')); // "thayir sadam" → Curd Rice
      if (same && startsLike(same, i)) claim(i, n, same.target, 1);
    }
    for (let i = 0; i + n <= tokens.length; i++) {
      if (!free(i, n)) continue;
      const entry = index.entries.find((e) => e.size === n &&
        e.words.every((w, k) => (k < n - 1 ? phonetic(w) === keys[i + k] : stripSuffix(tokens[i + k], w))));
      if (entry && startsLike(entry, i)) claim(i, n, entry.target, 0.97);
    }
    if (n > 3) continue;
    for (let i = 0; i + n <= tokens.length; i++) {
      const span = tokens.slice(i, i + n);
      if (!free(i, n) || span.some(isLexical)) continue;
      const key = keys.slice(i, i + n).join(' ');
      if (key.replace(/ /g, '').length < 3) continue;
      let best = null;
      for (const e of index.entries) {
        if (e.size !== n) continue;
        const s = similarity(key, e.key);
        if (!best || s > best.score || (s === best.score && best.entry.auto && !e.auto)) best = { entry: e, score: s };
      }
      // Automatic names only count when they are clearly what was said, never as a loose guess.
      const need = best?.entry.auto ? CERTAIN : POSSIBLE;
      if (best && best.score >= need && (key.length > 4 || best.score >= CERTAIN) && (n > 1 || startsLike(best.entry, i))) {
        claim(i, n, best.entry.target, best.score);
      }
    }
  }
  return found.sort((a, b) => a.start - b.start);
}

// ---------------------------------------------------------------------------------------------
// Utterance → intents + operations

// Speech engines often write a number word in another script: "rendu" → "रेंडू", "eradu" → "इरडु",
// "mooru" → "மூறு". Match those by sound too: first the sound key, then the consonant skeleton
// ("rendu" / "रेंडू" → "rnt"). Skeletons shared by two different numbers are dropped as ambiguous.
const skeleton = (w) => phonetic(w).replace(/[aeiou ]/g, '');
const NUMBER_SOUNDS = (() => {
  const byKey = new Map(), bySkel = new Map();
  for (const [word, n] of Object.entries(NUMBERS)) {
    const k = phonetic(word), sk = skeleton(word);
    if (k.length >= 3) byKey.set(k, byKey.has(k) && byKey.get(k) !== n ? null : n);
    if (sk.length >= 2) bySkel.set(sk, bySkel.has(sk) && bySkel.get(sk) !== n ? null : n);
  }
  return { byKey, bySkel };
})();

function numberBySound(t) {
  if (isLexical(t) || t.length < 3) return null;
  const k = phonetic(t);
  if (k.length >= 3 && NUMBER_SOUNDS.byKey.get(k) != null) return NUMBER_SOUNDS.byKey.get(k);
  const sk = skeleton(t);
  return sk.length >= 2 ? (NUMBER_SOUNDS.bySkel.get(sk) ?? null) : null;
}

function numberAt(tokens, i, mentionStarts) {
  const t = tokens[i];
  if (/^\d+$/.test(t)) return Number(t);
  if (t in NUMBERS) return NUMBERS[t];
  if (t in WEAK_NUMBERS && (mentionStarts.has(i + 1) || MORE.has(tokens[i + 1]))) return WEAK_NUMBERS[t];
  // Sound match only directly before a dish, so stray words never become quantities.
  if (mentionStarts.has(i + 1)) return numberBySound(t);
  return null;
}

function extractPhrases(text, list) {
  let hit = false;
  for (const p of list) {
    const re = new RegExp(`(^| )${p.replace(/[.*+?^${}()|[\]\\']/g, '\\$&')}( |$)`, 'g');
    if (re.test(text)) { hit = true; text = text.replace(re, ' , '); }
  }
  return { text, hit };
}

export function parse(raw, index) {
  let text = normalize(raw);
  const intents = new Set();
  for (const [name, list] of Object.entries(PHRASES)) {
    const r = extractPhrases(text, list);
    if (r.hit) intents.add(name);
    text = r.text;
  }
  const tokens = text.split(' ').filter(Boolean);
  const mentions = findMentions(tokens, index);
  const mentionStarts = new Set(mentions.map((m) => m.start));
  const inMention = new Set(mentions.flatMap((m) => Array.from({ length: m.end - m.start }, (_, k) => m.start + k)));

  for (const t of tokens) {
    if (TOTAL.has(t)) intents.add('total');
    if (BILL.has(t)) intents.add('bill');
    if (UNDO.has(t)) intents.add('undo');
  }
  // "cancel the bill" / "bill venda" / "don't make the bill" must never create a bill.
  const negated = tokens.some((t, i) => NEGATE.has(t) && !inMention.has(i));
  if (intents.has('bill') && negated) { intents.delete('bill'); intents.add('cancelBill'); }
  // "cancel this order" / "order cancel pannunga" / "order venda" — whole-order cancel, no items named.
  if (negated && !mentions.length && !intents.has('cancelBill') && tokens.some((t) => ORDER_WORDS.has(t))) {
    intents.add('cancelOrder');
  }
  if (intents.has('cancelOrder')) intents.delete('newOrder');
  const free = tokens.filter((t, i) => !inMention.has(i) && t !== ',');
  if (free.some((t) => YES.has(t))) intents.add('yes');
  if (free.some((t) => NO.has(t)) && mentions.length === 0) intents.add('no');
  const ordinal = tokens.find((t) => t in ORDINALS);

  // Split into clauses on conjunctions — but never inside a mention.
  const clauses = [];
  let cur = [];
  tokens.forEach((t, i) => {
    if (CONJUNCTIONS.has(t) && !inMention.has(i)) { if (cur.length) clauses.push(cur); cur = []; } else cur.push(i);
  });
  if (cur.length) clauses.push(cur);

  const parcelPhrase = intents.delete('parcelWord'); // "take away", "to go"
  const ops = [];
  const unknowns = [];
  for (const idxs of clauses) {
    const words = idxs.map((i) => tokens[i]);
    const has = (set) => words.some((w, k) => set.has(w) && !inMention.has(idxs[k]));
    const remove = has(REMOVE);
    const set = has(SET);
    const add = has(ADD) || has(MORE);
    const cm = mentions.filter((m) => idxs.includes(m.start));
    const parcelHere = has(PARCEL);
    // "…, parcel" on its own (no dish in that part) → the whole order is parcel
    if (parcelHere && !cm.length && !intents.has('dineIn')) intents.add('parcelAll');
    const nums = idxs.map((i) => ({ i, n: inMention.has(i) ? null : numberAt(tokens, i, mentionStarts) }))
      .filter((x) => x.n !== null);

    if (cm.length === 0) {
      // "make it five", "remove it" → refer to the last item touched
      const refersToIt = words.some((w) => ['it', 'that', 'adhu', 'athu', 'usko', 'woh', 'ಅದು', 'அது', 'उसे', 'उसको'].includes(w));
      if (refersToIt && (set || remove) ) {
        ops.push({ op: remove ? 'remove' : 'set', target: { type: 'last' }, qty: nums.at(-1)?.n ?? null, score: 1, heard: 'it' });
      }
      // a number followed by words we don't know → probably a dish that isn't on the menu
      for (const { i } of nums) {
        const rest = [];
        for (let k = i + 1; k < tokens.length && idxs.includes(k); k++) {
          const t = tokens[k];
          if (isLexical(t) || numberAt(tokens, k, mentionStarts) !== null) break;
          rest.push(t);
        }
        if (rest.length) unknowns.push(rest.join(' '));
      }
      continue;
    }

    // Quantities: prefer "two dosa" (number before); fall back to "dosa two" (number after).
    const firstNum = nums[0]?.i ?? Infinity;
    const postfix = firstNum > cm[0].start;
    cm.forEach((m, k) => {
      let qty = null;
      let numberAfter = false;
      if (!postfix) {
        const lo = k === 0 ? -1 : cm[k - 1].end - 1;
        qty = nums.filter((x) => x.i > lo && x.i < m.start).at(-1)?.n ?? null;
      } else {
        const hi = k + 1 < cm.length ? cm[k + 1].start : Infinity;
        const after = nums.find((x) => x.i >= m.end && x.i < hi);
        if (after) { qty = after.n; numberAfter = true; }
      }
      const op = remove ? 'remove' : set ? 'set' : 'add';
      ops.push({ op, target: m.target, qty, score: m.score, heard: m.heard, numberAfter, explicitAdd: add, parcel: parcelHere || parcelPhrase });
    });
  }

  if (parcelPhrase && !ops.length && !intents.has('dineIn')) intents.add('parcelAll');
  return { text: normalize(raw), tokens, intents, ops, unknowns, ordinal: ordinal ? ORDINALS[ordinal] : null };
}
