// New Bill menu: a simple dish list. Change it by voice ("add pongal 50", "idli price 25",
// "remove samosa"), tap a price to change it, or add a dish in one line. More options per dish
// (category, veg, parcel charge, delete) are behind the ⋯ button. Bill settings live on /settings.
import { $, esc, setupTheme } from './common.js';

const el = {
  list: $('#list'), tabs: $('#tabs'), search: $('#search'), noMatch: $('#no-match'), restName: $('#restaurant-name'),
  vform: $('#voice-form'), vtext: $('#vtext'), vout: $('#vout'), vmic: $('#vmic'),
  add: $('#add-form'),
  dlg: $('#dlg'), form: $('#item-form'), title: $('#dlg-title'), msg: $('#dlg-msg'), parcel: $('#parcel-input'), cats: $('#cats'),
  del: $('#del'), delBox: $('#del-confirm'), toast: $('#toast'),
};
setupTheme($('#theme-toggle'), $('#theme-label'));

let menu = { restaurant: {}, items: [] };
let category = 'All';
let editing = null;
let flash = new Set(); // dishes just changed, highlighted for a moment

const rupees = (n) => `₹${Number.isInteger(n) ? n : Number(n).toFixed(2)}`;
async function api(path, body) {
  const res = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}
function toast(text) {
  el.toast.textContent = text; el.toast.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { el.toast.hidden = true; }, 2200);
}
function setMenu(next, changedIds = []) {
  menu = next;
  flash = new Set(changedIds);
  render();
  setTimeout(() => { flash = new Set(); document.querySelectorAll('.dish.flash').forEach((d) => d.classList.remove('flash')); }, 2500);
}

// ── list ─────────────────────────────────────────────────────────────────────
const categories = () => [...new Set(menu.items.map((i) => i.category))];

function render() {
  el.restName.textContent = menu.restaurant.name || '';
  const cats = categories();
  if (category !== 'All' && !cats.includes(category)) category = 'All';
  el.tabs.innerHTML = ['All', ...cats].map((c) => `<button type="button" class="tab" role="tab" data-cat="${esc(c)}" aria-selected="${c === category}">${esc(c)}</button>`).join('');
  el.cats.innerHTML = cats.map((c) => `<option value="${esc(c)}">`).join('');
  el.add.elements.name.placeholder = `New dish${category !== 'All' ? ` in ${category}` : ''}`;

  const q = el.search.value.trim().toLowerCase();
  const shown = menu.items.filter((i) => (category === 'All' || i.category === category) && (!q || i.name.toLowerCase().includes(q)));
  const groups = (category === 'All' ? cats : [category]).map((c) => [c, shown.filter((i) => i.category === c)]).filter(([, l]) => l.length);
  el.list.innerHTML = groups.map(([c, items]) => `
    ${category === 'All' ? `<h3 class="group">${esc(c)}</h3>` : ''}
    ${items.map((i) => `<div class="dish${flash.has(i.id) ? ' flash' : ''}" data-id="${esc(i.id)}">
      <button type="button" class="veg-btn${i.veg ? '' : ' nv'}" title="${i.veg ? 'Veg — tap to make non-veg' : 'Non-veg — tap to make veg'}"
        aria-label="${esc(i.name)}: ${i.veg ? 'veg' : 'non-veg'}. Tap to change."><i></i></button>
      <span class="img-wrap">${imgBtn(i)}${i.image ? `<button type="button" class="img-del" title="Remove photo" aria-label="Remove photo of ${esc(i.name)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button>` : ''}</span>
      <span class="d-name">${esc(i.name)}</span>
      <label class="d-price"><span>₹</span><input type="number" min="0.01" step="0.01" inputmode="decimal" value="${i.price}" aria-label="Price of ${esc(i.name)}"></label>
      <span class="d-acts">
        <button type="button" class="icon-btn edit" title="Edit" aria-label="Edit ${esc(i.name)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/></svg></button>
        <button type="button" class="icon-btn del" title="Delete" aria-label="Delete ${esc(i.name)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button>
      </span>
      <span class="d-confirm" hidden>Delete ${esc(i.name)}?
        <button type="button" class="btn btn-outline danger yes">Delete</button>
        <button type="button" class="btn btn-plain no">Keep</button>
      </span>
    </div>`).join('')}`).join('');
  el.noMatch.hidden = shown.length > 0;
}

