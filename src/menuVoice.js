// Change the menu by voice: "add pongal 50 rupees", "idli price 25", "remove samosa",
// "chicken biryani is non veg", "rename vada to medu vada". The LLM (if a key is set) turns the
// sentence into actions; without it, simple patterns cover add / price / remove. Every action goes
// through MenuStore, so the same checks apply as when typing in the editor.
import { normalize, parse } from './parser.js';

const ACTIONS = ['add', 'price', 'remove', 'rename', 'veg', 'category'];
const NONVEG = /\b(chicken|mutton|fish|egg|prawn|beef|pork|keema|meat|kozhi|meen|murgh|machli|anda)\b/i;

function systemPrompt(menu) {
  return `You help a restaurant owner change their menu by voice. They may speak English, Tamil, Kannada, Hindi or a mix.

Menu (id | name | category | price | veg):
${menu.items.map((i) => `${i.id} | ${i.name} | ${i.category} | ${i.price} | ${i.veg ? 'veg' : 'non-veg'}`).join('\n')}
Categories: ${[...new Set(menu.items.map((i) => i.category))].join(', ')}

Return one entry in "actions" per change:
- "add": a new dish. name = the dish name in English, Title Case, correctly spelled (e.g. "Ven Pongal"); price = rupees;
  category = the best existing category (or a short new one); veg = "veg" or "nonveg". If the dish is already on the menu, use "price" instead.
- "price": item = menu id, price = new price in rupees.
- "remove": item = menu id.
- "rename": item = menu id, name = the new English name.
- "veg": item = menu id, veg = "veg" or "nonveg".
- "category": item = menu id, category = the category to move it to.
Use "" or 0 for fields that don't apply. Number words: ten/pathu/das = 10, twenty/irupathu/bees = 20, fifty/aimbathu/pachaas = 50, hundred/nooru/sau = 100.
Rules: use only ids from the menu for item. If a dish to change or remove is not on the menu, put the words in "unknown".`;
}

function schema(ids) {
  return {
    type: 'object', additionalProperties: false, required: ['actions', 'unknown'],
    properties: {
      actions: { type: 'array', items: { type: 'object', additionalProperties: false,
        required: ['action', 'item', 'name', 'price', 'category', 'veg'],
        properties: {
          action: { type: 'string', enum: ACTIONS },
          item: { type: 'string', enum: ['', ...ids] },
          name: { type: 'string' }, price: { type: 'number' }, category: { type: 'string' },
          veg: { type: 'string', enum: ['', 'veg', 'nonveg'] },
        } } },
      unknown: { type: 'array', items: { type: 'string' } },
    },
  };
}

