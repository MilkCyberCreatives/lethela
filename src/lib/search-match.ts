// Pure matching helpers for search: words, synonyms and typo tolerance. Kept free of database
// code so they can be tested on their own.

export const SEARCH_SYNONYMS: Record<string, string[]> = {
  burger: ["burgers", "cheeseburger"],
  burgers: ["burger", "cheeseburger"],
  chips: ["fries", "slap", "masala", "simba", "doritos", "lays", "nik naks"],
  fries: ["chips"],
  chicken: ["wings", "strips", "peri", "bucket"],
  groceries: ["grocery", "bread", "milk", "eggs", "essentials", "spaza", "maize", "rice"],
  grocery: ["groceries", "bread", "milk", "eggs", "essentials", "spaza", "maize", "rice"],
  kota: ["sphatlo", "bunny", "quarter"],
  sphatlo: ["kota", "bunny", "quarter"],
  braai: ["chisa", "nyama", "wors", "boerewors"],
  breakfast: ["vetkoek", "coffee", "egg"],
  mogodu: ["tripe", "pap"],
  spaza: ["groceries", "bread", "milk", "airtime", "toiletries", "essentials"],
  supermarket: ["grocery", "groceries", "bread", "milk", "maize", "rice"],
  township: ["kasi", "spaza", "kota", "local"],
  kasi: ["township", "kota", "spaza", "local"],
  restaurant: ["takeaway", "food", "franchise"],
  franchise: ["restaurant", "takeaway", "brand"],
  food: ["kota", "chicken", "burger", "braai", "mogodu", "takeaway"],
  fastfood: ["kota", "chicken", "burger", "chips", "takeaway"],
  braids: ["hair", "beauty", "wig"],
  hair: ["beauty", "braids", "wig", "salon"],
  cellphone: ["phone", "charger", "electronics", "accessories"],
  phone: ["cellphone", "charger", "electronics", "accessories"],
  building: ["hardware", "paint", "tools", "plumbing"],
  stationery: ["school", "books", "pens", "printing"],
  veggies: ["vegetables", "produce", "fruit"],
  amagwinya: ["magwinya", "vetkoek", "bakery", "breakfast"],
  sphatlho: ["kota", "sphatlo", "quarter"],
};

// Words shoppers use for drinks and snacks that do not appear in product names.
const DRINK_SYNONYMS: Record<string, string[]> = {
  coke: ["coca cola", "coca-cola", "cola"],
  cola: ["coke", "coca cola"],
  coca: ["coke", "cola"],
  redbull: ["red bull"],
  energy: ["red bull", "monster", "power play", "reload"],
  cooldrink: ["coca cola", "fanta", "sprite", "stoney", "soda", "cola"],
  colddrink: ["coca cola", "fanta", "sprite", "stoney", "soda", "cola"],
  softdrink: ["coca cola", "fanta", "sprite", "stoney", "soda", "cola"],
  mixer: ["tonic", "soda", "ginger", "lemonade", "dry lemon", "cola", "schweppes"],
  mixers: ["tonic", "soda", "ginger", "lemonade", "dry lemon", "cola", "schweppes"],
  spirits: ["whisky", "vodka", "gin", "brandy", "rum", "cognac", "liqueur"],
  spirit: ["whisky", "vodka", "gin", "brandy", "rum", "cognac", "liqueur"],
  whiskey: ["whisky"],
  whisky: ["whiskey"],
  beers: ["beer"],
  ciders: ["cider"],
  cooler: ["spirit cooler"],
  coolers: ["spirit cooler", "cooler"],
  case: ["case of"],
  crate: ["case of"],
  six: ["6-pack"],
  sixpack: ["6-pack"],
  ice: ["ice bag", "ice 2kg"],
  snacks: ["chips", "simba", "doritos", "lays"],
  snack: ["chips", "simba", "doritos", "lays"],
  crisps: ["chips"],
};

export function tokenize(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 12);
}

export function expandToken(token: string) {
  const terms = new Set([token]);
  for (const synonym of SEARCH_SYNONYMS[token] ?? []) terms.add(synonym);
  for (const synonym of DRINK_SYNONYMS[token] ?? []) terms.add(synonym);
  if (token.endsWith("ies") && token.length > 4) terms.add(`${token.slice(0, -3)}y`);
  if (token.endsWith("es") && token.length > 3) terms.add(token.slice(0, -2));
  if (token.endsWith("s") && token.length > 3) terms.add(token.slice(0, -1));
  if (token === "grocery") terms.add("groceries");
  if (token === "groceries") terms.add("grocery");
  return Array.from(terms);
}

/** Edit distance (a swap of two neighbouring letters counts as one), capped just above `max`. */
export function editDistance(a: string, b: string, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let older: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        value = Math.min(value, older[j - 2] + 1);
      }
      current[j] = value;
      rowMin = Math.min(rowMin, value);
    }
    if (rowMin > max) return max + 1;
    older = previous;
    previous = current;
  }
  return Math.min(previous[b.length], max + 1);
}

function allowedTypos(term: string) {
  if (term.length >= 8) return 2;
  if (term.length >= 5) return 1;
  return 0;
}

/** True when a word of the text is the term with a typo or two ("castel" for "castle"). */
function fuzzyWordMatch(term: string, words: string[]) {
  const max = allowedTypos(term);
  if (!max || /\d/.test(term)) return false;
  return words.some(
    (word) =>
      // People rarely get the first letter wrong; this keeps "chips" from finding "ships".
      word[0] === term[0] &&
      word.length >= 3 &&
      (editDistance(term, word, max) <= max ||
        // A typo in the start of a longer word: "smirnof" for "smirnoff".
        (term.length >= 6 &&
          word.length > term.length &&
          editDistance(term, word.slice(0, term.length), 1) <= 1)),
  );
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function lexicalScore(tokens: string[], text: string) {
  if (!tokens.length) return 0;
  const lower = text
    .toLowerCase()
    .replace(/[-`'’]/g, " ")
    .replace(/\s+/g, " ");
  const words = tokenize(text.toLowerCase().replace(/[-`'’]/g, ""))
    .concat(tokenize(lower))
    .filter((word) => word.length >= 3);
  let score = 0;
  let matched = 0;
  for (const token of tokens) {
    const tokenScore = expandToken(token).reduce((best, term) => {
      if (lower === term) return Math.max(best, 1.2);
      // A whole word scores higher than the start of one: "gin" finds Gin before Ginger Ale.
      if (new RegExp(`^${escapeRegExp(term)}\\b`).test(lower)) return Math.max(best, 1);
      if (new RegExp(`\\b${escapeRegExp(term)}\\b`).test(lower)) return Math.max(best, 0.8);
      if (lower.startsWith(term)) return Math.max(best, 0.6);
      if (lower.includes(` ${term}`)) return Math.max(best, 0.5);
      if (lower.includes(term)) return Math.max(best, 0.35);
      return best;
    }, 0);
    const fuzzy = tokenScore === 0 && fuzzyWordMatch(token, words) ? 0.4 : 0;
    if (tokenScore || fuzzy) matched += 1;
    score += tokenScore || fuzzy;
  }
  // Every word of the search should match something; a partial match ranks far lower.
  if (matched < tokens.length) score *= 0.3;
  return score / tokens.length;
}
