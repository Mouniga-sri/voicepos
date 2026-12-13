// Order understanding with an LLM (via OpenRouter). The model gets what the cashier said plus
// the menu and current order, and returns menu ids and actions as JSON. It never decides prices
// or totals: every id and quantity is checked here, and the result is turned into the same
// shape the built-in matcher (parser.js) produces, so the order logic stays in one place.
// No key, a timeout or any error → returns null and the caller uses the built-in matcher.
import { normalize } from './parser.js';

const INTENTS = ['bill', 'total', 'read', 'undo', 'cancelBill', 'cancelOrder', 'newOrder', 'yes', 'no', 'parcelAll', 'dineIn', 'paidUpi', 'paidCash'];
const MAX_QTY = 99;

export function llmConfig(env = process.env) {
  const key = (env.OPENROUTER_API_KEY || '').trim();
  if (!key) return null;
  return {
    key,
    model: (env.OPENROUTER_MODEL || '').trim() || 'nvidia/nemotron-3.5-super-vl:free',
    url: (env.OPENROUTER_URL || '').trim() || 'https://openrouter.ai/api/v1/chat/completions',
    timeoutMs: Number(env.LLM_TIMEOUT_MS) || 8000,
  };
}

function systemPrompt(menu) {
  return `You turn what a restaurant cashier says into order actions. The cashier may speak English, Tamil, Kannada, Hindi or a mix, in Latin or native script, and speech-to-text may misspell words.

Menu (id | name | category):
${menu.items.map((i) => `${i.id} | ${i.name} | ${i.category}`).join('\n')}

For each dish mentioned that is on the menu, add one entry to "items":
- action "add": add qty more. "set": change a dish already in the order to exactly qty ("make the idli five", "idli five only"). "remove": take it out (qty 0 = all of it). "parcel": mark a dish already in the order as parcel / take-away.
- matches: EVERY menu id the words could mean. One id when the dish is clear ("masala dosai" → [masala_dosa]). When only a general word is said ("dosa", "biryani", "rice", "coffee" with several on the menu), list all the dishes it could be, so the cashier is asked. Use ["it"] when the cashier says it/that/adhu/usko for the last dish.
- qty: the number said (0 if no number). heard: the words used for the dish. parcel: true if this dish is said to be parcel / take-away.
Number words: oru/ondu/ek/one = 1, rendu/eradu/do/two = 2, moonu/mooru/teen/three = 3, naalu/naalku/chaar/four = 4, anju/aidu/paanch/five = 5, aaru/chhe = 6, ezhu/saat = 7, ettu/aath = 8, onbadhu/nau = 9, pathu/hattu/das = 10.

"intents" (only when said): bill = make/print the bill; total = how much; read = read the order back; undo; cancelBill = cancel/void the bill (never also "bill"); cancelOrder = cancel the whole order; newOrder = start a new order; yes / no = answering a question; parcelAll = the whole order is parcel; dineIn = not parcel, eating here; paidUpi = the customer paid by UPI / GPay / PhonePe / Paytm / scan; paidCash = the customer paid in cash.

Rules: use only ids from the menu. Never guess or substitute: a dish that is not on the menu (pizza, burger…) goes ONLY in "unknown" as the words heard, never in "items". If the cashier answers an open question by choosing a dish, return it as "add" with qty 0 unless they say a number.`;
}

function schema(ids) {
  const id = { type: 'string', enum: [...ids, 'it'] };
  return {
    type: 'object', additionalProperties: false, required: ['items', 'intents', 'unknown'],
    properties: {
      items: { type: 'array', items: { type: 'object', additionalProperties: false,
        required: ['action', 'matches', 'qty', 'heard', 'parcel'],
        properties: {
          action: { type: 'string', enum: ['add', 'set', 'remove', 'parcel'] },
          matches: { type: 'array', items: id }, qty: { type: 'integer' },
          heard: { type: 'string' }, parcel: { type: 'boolean' },
        } } },
      intents: { type: 'array', items: { type: 'string', enum: INTENTS } },
      unknown: { type: 'array', items: { type: 'string' } },
    },
  };
}

function contextMessage(text, ctx, index) {
  const name = (id) => index.items.get(id)?.name || id;
  const order = ctx.cart?.size ? [...ctx.cart].map(([id, q]) => `${id} x${q}`).join(', ') : 'empty';
  const lines = [`Current order: ${order}`];
  if (ctx.lastItemId && index.items.has(ctx.lastItemId)) lines.push(`Last dish: ${ctx.lastItemId}`);
  if (ctx.pending?.question) {
    const opts = ctx.pending.options ? ` (options: ${ctx.pending.options.map((id) => `${id} = ${name(id)}`).join(', ')})` : '';
    lines.push(`Open question to the cashier: ${ctx.pending.question}${opts}`);
  }
  lines.push(`Cashier said: ${text}`);
  return lines.join('\n');
}