async function askLlm(text, menu, { config, fetchImpl = fetch, log = () => {} }) {
  if (!config) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), config.timeoutMs);
  const t0 = Date.now();
  try {
    const r = await fetchImpl(config.url, {
      method: 'POST', signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.key}`, 'X-Title': 'New Bill' },
      body: JSON.stringify({
        model: config.model, temperature: 0, max_tokens: 1000, reasoning: { enabled: false },
        messages: [{ role: 'system', content: systemPrompt(menu) }, { role: 'user', content: text }],
        response_format: { type: 'json_schema', json_schema: { name: 'menu_edit', strict: true, schema: schema(menu.items.map((i) => i.id)) } },
      }),
    });
    const j = await r.json().catch((e) => { if (e.name === 'AbortError') throw e; return {}; });
    if (!r.ok || j.error) throw new Error(`${r.status} ${j.error?.message || 'request failed'}`.slice(0, 120));
    const c = j.choices?.[0]?.message?.content || '';
    const out = JSON.parse(c.slice(c.indexOf('{'), c.lastIndexOf('}') + 1));
    log(`[llm] menu edit ${Date.now() - t0} ms`);
    return { actions: Array.isArray(out.actions) ? out.actions : [], unknown: Array.isArray(out.unknown) ? out.unknown : [] };
  } catch (err) {
    log(`[llm] menu edit fell back to built-in patterns: ${err.name === 'AbortError' ? 'timeout' : err.message}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Built-in patterns (no key / no internet). Finds existing dishes with the order matcher.
const titleCase = (s) => s.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
function findItem(words, index) {
  const p = parse(words, index);
  const op = p.ops.find((o) => o.target.type === 'item' && o.score >= 0.85);
  return op ? op.target.id : null;
}
// For "add": only the same dish name counts as already on the menu ("chicken 65" is not Chicken Biryani).
function exactItem(words, index) {
  const w = normalize(words);
  for (const [id, it] of index.items) if (normalize(it.name) === w) return id;
  return null;
}
export function patternEdits(text, index, defaultCategory) {
  const actions = [], unknown = [];
  const money = String.raw`(?:rs\.?|₹|rupees?)?\s*(\d+(?:\.\d{1,2})?)\s*(?:rs\.?|rupees?|/-)?`;
  for (const part of normalize(text).split(/\s*(?:,|;|\band\b|\balso\b)\s*/).filter(Boolean)) {
    let m;
    if ((m = part.match(/^(?:remove|delete|drop)\s+(.+)$/))) {
      const id = findItem(m[1], index);
      if (id) actions.push({ action: 'remove', item: id }); else unknown.push(m[1]);
    } else if ((m = part.match(new RegExp(`^(?:add|new|put)\\s+(.+?)\\s+(?:for|at|price)?\\s*${money}$`)))) {
      const id = exactItem(m[1], index);
      actions.push(id ? { action: 'price', item: id, price: Number(m[2]) }
        : { action: 'add', name: titleCase(m[1]), price: Number(m[2]), category: defaultCategory, veg: NONVEG.test(m[1]) ? 'nonveg' : 'veg' });
    } else if ((m = part.match(new RegExp(`^(?:change\\s+|make\\s+|set\\s+)?(.+?)\\s+(?:price|rate|cost)?\\s*(?:to|is|as|=)?\\s*${money}$`)))) {
      const words = m[1].replace(/\b(price|rate|cost|of|the)\b/g, ' ').trim();
      const id = findItem(words, index);
      if (id) actions.push({ action: 'price', item: id, price: Number(m[2]) }); else unknown.push(words);
    } else if ((m = part.match(/^(?:add|new|put)\s+(.+)$/))) {
      actions.push({ action: 'add', name: titleCase(m[1]), price: 0 }); // asks for the price
    } else unknown.push(part);
  }
  return { actions, unknown };
}

// Run the actions against the menu store. Returns one line per change for the owner to read.
export function applyEdits(actions, menus, defaultCategory) {
  const done = [], problems = [];
  const rupees = (n) => `₹${Number.isInteger(n) ? n : n.toFixed(2)}`;
  for (const a of actions) {
    if (!a || !ACTIONS.includes(a.action)) continue;
    const menu = menus.full();
    const item = menu.items.find((i) => i.id === a.item);
    const veg = a.veg === 'veg' ? true : a.veg === 'nonveg' ? false : undefined;
    try {
      if (a.action === 'add') {
        const name = String(a.name || '').trim();
        const same = menu.items.find((i) => i.name.toLowerCase() === name.toLowerCase());
        if (same) {
          if (!(a.price > 0)) { problems.push(`${same.name} is already on the menu.`); continue; }
          menus.saveItem({ ...same, price: a.price });
          done.push(`${same.name} price ${rupees(same.price)} → ${rupees(a.price)}`);
          continue;
        }
        if (!(a.price > 0)) { problems.push(`What price for ${name || 'the new dish'}? Say it like "add ${name || 'pongal'} 50".`); continue; }
        const saved = menus.saveItem({ name, price: a.price, category: String(a.category || '').trim() || defaultCategory,
          veg: veg ?? !NONVEG.test(name) });
        done.push(`Added ${saved.name} — ${rupees(saved.price)} (${saved.category}${saved.veg ? '' : ', non-veg'})`);
      } else if (!item) {
        problems.push('That dish is not on the menu.');
      } else if (a.action === 'price') {
        if (!(a.price > 0)) { problems.push(`What is the new price for ${item.name}?`); continue; }
        menus.saveItem({ ...item, price: a.price });
        done.push(`${item.name} price ${rupees(item.price)} → ${rupees(a.price)}`);
      } else if (a.action === 'remove') {
        menus.deleteItem(item.id);
        done.push(`Removed ${item.name}`);
      } else if (a.action === 'rename') {
        const saved = menus.saveItem({ ...item, name: a.name, aliases: [] });
        done.push(`Renamed ${item.name} → ${saved.name}`);
      } else if (a.action === 'veg' && veg !== undefined) {
        menus.saveItem({ ...item, veg });
        done.push(`${item.name} is now ${veg ? 'veg' : 'non-veg'}`);
      } else if (a.action === 'category' && a.category) {
        const saved = menus.saveItem({ ...item, category: a.category });
        done.push(`Moved ${item.name} to ${saved.category}`);
      }
    } catch (err) {
      problems.push(err.message);
    }
  }
  return { done, problems };
}

export async function voiceMenuEdit(text, { menus, index, defaultCategory, config, fetchImpl, log }) {
  const menu = menus.full();
  const cat = defaultCategory && menu.items.some((i) => i.category === defaultCategory) ? defaultCategory
    : menu.items[0]?.category || 'Other';
  const llm = await askLlm(text, menu, { config, fetchImpl, log });
  const { actions, unknown } = llm || patternEdits(text, index, cat);
  const { done, problems } = applyEdits(actions, menus, cat);
  for (const u of unknown.slice(0, 3)) problems.push(`Couldn't find “${String(u).slice(0, 40)}” on the menu.`);
  if (!done.length && !problems.length) problems.push('Sorry, I didn’t catch a change. Try “add pongal 50” or “idli price 25”.');
  return { done, problems, engine: llm ? 'llm' : 'built-in' };
}
