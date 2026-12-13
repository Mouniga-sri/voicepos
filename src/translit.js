// Romanise Tamil, Kannada and Devanagari (Hindi) text so that every spelling of a dish —
// "சோலை பட்டூரி", "ಚೋಲೆ ಬಟೂರೆ", "छोले भटूरे", "chole bhature" — can be compared by sound.
// This is a matching aid, not a scholarly transliteration.

const SCRIPTS = [
  { // Devanagari
    virama: '्',
    consonants: { 'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh',
      'ञ': 'n', 'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh',
      'न': 'n', 'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'ळ': 'l',
      'व': 'v', 'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h', 'क़': 'q', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'ड़': 'r',
      'ढ़': 'rh', 'फ़': 'f', 'य़': 'y' },
    vowels: { 'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ii', 'उ': 'u', 'ऊ': 'uu', 'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai',
      'ओ': 'o', 'औ': 'au', 'ऑ': 'o', 'ऍ': 'e' },
    signs: { 'ा': 'aa', 'ि': 'i', 'ी': 'ii', 'ु': 'u', 'ू': 'uu', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o',
      'ौ': 'au', 'ॉ': 'o', 'ॅ': 'e' },
    marks: { 'ं': 'n', 'ँ': 'n', 'ः': 'h', '़': '' },
  },
  { // Kannada
    virama: '್',
    consonants: { 'ಕ': 'k', 'ಖ': 'kh', 'ಗ': 'g', 'ಘ': 'gh', 'ಙ': 'n', 'ಚ': 'ch', 'ಛ': 'chh', 'ಜ': 'j', 'ಝ': 'jh',
      'ಞ': 'n', 'ಟ': 't', 'ಠ': 'th', 'ಡ': 'd', 'ಢ': 'dh', 'ಣ': 'n', 'ತ': 't', 'ಥ': 'th', 'ದ': 'd', 'ಧ': 'dh',
      'ನ': 'n', 'ಪ': 'p', 'ಫ': 'ph', 'ಬ': 'b', 'ಭ': 'bh', 'ಮ': 'm', 'ಯ': 'y', 'ರ': 'r', 'ಱ': 'r', 'ಲ': 'l',
      'ಳ': 'l', 'ೞ': 'l', 'ವ': 'v', 'ಶ': 'sh', 'ಷ': 'sh', 'ಸ': 's', 'ಹ': 'h' },
    vowels: { 'ಅ': 'a', 'ಆ': 'aa', 'ಇ': 'i', 'ಈ': 'ii', 'ಉ': 'u', 'ಊ': 'uu', 'ಋ': 'ri', 'ಎ': 'e', 'ಏ': 'ee',
      'ಐ': 'ai', 'ಒ': 'o', 'ಓ': 'oo', 'ಔ': 'au' },
    signs: { 'ಾ': 'aa', 'ಿ': 'i', 'ೀ': 'ii', 'ು': 'u', 'ೂ': 'uu', 'ೃ': 'ri', 'ೆ': 'e', 'ೇ': 'ee', 'ೈ': 'ai',
      'ೊ': 'o', 'ೋ': 'oo', 'ೌ': 'au' },
    marks: { 'ಂ': 'n', 'ಃ': 'h', '಼': '' },
  },
  { // Tamil
    virama: '்',
    consonants: { 'க': 'k', 'ங': 'n', 'ச': 'ch', 'ஞ': 'n', 'ட': 't', 'ண': 'n', 'த': 't', 'ந': 'n', 'ப': 'p',
      'ம': 'm', 'ய': 'y', 'ர': 'r', 'ல': 'l', 'வ': 'v', 'ழ': 'l', 'ள': 'l', 'ற': 'r', 'ன': 'n', 'ஜ': 'j',
      'ஷ': 'sh', 'ஸ': 's', 'ஹ': 'h', 'ஶ': 'sh' },
    vowels: { 'அ': 'a', 'ஆ': 'aa', 'இ': 'i', 'ஈ': 'ii', 'உ': 'u', 'ஊ': 'uu', 'எ': 'e', 'ஏ': 'ee', 'ஐ': 'ai',
      'ஒ': 'o', 'ஓ': 'oo', 'ஔ': 'au' },
    signs: { 'ா': 'aa', 'ி': 'i', 'ீ': 'ii', 'ு': 'u', 'ூ': 'uu', 'ெ': 'e', 'ே': 'ee', 'ை': 'ai', 'ொ': 'o',
      'ோ': 'oo', 'ௌ': 'au' },
    marks: { 'ஃ': '', 'ௗ': '' }, // aytham before ப marks "f" — "f" and "p" share a sound key anyway
  },
];

const consonant = new Map(), vowel = new Map(), sign = new Map(), mark = new Map(), viramas = new Set();
for (const s of SCRIPTS) {
  viramas.add(s.virama);
  for (const [k, v] of Object.entries(s.consonants)) consonant.set(k, v);
  for (const [k, v] of Object.entries(s.vowels)) vowel.set(k, v);
  for (const [k, v] of Object.entries(s.signs)) sign.set(k, v);
  for (const [k, v] of Object.entries(s.marks)) mark.set(k, v);
}

export const hasIndic = (s) => /[ऀ-ॿ஀-௿ಀ-೿]/.test(s);

export function romanize(text) {
  const chars = [...String(text).normalize('NFC')];
  let out = '';
  for (let i = 0; i < chars.length; i++) {
    let c = chars[i];
    // Devanagari nukta forms may arrive decomposed (ज + ़)
    if (chars[i + 1] === '़' && consonant.has(c + '़')) { c += '़'; i++; }
    if (consonant.has(c)) {
      out += consonant.get(c);
      const next = chars[i + 1];
      if (viramas.has(next)) i++;
      else if (sign.has(next)) { out += sign.get(next); i++; }
      else out += /[ऀ-ॿ]/.test(c) ? SCHWA : 'a'; // Hindi often drops this "a" (see below)
    } else if (vowel.has(c)) out += vowel.get(c);
    else if (sign.has(c)) out += sign.get(c);
    else if (mark.has(c)) out += mark.get(c);
    else if (viramas.has(c)) continue;
    else out += c;
  }
  return out.includes(SCHWA) ? dropSchwa(out) : out;
}

// Hindi is written with an "a" after every consonant but often not spoken: इडली is "idli", not "idali";
// चिकन is "chikan", not "chikana". Drop it at the end of a word and between a vowel and a consonant
// that has its own vowel (the usual Hindi schwa-deletion rule); keep it everywhere else.
const SCHWA = '\u0001';
const V = `aeiou${SCHWA}`;
function dropSchwa(s) {
  return s.split(/(\s+)/).map((w) => {
    if (!w.includes(SCHWA)) return w;
    w = w.replace(new RegExp(`(?<=[${V}][^${V}]+)${SCHWA}(?=[^${V}]+[aeiou])`, 'g'), '');
    w = w.replace(new RegExp(`(?<=[${V}][^${V}]*)${SCHWA}$`), '');
    return w.replaceAll(SCHWA, 'a');
  }).join('');
}