// Pull a JSON object out of the reply (some models wrap it in ``` fences or add a sentence).
function extractJson(content) {
  if (typeof content !== 'string') throw new Error('Empty reply');
  const start = content.indexOf('{'), end = content.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('No JSON in reply');
  return JSON.parse(content.slice(start, end + 1));
}

// Check everything the model returned and convert it to parser.js's shape.
export function toParsed(text, out, index) {
  const valid = (id) => typeof id === 'string' && index.items.has(id);
  const qtyOf = (q) => (Number.isInteger(q) && q > 0 ? Math.min(q, MAX_QTY) : null);
  const unknowns = (Array.isArray(out?.unknown) ? out.unknown : [])
    .map((u) => String(u).trim().slice(0, 40)).filter(Boolean).slice(0, 5);
  const unknownWords = unknowns.map((u) => normalize(u)).filter(Boolean);
  const ops = [];
  for (const it of Array.isArray(out?.items) ? out.items : []) {
    if (!it || typeof it !== 'object') continue;
    const action = ['add', 'set', 'remove', 'parcel'].includes(it.action) ? it.action : 'add';
    const heard = String(it.heard || '').slice(0, 60);
    const said = [...(Array.isArray(it.matches) ? it.matches : []), it.item, ...(Array.isArray(it.options) ? it.options : [])];
    const options = [...new Set(said.filter(valid))];
    // A dish the model also called "not on the menu" (it may still pick a look-alike) is dropped.
    const h = normalize(heard);
    if (h && unknownWords.some((u) => u.includes(h) || h.includes(u))) continue;
    let target;
    if (said.includes('it') && !options.length) target = { type: 'last' };
    else if (options.length === 1) target = { type: 'item', id: options[0] };
    else if (options.length > 1) target = { type: 'group', alias: heard || 'that', options }; // never add silently
    else continue; // id not on the menu → dropped
    const qty = qtyOf(it.qty);
    const op = { op: action === 'parcel' ? 'add' : action, target, qty, score: 1, heard,
      parcel: action === 'parcel' || it.parcel === true, explicitAdd: action === 'add' };
    if (action === 'parcel') op.qty = null;
    if (action === 'set' && it.qty === 0) { op.op = 'remove'; op.qty = null; }
    ops.push(op);
  }
  const intents = new Set((Array.isArray(out?.intents) ? out.intents : []).filter((i) => INTENTS.includes(i)));
  if (intents.has('cancelBill')) intents.delete('bill');
  if (intents.has('cancelOrder')) intents.delete('newOrder');
  if (ops.length) intents.delete('no');
  return { tokens: normalize(text).split(' ').filter(Boolean), ops, intents, unknowns, ordinal: null };
}

// Ask the model. Resolves to a parser-shaped result, or null if the built-in matcher should be used.
export async function understand(text, ctx, { menu, index, config, fetchImpl = fetch, log = () => {} }) {
  if (!config || !String(text || '').trim()) return null;
  const ids = menu.items.map((i) => i.id);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), config.timeoutMs);
  const t0 = Date.now();
  try {
    const r = await fetchImpl(config.url, {
      method: 'POST', signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.key}`, 'X-Title': 'New Bill' },
      body: JSON.stringify({
        model: config.model, temperature: 0, max_tokens: 1500,
        reasoning: { enabled: false }, // thinking makes replies 5–10× slower and isn't needed here
        messages: [
          { role: 'system', content: systemPrompt(menu) },
          { role: 'user', content: contextMessage(text, ctx, index) },
        ],
        response_format: { type: 'json_schema', json_schema: { name: 'order', strict: true, schema: schema(ids) } },
      }),
    });
    const j = await r.json().catch((e) => { if (e.name === 'AbortError') throw e; return {}; });
    if (!r.ok || j.error) throw new Error(`${r.status} ${j.error?.message || 'request failed'}`.slice(0, 120));
    const parsed = toParsed(text, extractJson(j.choices?.[0]?.message?.content), index);
    log(`[llm] ${config.model} ${Date.now() - t0} ms`);
    return parsed;
  } catch (err) {
    log(`[llm] fell back to built-in matcher after ${Date.now() - t0} ms: ${err.name === 'AbortError' ? 'timeout' : err.message}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
