# New Bill 🎙️ — billing by conversation, in the cashier's own language

New Bill is a voice-first billing assistant for Indian restaurants, tiffin centres and small hotels.
The cashier just **says** the order — in English, Tamil, Kannada, Hindi, or a mix of them — and
New Bill builds the cart, handles changes, answers "what's the total?" and prints a GST bill.

> “Two masala dosa, three idli and one filter coffee.”
> → *“Added two masala dosa, three idli and one filter coffee. Your total is ₹220.”*

Speech-to-text is done by **[Wispr Flow](https://wisprflow.ai)**. The words are then understood by an
**LLM** (via [OpenRouter](https://openrouter.ai), default `nvidia/nemotron-3.5-super-vl:free`), which gets the
menu and the current order and returns only menu ids and actions. Prices, GST and totals are backend code,
and every id the LLM returns is checked against the menu, so nothing is ever invented. Without a key or
internet, a built-in matcher takes over, so billing never stops.

---

## The pain point

At peak hours a single cashier at a busy darshini or tiffin centre handles a queue of customers
shouting orders. Traditional POS software makes them **search and tap every item** — scroll to
"Masala Dosa", tap, change quantity, scroll to "Filter Coffee"… Each bill takes 30–60 seconds,
mistakes slip in, and the queue grows.

On top of that, many cashiers think and speak in **Tamil, Kannada or Hindi**, mixing in English
words ("rendu dosa add pannunga", "ondu coffee kodi"). English-only, menu-tree software is slow and
intimidating for them.

## The solution

- **One big mic button.** Tap, speak the whole order in one breath, done.
- **Speaks your language.** English, Tamil, Kannada, Hindi — romanised or native script, and mixed
  in one sentence. Number words in all four languages, regional spellings and pronunciations
  (dosa / dosai / dose / thosai, vada / vadai / vade / wada) via menu aliases and sound-alike matching.
- **A real conversation, not commands.** Follow-ups use the cart as context: "make the idli five",
  "remove the coffee", "add one more dosa", "make it three", "undo", "what's the total?".
- **Careful in noisy kitchens.** If an item is ambiguous or the match is weak, it asks instead of
  guessing — *"Did you say two masala dosa or two plain dosa?"* — and shows tap-to-answer chips.
  Dishes not on the menu are reported, never added. The recognised text is always shown and editable.
- **Manual fallback.** Tap items on the menu grid or use the +/− steppers at any time.
- **Change the menu by voice.** On the **Menu** page (`/menu`) the owner just says the change:
  *"add pongal 50"*, *"idli price 25"*, *"remove samosa"*, *"add chicken 65 for 150"*,
  *"rename vada to medu vada"* — several in one sentence. Each change is shown (✓ Idli price ₹20 → ₹22)
  with one-tap **Undo**. Tap the image-plus square on a dish to add a **photo** (shrunk to a small JPEG in the
  browser, saved in `data/images/`); tap the photo to change it, or tap the red × on it (or Remove in the edit dialog) to remove it. Dishes with a photo show it on the Billing menu tiles too. The page itself is just the dish list: tap a price to change it, add a dish in one
  line (name + price). The owner types only the English dish name: New Bill works out the Tamil, Kannada and
  Hindi forms itself (*thayir sadam* / *mosaranna* / *dahi chawal* for Curd Rice). Open orders update at once.
- **Left-side tabs** on every main page: Billing · Menu · Sales · Settings (plus Kitchen when tokens are on);
  a bottom tab bar on phones.
- **Settings** (`/settings`): restaurant name, address, GSTIN, GST rate, parcel charge, UPI ID, tokens on/off.
- **Pay by UPI, confirm by voice.** With the owner's UPI ID set in Settings, the bill screen shows a
  UPI QR code with the exact amount: the customer scans it in GPay / PhonePe / Paytm and the amount is
  already filled in. The cashier says *"UPI"*, *"gpay pannitaanga"* or *"cash"* (or taps) and the bill is
  marked paid — saying it before billing makes the bill and marks it paid in one go.
  The **printed receipt** (one page) carries the same UPI QR — on screen it's shown once, in the pay panel ("Scan to pay ₹168.00"), so a parcel or table customer can
  pay from the paper bill; once paid, the receipt shows a **PAID · UPI / CASH** stamp instead.
- **Optional tokens with a QR code** (off by default; turn on *Tokens & kitchen screen* in Settings for busy
  counters with a separate kitchen). Every bill gets a token number (1, 2, 3… each day). The receipt has a QR
  code: the customer scans it and sees *Preparing → Ready → Collected* live on their phone.
- **Kitchen display** (`/kitchen`). New tokens appear with their items and parcel tags, oldest first,
  turning amber after 10 minutes and red after 15. The cook taps **Ready**, then **Collected** (with undo),
  and can turn on a chime for new orders. A customer-facing **counter screen** (`/display`) shows
  *Preparing* and *Ready — please collect* tokens and can announce "Token 12 is ready" out loud.
- **Day sales summary** (`/summary`). Total sales with a green ▲ / red ▼ against yesterday (by the same time of day), bills, kitchen time (only when tokens are on), sales by hour,
  top dishes, how customers paid (UPI / cash, and the cash that should be in the drawer), parcel vs
  dine-in and GST collected (CGST/SGST), for today or any past day, printable.
- **Accurate GST bill.** Backend maths in paise: subtotal, CGST 2.5% + SGST 2.5%, round-off,
  bill number, printable 80 mm receipt.

## Impact in India

- India has **millions of small food businesses**, most run by a handful of staff and billed by
  hand or with basic POS software. Faster billing directly shortens queues and lifts peak-hour sales.
- **Language inclusion:** staff who are not comfortable typing English menu names can bill by
  speaking the way they naturally talk — lowering the training needed to run a counter.
- **Fewer errors, proper GST bills:** the read-back confirmation and backend calculation cut
  wrong bills and lost revenue, and help small outlets issue compliant invoices.
- **Low cost to adopt:** runs in a browser on the counter laptop; no special hardware, no per-order
  AI cost beyond a few paise per order (or free with a free model), and the menu is a simple editable file.

---

## Run it

With Docker (starts without a key; then the built-in matcher understands orders):

```bash
cp .env.example .env        # optional: paste your OpenRouter key into .env for LLM understanding
docker compose up --build   # → http://localhost:3000
```

The server prints which one it uses: `Order understanding: <model> via OpenRouter` or `built-in matcher`.
To change model, edit `OPENROUTER_MODEL` in `.env` (e.g. `google/gemini-3.1-flash-lite` for steady ~1 s
replies on a paid account) and restart.

Or with Node.js 18+ directly. No `npm install`, zero dependencies.

```bash
npm start          # → http://localhost:4310
npm test           # 54 tests: conversations, menu editing (incl. by voice), phone mic, LLM understanding (fake replies), payments, tokens, kitchen, sales summary, QR
```

### Speech input — no switch needed

- **Tap the big mic** → the browser's own speech recognition (Chrome / Edge). Pick the language with the round
  letters in the header: **E** English · **த** Tamil · **ಕ** Kannada · **ह** Hindi.
- **Hold the Wispr Flow key (fn)** at any time → Wispr Flow types the order into the **You said** box and New Bill
  sends it automatically. Wispr Flow handles mixed languages in one sentence. If the browser mic was also on,
  it switches off, so the same sentence is never added twice.
- **Phone mic** → see below.

Text typed by hand is not auto-sent — fix it and press **Enter** (the **×** clears the box). That's how the
cashier corrects a mis-heard phrase. Keep talking to make changes; say **"generate bill"** to finish, then
**"new order"**.

### Phone as the mic (for noisy counters)

A phone held close to the mouth hears the cashier, not the counter. On the billing screen tap **Connect phone**
and scan the QR code: the phone shows a big mic, the language letters (E · த · ಕ · ह), the order and its total,
plus Bill / Paid · UPI / Paid · Cash / Next order. Whatever is said on the phone appears on the billing screen at
once, and the billing screen speaks the reply (turn this off in **Settings → This computer → Voice reply**).

Phones only allow the microphone on **https** pages. Easiest: **ngrok** — run `ngrok http 4310` next to the
app; New Bill finds the https link by itself and puts it in the QR code (on ngrok's free plan the phone shows a
one-time notice page: tap **Visit Site**). Or use the free Cloudflare link:

```bash
brew install cloudflared   # once
npm run phone              # starts New Bill (if needed) + a Cloudflare quick tunnel; Ctrl+C to stop
```

Through either link **only the phone-mic page and the customer token page** can be opened — billing, menu,
settings and sales stay on this computer and the local Wi-Fi. Each QR code carries its own secret key.
Without the https link the phone page still works for typing (including the phone keyboard's own mic button).
With Docker, run `cloudflared tunnel --url http://localhost:3000` on the host and set `PUBLIC_URL` to the
https address it prints.

### Things to say

| Intent | Examples |
|---|---|
| Order | "Two masala dosa, three idli and one filter coffee" · "2 vadas and a lassi" |
| Mixed language | "Two dosa add pannunga" · "Ondu coffee add maadi" · "do samosa aur ek chai dedo" · "ரெண்டு இட்லி ஒரு காபி" · "ಎರಡು ಮಸಾಲೆ ದೋಸೆ" |
| Change | "Make the idli five" · "Idli five" · "Make it three" · "Add one more dosa" |
| Remove | "Remove the coffee" · "Remove one idli" · "chai hatao" · "coffee venda" |
| Ask | "What's the total?" · "Read the order" |
| Parcel | "Two idli parcel" · "Make the coffee parcel" · "Parcel pannunga" / "take away" (whole order) · "No parcel" — ₹5 per item (₹10 meals/biryani), set in `data/menu.json` |
| Bill | "Generate bill" · "Cancel the bill" / "Remove the bill" / "bill venda" (voids it, order stays open) |
| Order | "Cancel the order" · "order cancel pannunga" · "order beda" · "Undo" · "New order" |

---

## How it works

```
 Wispr Flow / browser mic (STT) ──text──▶ "You said" box ──▶ POST /api/utterance
                                                        │
          ┌─────────────────────────────────────────────┘
          ▼
   llm.js      menu + current order + open question + words ──▶ OpenRouter LLM ──▶ JSON actions
               (ids checked against the menu, quantities 1–99, several possible dishes → always ask)
               no key / timeout (8 s) / error ──▶ built-in matcher below
   parser.js   normalise → romanise Tamil/Kannada/Hindi script (translit.js) → find menu mentions
               (exact alias → suffix-tolerant → fuzzy sound-alike, also dishes written as one word)
               → numbers in 4 languages → clauses → intents (add / set / remove / total / bill / undo)
          ▼
   session.js  apply to cart with context (last item, "one more dosa" → the dosa already in the cart),
               ask when ambiguous or low-confidence, build the reply
          ▼
   billing.js  paise-exact items + parcel charges, CGST/SGST, round-off, bill number → data/orders.json
          ▼
 Browser: live cart, question buttons, parcel toggles, spoken reply (speechSynthesis), printable bill
```

| Path | What it is |
|---|---|
| `data/menu.json` | 26 sample menu items with prices and aliases (romanised + Tamil/Kannada/Devanagari script) and ambiguous groups (dosa → masala/plain, biryani → veg/chicken) |
| `src/lexicon.js` | Number, command, yes/no and filler words in English, Hindi, Tamil, Kannada |
| `src/llm.js` | LLM order understanding via OpenRouter: prompt, JSON schema, checks every id and quantity, falls back on any error |
| `src/parser.js` | Built-in matcher (used without a key or internet): utterance → structured operations; never produces an item that isn't on the menu |
| `src/translit.js` | Romanises Tamil, Kannada and Devanagari so every spelling of a dish matches by sound |
| `src/foodwords.js` | Built-in food words in Tamil, Kannada, Hindi (curd → thayir / mosaru / dahi …) so owners don't type them |
| `src/session.js` | Conversation state, cart, parcel, clarifying questions, undo, replies |
| `src/billing.js` | GST calculation and bill storage |
| `src/menuStore.js` | Menu editing: validation, saving `data/menu.json`, updating open orders |
| `src/menuVoice.js` | Menu changes by voice: LLM (or built-in patterns offline) → add / price / remove / rename / veg / category, with undo |
| `public/menu.html` | Menu page (`/menu`): dish list, inline prices, one-line add, voice changes |
| `public/phone.html` | Phone mic page (`/phone?k=…`), paired to one billing screen by QR code |
| `scripts/phone-tunnel.sh` | `npm run phone`: free Cloudflare https link for the phone mic |
| `public/nav.js` | Left-side tabs shared by the main pages |
| `public/settings.html` | Restaurant & bill settings (`/settings`) |
| `public/kitchen.html`, `display.html` | Kitchen display (`/kitchen`) and customer-facing counter screen (`/display`) |
| `public/token.html` | Customer's live token status page, opened from the QR code on the bill (`/t?k=…`) |
| `public/summary.html` | Day sales summary (`/summary`) |
| `public/qr.js` | Dependency-free QR code generator (works offline) |
| `src/summary.js` | Day sales figures from the saved bills |
| `server.js` | Zero-dependency HTTP server and JSON API |
| `public/` | Cashier UI (vanilla HTML/CSS/JS) |
| `test/` | Conversation tests (`node --test`) |
| `Dockerfile`, `docker-compose.yml` | One-command start on port 3000 |
| `.env.example` | `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `LLM_TIMEOUT_MS`, `PORT` — all optional; copy to `.env` (never committed) |

To use your own menu, open **Menu** (http://localhost:3000/menu) and add your dishes — by typing or just saying "add pongal 50". Changes are saved to `data/menu.json` (kept in a Docker volume, so they survive
rebuilds). **Reset to sample menu** restores the demo menu from `data/menu.sample.json`.

---

## How we used Wispr Flow to build

<!-- Edit this into your own words before submitting. -->
- **Inside the product:** Wispr Flow is New Bill's speech-to-text layer. It handles accents,
  speaking speed and code-mixed Indian-language speech, and types into the order box, which the
  app listens to.
- **While building:** the requirements, the planning conversation and the instructions to our
  AI coding assistant were dictated with Wispr Flow instead of typed, which let us describe
  mixed-language examples ("ondu coffee add maadi") exactly the way a cashier says them.
