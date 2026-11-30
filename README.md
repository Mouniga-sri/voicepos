# VoicePOS 🎙️ — billing by conversation, in the cashier's own language

VoicePOS is a voice-first billing assistant for Indian restaurants, tiffin centres and small hotels.
The cashier just **says** the order — in English, Tamil, Kannada, Hindi, or a mix of them — and
VoicePOS builds the cart, handles changes, answers "what's the total?" and prints a GST bill.

> “Two masala dosa, three idli and one filter coffee.”
> → *“Added two masala dosa, three idli and one filter coffee. Your total is ₹220.”*

Speech-to-text is done by **[Wispr Flow](https://wisprflow.ai)**. Order understanding and billing are
deterministic backend code: the menu is the only source of items and prices, so nothing is ever invented.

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
  AI cost, and the menu is a simple editable file.

---

## Run it

With Docker (no keys, no `.env` needed):

```bash
docker compose up --build   # → http://localhost:3000
```

Or with Node.js 18+ directly. No `npm install`, zero dependencies.

```bash
npm start          # → http://localhost:4310
npm test           # 27 conversation tests (spec examples, mixed languages, parcel, edge cases)
```

### Speech input options

Pick one under **Speech input** in the header:

| Option | Speech-to-text | Needs |
|---|---|---|
| **Wispr Flow** (default) | Wispr Flow desktop app | Wispr Flow installed |
| **Browser mic** | Chrome / Edge built-in recognition, one language at a time | Chrome or Edge |

If Wispr Flow doesn't respond after you tap the mic, VoicePOS offers to switch to the browser mic.

### Using Wispr Flow as the speech input

1. Install and sign in to Wispr Flow, and enable the languages you speak (English, Tamil, Kannada, Hindi).
2. Open VoicePOS (http://localhost:3000 with Docker, or http://localhost:4310 with `npm start`) and tap the big mic.
   VoicePOS says *"I'm listening. Please tell me the order."* and starts Wispr Flow's hands-free mode
   (via the `wispr-flow://start-hands-free` link; the first time, Chrome asks to open Wispr Flow — allow it).
   You can also just hold the Wispr Flow key (default **fn**).
3. Speak the order, then tap the mic again (or release fn). Wispr Flow types the transcript into the
   **You said** box and VoicePOS processes it automatically.
4. Keep talking to make changes. Say **"generate bill"** to finish, then **"new order"**.

Text typed by hand is not auto-sent — fix it and press **Enter** (the **×** clears the box). That's how
the cashier corrects a mis-heard phrase. If Wispr Flow isn't installed, VoicePOS offers to switch to the
**Browser mic** (Chrome/Edge speech recognition; pick English, Tamil, Kannada or Hindi).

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
| `src/parser.js` | Utterance → structured operations; never produces an item that isn't on the menu |
| `src/translit.js` | Romanises Tamil, Kannada and Devanagari so every spelling of a dish matches by sound |
| `src/session.js` | Conversation state, cart, parcel, clarifying questions, undo, replies |
| `src/billing.js` | GST calculation and bill storage |
| `server.js` | Zero-dependency HTTP server and JSON API |
| `public/` | Cashier UI (vanilla HTML/CSS/JS) |
| `test/` | Conversation tests (`node --test`) |
| `Dockerfile`, `docker-compose.yml` | One-command start on port 3000 |
| `.env.example` | Optional `PORT`; no keys or `.env` needed |

To use your own menu, edit `data/menu.json`: add an item with `name`, `price`, `category` and the
`aliases` your staff actually say.

---

## How we used Wispr Flow to build

<!-- Edit this into your own words before submitting. -->
- **Inside the product:** Wispr Flow is VoicePOS's speech-to-text layer. It handles accents,
  speaking speed and code-mixed Indian-language speech, and types into the order box, which the
  app listens to.
- **While building:** the requirements, the planning conversation and the instructions to our
  AI coding assistant were dictated with Wispr Flow instead of typed, which let us describe
  mixed-language examples ("ondu coffee add maadi") exactly the way a cashier says them.