// ── dish photos ───────────────────────────────────────────────────────────────
// Lucide "image-plus" until a photo is added; then the photo itself (tap to change).
const IMG_PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 5h6"/><path d="M19 2v6"/><path d="M21 11.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7.5"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/><circle cx="9" cy="9" r="2"/></svg>';
function imgBtn(i, big = false) {
  return `<button type="button" class="img-btn${big ? ' big' : ''}${i.image ? ' has' : ''}" title="${i.image ? 'Change photo' : 'Add photo'}"
    aria-label="${i.image ? 'Change' : 'Add'} photo of ${esc(i.name)}">${i.image ? `<img src="${esc(i.image)}" alt="" loading="lazy">` : IMG_PLUS}</button>`;
}
const fileInput = $('#img-file');
let photoFor = null;
function pickPhoto(id) { photoFor = id; fileInput.value = ''; fileInput.click(); }
// Shrink in the browser to a small square-ish JPEG (max 480px) so uploads are fast and the menu stays light.
function shrink(file) {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, 480 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file is not a photo we can read.')); };
    img.src = url;
  });
}
fileInput.onchange = async () => {
  const file = fileInput.files[0], id = photoFor;
  if (!file || !id) return;
  const item = menu.items.find((i) => i.id === id);
  try {
    toast('Adding photo…');
    const r = await api('/api/menu/image', { id, data: await shrink(file) });
    setMenu(r.menu, [id]); toast(`Photo added to ${item?.name || 'dish'}`);
    if (el.dlg.open && editing === id) showPhoto(r.item);
  } catch (err) { toast(err.message); }
};
function showPhoto(item) {
  $('#photo-pick').outerHTML = imgBtn(item, true).replace('class="img-btn', 'id="photo-pick" class="img-btn');
  $('#photo-pick').onclick = () => pickPhoto(item.id);
  $('#photo-change').textContent = item.image ? 'Change photo' : 'Add photo';
  $('#photo-remove').hidden = !item.image;
}
async function removePhoto(id) {
  const name = menu.items.find((i) => i.id === id)?.name || 'dish';
  try {
    const r = await api('/api/menu/image/delete', { id });
    setMenu(r.menu, [id]); toast(`Photo removed from ${name}`);
    if (el.dlg.open && editing === id) showPhoto(r.item);
  } catch (err) { toast(err.message); }
}
$('#photo-change').onclick = () => pickPhoto(editing);
$('#photo-remove').onclick = () => removePhoto(editing);

el.tabs.onclick = (e) => { const b = e.target.closest('[data-cat]'); if (b) { category = b.dataset.cat; render(); } };
el.search.oninput = render;

// Tap a price, type, press Enter (or tap away) — saved.
async function savePrice(input) {
  const id = input.closest('.dish').dataset.id, item = menu.items.find((i) => i.id === id);
  const price = Number(input.value);
  if (!item || price === item.price) return;
  if (!(price > 0)) { input.value = item.price; return toast('Price must be more than ₹0'); }
  try {
    const r = await api('/api/menu/item', { item: { ...item, price } });
    setMenu(r.menu, [id]);
    toast(`${item.name}: ${rupees(item.price)} → ${rupees(price)}`);
  } catch (err) { input.value = item.price; toast(err.message); }
}
el.list.addEventListener('change', (e) => { if (e.target.matches('.d-price input')) savePrice(e.target); });
el.list.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.d-price input')) e.target.blur(); });
el.list.addEventListener('click', async (e) => {
  const row = e.target.closest('.dish');
  if (!row) return;
  const id = row.dataset.id, item = menu.items.find((i) => i.id === id);
  const confirmBox = row.querySelector('.d-confirm'), acts = row.querySelector('.d-acts');
  if (e.target.closest('.edit')) return openItem(id);
  if (e.target.closest('.img-del')) return removePhoto(id);
  if (e.target.closest('.img-btn')) return pickPhoto(id);
  if (e.target.closest('.veg-btn')) {
    try {
      const r = await api('/api/menu/item', { item: { ...item, veg: !item.veg } });
      setMenu(r.menu, [id]); toast(`${item.name} is now ${item.veg ? 'non-veg' : 'veg'}`);
    } catch (err) { toast(err.message); }
    return;
  }
  if (e.target.closest('.del')) { acts.hidden = true; confirmBox.hidden = false; row.classList.add('confirming'); return; }
  if (e.target.closest('.no')) { acts.hidden = false; confirmBox.hidden = true; row.classList.remove('confirming'); return; }
  if (e.target.closest('.yes')) {
    try { const r = await api('/api/menu/item/delete', { id }); setMenu(r.menu); toast(`${item.name} deleted`); }
    catch (err) { toast(err.message); acts.hidden = false; confirmBox.hidden = true; row.classList.remove('confirming'); }
  }
});

// One-line add: name + price. Category = the tab you're on.
el.add.onsubmit = async (e) => {
  e.preventDefault();
  const f = el.add.elements;
  const cat = category !== 'All' ? category : (categories()[0] || 'Other');
  try {
    const r = await api('/api/menu/item', { item: { name: f.name.value, price: f.price.value, category: cat, veg: true } });
    setMenu(r.menu, [r.item.id]);
    toast(`Added ${r.item.name} to ${r.item.category}`);
    el.add.reset(); f.name.focus();
  } catch (err) { toast(err.message); }
};

