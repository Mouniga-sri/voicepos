// Multilingual word lists: English, Hindi, Tamil, Kannada — romanised and native script.
// Speech engines return either form (e.g. en-IN gives "rendu", ta-IN gives "ரெண்டு"),
// and English loanwords often come back in native script ("டூ", "ऐड"), so both are listed.

export const NUMBERS = {
  // English
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, single: 1, double: 2, couple: 2, dozen: 12,
  // Hindi
  ek: 1, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, che: 6, chah: 6,
  saat: 7, sat: 7, aath: 8, aat: 8, nau: 9, das: 10, gyarah: 11, barah: 12,
  'एक': 1, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'छह': 6, 'छः': 6, 'छे': 6, 'सात': 7,
  'आठ': 8, 'नौ': 9, 'दस': 10,
  'वन': 1, 'टू': 2, 'थ्री': 3, 'फोर': 4, 'फाइव': 5, 'सिक्स': 6,
  // Tamil
  onnu: 1, ondru: 1, oru: 1, rendu: 2, irandu: 2, randu: 2, moonu: 3, munu: 3, moondru: 3,
  naalu: 4, nalu: 4, naangu: 4, anju: 5, ainthu: 5, aindhu: 5, aaru: 6, aru: 6, ezhu: 7, elu: 7,
  ettu: 8, onbathu: 9, onbadhu: 9, pathu: 10, padhu: 10,
  'ஒன்று': 1, 'ஒண்ணு': 1, 'ஒரு': 1, 'இரண்டு': 2, 'ரெண்டு': 2, 'மூன்று': 3, 'மூணு': 3,
  'நான்கு': 4, 'நாலு': 4, 'ஐந்து': 5, 'அஞ்சு': 5, 'ஆறு': 6, 'ஏழு': 7, 'எட்டு': 8,
  'ஒன்பது': 9, 'பத்து': 10, 'ஒன்': 1, 'டூ': 2, 'த்ரீ': 3, 'ஃபோர்': 4, 'ஃபைவ்': 5,
  // Kannada
  ondu: 1, eradu: 2, yeradu: 2, eraDu: 2, mooru: 3, muru: 3, naalku: 4, nalku: 4, aidu: 5,
  entu: 8, yentu: 8, ombattu: 9, hattu: 10, yelu: 7,
  'ಒಂದು': 1, 'ಎರಡು': 2, 'ಮೂರು': 3, 'ನಾಲ್ಕು': 4, 'ಐದು': 5, 'ಆರು': 6, 'ಏಳು': 7, 'ಎಂಟು': 8,
  'ಒಂಬತ್ತು': 9, 'ಹತ್ತು': 10, 'ಒನ್': 1, 'ಟೂ': 2, 'ತ್ರೀ': 3, 'ಫೋರ್': 4, 'ಫೈವ್': 5,
};

// Words that are numbers only when an item follows directly ("do dosa" yes, "kar do" no).
export const WEAK_NUMBERS = { do: 2, to: 2, too: 2, tu: 2, a: 1, an: 1, for: 4, won: 1, 'टु': 2, 'दो': 2 };

export const REMOVE = new Set([
  'remove', 'delete', 'cancel', 'minus', 'drop', 'hatao', 'hata', 'hatado', 'nikalo', 'nikal', 'mat',
  'venda', 'vendam', 'vendaam', 'edu', 'eduthudu', 'eduthu', 'thookku', 'beda', 'bedа', 'tegi', 'tegedu',
  'tegeyiri', 'rimuv', 'without',
  'हटाओ', 'हटा', 'निकालो', 'निकाल', 'रिमूव', 'कैंसल', 'वेंडा',
  'வேண்டாம்', 'வேணாம்', 'எடு', 'எடுத்துடு', 'நீக்கு', 'ரிமூவ்', 'கேன்சல்',
  'ಬೇಡ', 'ತೆಗೆ', 'ತೆಗೆದು', 'ತೆಗೆಯಿರಿ', 'ರಿಮೂವ್', 'ಕ್ಯಾನ್ಸಲ್',
]);

export const SET = new Set([
  'make', 'change', 'set', 'update', 'modify', 'correct', 'instead',
  'aakku', 'aakkunga', 'akku', 'maathu', 'maatru', 'maatu', 'badlo', 'badal',
  'मेक', 'बदलो', 'बदल', 'चेंज', 'ஆக்கு', 'மாத்து', 'சேஞ்ச்', 'ಮಾಡಿಸಿ', 'ಬದಲಿಸಿ', 'ಚೇಂಜ್',
]);

