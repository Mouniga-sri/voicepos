// Built-in food vocabulary, so an owner only types the dish name in English and New Bill still
// understands it in Tamil, Kannada and Hindi. Native-script spellings don't need listing here: the
// matcher romanises them and compares by sound. Only genuinely different words are listed.

// English word in a dish name → what people say instead (Tamil, Kannada, Hindi; romanised and native).
// A word here is only used when it matches a dish exactly, and never replaces a word that is itself
// on the menu. Leave out words that sound like other dishes or common words.
export const FOOD_WORDS = {
  coffee: ['kaapi', 'kapi', 'kofi', 'காபி', 'ಕಾಫಿ', 'कॉफी'],
  tea: ['chai', 'chaya', 'chaha', 'டீ', 'ಟೀ', 'चाय'],
  chai: ['tea', 'டீ', 'ಟೀ'],
  milk: ['paal', 'haalu', 'doodh', 'பால்', 'ಹಾಲು', 'दूध'],
  curd: ['thayir', 'thayiru', 'mosaru', 'dahi', 'தயிர்', 'ಮೊಸರು', 'दही', 'கர்ட்', 'ಕರ್ಡ್', 'कर्ड'],
  rice: ['sadam', 'saadam', 'sadham', 'anna', 'chawal', 'சாதம்', 'ಅನ್ನ', 'चावल', 'ரைஸ்', 'ರೈಸ್', 'राइस'],
  lemon: ['elumichai', 'nimbe', 'nimbu', 'எலுமிச்சை', 'ನಿಂಬೆ', 'नींबू'],
  onion: ['vengayam', 'vengaya', 'eerulli', 'pyaz', 'pyaaz', 'வெங்காயம்', 'ಈರುಳ್ಳಿ', 'प्याज'],
  tomato: ['thakkali', 'takkali', 'tamatar', 'தக்காளி', 'ಟೊಮೆಟೊ', 'टमाटर'],
  ghee: ['nei', 'tuppa', 'நெய்', 'ತುಪ್ಪ', 'घी'],
  butter: ['vennai', 'benne', 'makhan', 'makkhan', 'வெண்ணெய்', 'ಬೆಣ್ಣೆ', 'मक्खन'],
  buttermilk: ['mor', 'majjige', 'chaas', 'chaach', 'மோர்', 'ಮಜ್ಜಿಗೆ', 'छाछ'],
  egg: ['muttai', 'motte', 'anda', 'முட்டை', 'ಮೊಟ್ಟೆ', 'अंडा'],
  chicken: ['kozhi', 'koli', 'murgh', 'murg', 'கோழி', 'ಕೋಳಿ', 'मुर्ग'],
  fish: ['meen', 'meenu', 'மீன்', 'ಮೀನು'], // not "machli": it sounds like "masala"
  potato: ['urulai', 'aloo', 'alu', 'urulaikizhangu', 'உருளை', 'ಆಲೂಗಡ್ಡೆ', 'आलू'],
  water: ['thanni', 'neeru', 'தண்ணீர்', 'ನೀರು'], // not "paani": it sounds like "paan"
  meals: ['oota', 'ಊಟ'], // not "saapadu" (sounds like chapati) or "thali" (sounds like dal)
  plain: ['sada', 'saada', 'sadha', 'சாதா', 'ಸಾದಾ', 'सादा'],
  sweet: ['meetha', 'meethi', 'मीठा', 'मीठी'],
  vegetable: ['sabzi', 'kaikari', 'tarkari', 'सब्ज़ी'],
};

// Whole dish names that are said as a different word altogether.
export const DISH_NAMES = {
  'curd rice': ['mosaranna', 'ಮೊಸರನ್ನ', 'thayir sadam', 'dahi chawal'],
  'lemon rice': ['chitranna', 'ಚಿತ್ರಾನ್ನ', 'elumichai sadam', 'nimbu chawal'],
  'medu vada': ['uddina vade', 'ಉದ್ದಿನ ವಡೆ', 'ulundu vadai', 'உளுந்து வடை'],
  'kuzhi paniyaram': ['guliyappa', 'ಗುಳಿಯಪ್ಪ', 'paddu', 'ಪಡ್ಡು'],
  'bisi bele bath': ['bisibelebath', 'ಬಿಸಿಬೇಳೆಬಾತ್', 'sambar sadam', 'சாம்பார் சாதம்'],
  'chapati': ['roti', 'phulka', 'चपाती', 'रोटी'],
};

// Words too general to stand for one dish on their own ("one special" or "one hot" means nothing).
export const GENERIC = new Set([
  'special', 'spl', 'fresh', 'sweet', 'hot', 'cold', 'small', 'big', 'large', 'medium', 'regular', 'full', 'half',
  'mini', 'jumbo', 'extra', 'single', 'double', 'combo', 'plate', 'with', 'and', 'of', 'the', 'style',
  'house', 'classic', 'royal', 'family', 'pack', 'piece', 'pieces', 'cup', 'glass', 'bowl',
]);