// ── voice ────────────────────────────────────────────────────────────────────
async function voiceChange(text) {
  text = text.trim();
  if (!text) return el.vtext.focus();
  el.vout.className = 'vout busy'; el.vout.textContent = 'Changing…';
  try {
    const before = new Map(menu.items.map((i) => [i.id, JSON.stringify(i)]));
    const r = await api('/api/menu/voice', { text, category: category !== 'All' ? category : '' });
    const changed = r.menu.items.filter((i) => before.get(i.id) !== JSON.stringify(i)).map((i) => i.id);
    setMenu(r.menu, changed);
    el.vout.className = `vout ${r.done.length ? 'ok' : 'err'}`;
    el.vout.innerHTML = [...r.done.map((d) => `<span class="v-ok">✓ ${esc(d)}</span>`), ...r.problems.map((p) => `<span class="v-err">${esc(p)}</span>`)].join('')
      + (r.canUndo ? '<button type="button" class="btn-plain v-undo" id="vundo">Undo</button>' : '');
    el.vtext.value = '';
  } catch (err) { el.vout.className = 'vout err'; el.vout.textContent = err.message; }
}
el.vform.onsubmit = (e) => { e.preventDefault(); voiceChange(el.vtext.value); };
// Wispr Flow types into the focused box; run the change as soon as the text lands.
el.vtext.addEventListener('input', (e) => { if (e.inputType === 'insertFromPaste' || e.inputType === 'insertReplacementText') voiceChange(el.vtext.value); });
el.vout.addEventListener('click', async (e) => {
  if (e.target.id !== 'vundo') return;
  try { setMenu((await api('/api/menu/undo', {})).menu); el.vout.className = 'vout'; el.vout.textContent = 'Undone.'; }
  catch (err) { toast(err.message); }
});

// Mic: the browser's own speech recognition if the billing page uses it; otherwise focus the box for Wispr Flow.
const Recog = window.SpeechRecognition || window.webkitSpeechRecognition;
el.vmic.onclick = () => {
  el.vtext.focus();
  if (localStorage.getItem('voicepos.mode') !== 'browser' || !Recog) {
    el.vout.className = 'vout'; el.vout.textContent = 'Hold the Wispr Flow key (fn) and say the change.';
    return;
  }
  const r = new Recog();
  r.lang = localStorage.getItem('voicepos.lang') || 'en-IN';
  el.vmic.classList.add('on');
  r.onresult = (ev) => { const t = ev.results[0][0].transcript; el.vtext.value = t; voiceChange(t); };
  r.onend = () => el.vmic.classList.remove('on');
  r.start();
};

// ── more options dialog ──────────────────────────────────────────────────────
function openItem(id) {
  const item = menu.items.find((i) => i.id === id);
  if (!item) return;
  editing = id;
  const f = el.form.elements;
  el.title.textContent = item.name;
  f.name.value = item.name; f.category.value = item.category; f.price.value = item.price;
  f.parcelCharge.value = item.parcelCharge ?? '';
  el.parcel.placeholder = `Default ${rupees(menu.restaurant.parcelChargePerItem ?? 0)}`;
  f.veg.value = item.veg ? '1' : '0';
  el.msg.textContent = ''; el.del.hidden = false; el.delBox.hidden = true;
  showPhoto(item);
  el.dlg.showModal();
}
const closeItem = () => el.dlg.close();
el.form.onsubmit = async (e) => {
  e.preventDefault();
  const f = el.form.elements, item = menu.items.find((i) => i.id === editing);
  try {
    const r = await api('/api/menu/item', { item: { ...item, id: editing, name: f.name.value, category: f.category.value, price: f.price.value,
      parcelCharge: f.parcelCharge.value, veg: f.veg.value === '1', aliases: f.name.value.trim() === item.name ? undefined : [] } });
    closeItem(); setMenu(r.menu, [r.item.id]); toast(`${r.item.name} saved`);
  } catch (err) { el.msg.textContent = err.message; }
};
el.del.onclick = () => { el.del.hidden = true; el.delBox.hidden = false; };
$('#del-no').onclick = () => { el.del.hidden = false; el.delBox.hidden = true; };
$('#del-yes').onclick = async () => {
  const name = menu.items.find((i) => i.id === editing)?.name;
  try { const r = await api('/api/menu/item/delete', { id: editing }); closeItem(); setMenu(r.menu); toast(`${name} deleted`); }
  catch (err) { el.msg.textContent = err.message; $('#del-no').onclick(); }
};
$('#cancel').onclick = closeItem;
$('#dlg-close').onclick = closeItem;
el.dlg.addEventListener('click', (e) => { if (e.target === el.dlg) closeItem(); });

(async function init() {
  setMenu(await api('/api/menu/full'));
})();