export const ADD = new Set([
  'add', 'give', 'get', 'want', 'need', 'order', 'put', 'include', 'plus', 'bring',
  'pannunga', 'pannu', 'podu', 'podunga', 'kodu', 'kudunga', 'venum', 'vennum', 'veenum',
  'maadi', 'madi', 'kodi', 'beku', 'haaki', 'haku', 'karo', 'kardo', 'dedo', 'dijiye', 'chahiye', 'lao',
  'ऐड', 'एड', 'डालो', 'दो', 'दीजिए', 'चाहिए', 'लाओ', 'करो',
  'ஆட்', 'ஆட்', 'போடு', 'போடுங்க', 'கொடு', 'குடுங்க', 'வேணும்', 'வேண்டும்', 'பண்ணுங்க',
  'ಆಡ್', 'ಹಾಕಿ', 'ಕೊಡಿ', 'ಬೇಕು', 'ಮಾಡಿ',
]);

export const MORE = new Set([
  'more', 'another', 'extra', 'additional', 'aur', 'innoru', 'innum', 'inoru', 'innondu', 'inondu',
  'inna', 'innu', 'और', 'इक्स्ट्रा', 'இன்னொரு', 'இன்னும்', 'ಇನ್ನೊಂದು', 'ಇನ್ನು',
]);

export const CONJUNCTIONS = new Set([
  ',', 'and', 'also', 'then', 'with', 'aur', 'phir', 'mattu', 'matthu', 'mathu', 'appuram', 'aprom',
  'apram', 'piragu', 'और', 'फिर', 'மற்றும்', 'அப்புறம்', 'ಮತ್ತು', 'ಆಮೇಲೆ', 'अँड', 'அண்ட்', 'ಅಂಡ್',
]);

export const TOTAL = new Set([
  'total', 'totals', 'amount', 'kitna', 'kitne', 'kitni', 'evvalavu', 'evlo', 'evalo', 'yevlo',
  'eshtu', 'yeshtu', 'mottam', 'motham', 'kul',
  'टोटल', 'कितना', 'कितने', 'कुल', 'டோட்டல்', 'எவ்வளவு', 'எவ்ளோ', 'மொத்தம்', 'ಟೋಟಲ್', 'ಎಷ್ಟು', 'ಒಟ್ಟು',
]);

export const BILL = new Set(['bill', 'invoice', 'checkout', 'receipt', 'बिल', 'பில்', 'ಬಿಲ್']);

export const UNDO = new Set(['undo', 'अनडू', 'அன்டூ', 'ಅನ್ಡೂ']);

export const YES = new Set([
  'yes', 'yeah', 'yep', 'ya', 'yup', 'correct', 'right', 'ok', 'okay', 'confirm', 'sure', 'haan', 'han',
  'ha', 'ji', 'theek', 'thik', 'aama', 'aamaa', 'ama', 'aam', 'sari', 'seri', 'howdu', 'houdu', 'hoon',
  'haudu', 'sariyagide', 'हां', 'हाँ', 'जी', 'ठीक', 'ஆமா', 'ஆமாம்', 'சரி', 'ஓகே', 'ಹೌದು', 'ಸರಿ', 'ಓಕೆ',
]);

export const NO = new Set([
  'no', 'nope', 'nah', 'wrong', 'nahi', 'nahin', 'illa', 'illai', 'alla', 'illla', 'beda',
  'नहीं', 'नही', 'இல்லை', 'இல்ல', 'வேண்டாம்', 'ಇಲ್ಲ', 'ಅಲ್ಲ', 'ಬೇಡ',
]);

// Multi-word phrases detected before tokenising into clauses.
export const PHRASES = {
  newOrder: ['new order', 'next customer', 'next order', 'naya order', 'puthu order', 'pudhu order', 'hosa order',
    'नया ऑर्डर', 'புது ஆர்டர்', 'ಹೊಸ ಆರ್ಡರ್'],
  cancelOrder: ['start over', 'start again', 'clear order', 'clear the order', 'clear cart', 'clear the cart',
    'clear all', 'clear everything', 'reset order', 'reset the order', 'cancel everything', 'cancel all',
    'remove everything', 'remove all items', 'delete everything', 'empty the cart'],
  total: ['how much', 'what is the total', "what's the total", 'whats the total', 'kitna hua', 'evvalavu aachu',
    'eshtu aaytu'],
  read: ['read the order', 'read order', 'repeat the order', 'repeat order', 'order summary', 'what is in the order',
    "what's in the order", 'what did i order', 'current order'],
  undo: ['go back', 'undo that', 'undo last'],
  parcelWord: ['take away', 'to go', 'take home'],
  paidUpi: ['upi', 'gpay', 'g pay', 'google pay', 'phonepe', 'phone pe', 'paytm', 'scan pannitaanga', 'scan pannitanga',
    'scan ho gaya', 'scan aaytu', 'online payment', 'paid online', 'यूपीआई', 'யுபிஐ', 'ಯುಪಿಐ', 'ஜிபே', 'ಜಿಪೇ', 'जीपे'],
  paidCash: ['cash', 'paid cash', 'paid in cash', 'cash payment', 'cash kuduthaanga', 'cash diya', 'cash aachu',
    'kaash', 'नकद', 'कैश', 'கேஷ்', 'ಕ್ಯಾಶ್'],
  dineIn: ['dine in', 'eat here', 'not parcel', 'no parcel', 'remove parcel', 'cancel parcel', 'parcel venda', 'parcel beda', 'parcel nahi', 'parcel vendam'],
};

// Words safe to ignore when looking for unknown food words.
export const STOPWORDS = new Set([
  'the', 'a', 'an', 'of', 'please', 'pls', 'plz', 'it', 'its', 'is', 'to', 'for', 'me', 'us', 'i', 'we',
  'can', 'could', 'you', 'will', 'would', 'just', 'only', 'now', 'also', 'one', 'some', 'plate', 'plates',
  'cup', 'cups', 'glass', 'glasses', 'piece', 'pieces', 'pcs', 'set', 'sets', 'portion', 'portions', 'number',
  'nos', 'item', 'items', 'quantity', 'qty', 'all', 'that', 'this', 'there', 'here', 'from', 'in', 'on',
  'by', 'at', 'my', 'our', 'what', 'whats', 'what\'s', 'how', 'much', 'many', 'tell', 'let', 'have', 'has',
  'be', 'do', 'did', 'does', 'so', 'sir', 'madam', 'bro', 'anna', 'akka', 'bhaiya', 'boss', 'ji', 'thanks',
  'thank', 'generate', 'print', 'create', 'show', 'final', 'ready', 'banao', 'bana', 'banado', 'ready',
  'pannunga', 'kar', 'karo', 'kardo', 'de', 'dena', 'hai', 'he', 'ka', 'ki', 'ke', 'ko', 'se', 'ga', 'nga',
  'ah', 'um', 'uh', 'hmm', 'oh', 'ok', 'okay', 'and', 'then', 'with', 'customer', 'table', 'aachu', 'aaytu',
  'hua', 'ho', 'gaya', 'aagide', 'idhu', 'adhu', 'ithu', 'athu', 'yeh', 'woh', 'ye', 'wo', 'saar',
  'को', 'का', 'की', 'के', 'है', 'में', 'और', 'भी', 'प्लीज', 'प्लीज़', 'கொஞ்சம்', 'ப்ளீஸ்', 'ಪ್ಲೀಸ್', 'ಸ್ವಲ್ಪ',
  'it\'s', 'times', 'x', 'nos.', 'no.', 'ones',
]);

// Words that negate or cancel: "cancel the bill", "bill venda", "don't make the bill", "order beda".
export const NEGATE = new Set([
  ...REMOVE, 'dont', "don't", 'not', 'no', 'stop', 'void', 'scrap', 'discard', 'clear', 'reset', 'never',
  'mat', 'nahi', 'nahin', 'vendaam', 'vendam', 'venam', 'vena', 'beda', 'bedaa', 'illa', 'illai', 'cancelled',
  'नहीं', 'मत', 'रद्द', 'வேணாம்', 'வேண்டாம்', 'ரத்து', 'ಬೇಡ', 'ರದ್ದು',
]);

// Words that refer to the whole order rather than one item.
export const ORDER_WORDS = new Set(['order', 'orders', 'everything', 'cart', 'all', 'ऑर्डर', 'आर्डर', 'ஆர்டர்',
  'ಆರ್ಡರ್', 'sab', 'sabhi', 'ellam', 'ellame', 'ella', 'ellaa', 'எல்லாம்', 'ಎಲ್ಲಾ', 'सब']);

// Parcel / takeaway words, and phrases that switch back to dine-in.
export const PARCEL = new Set([
  'parcel', 'parcels', 'parsal', 'parsel', 'parcell', 'takeaway', 'pack', 'packed', 'packing', 'packet',
  'பார்சல்', 'பார்சல', 'पार्सल', 'पैक', 'ಪಾರ್ಸಲ್', 'ಪಾರ್ಸೆಲ್',
]);

export const ORDINALS = { first: 0, second: 1, '1st': 0, '2nd': 1, pehla: 0, pehle: 0, doosra: 1, dusra: 1,
  modhal: 0, mudhal: 0, rendavathu: 1, modalu: 0, eradane: 1 };

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
  'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
export const numberWord = (n) => (n >= 0 && n <= 20 ? ONES[n] : String(n));
