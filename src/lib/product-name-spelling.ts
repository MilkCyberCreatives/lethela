// Built-in spelling fix for product and menu names. No outside service: it checks each word
// against the word list in product-words.ts, so it costs nothing and works offline.
//
// - A word that is not in the list and is close to exactly one listed word (same first letter,
//   one letter off, or two for long words) is replaced with it: "Rasberry" becomes "Raspberry".
// - Till-slip short forms are written out: "SWT" becomes "Sweet".
// - A name typed all in capitals is put in normal case: "500ML CASTLE LAGER" becomes
//   "500ml Castle Lager". Short forms such as KWV stay in capitals.
// - Words it does not know and cannot match are left exactly as typed.
import {
  ABBREVIATIONS,
  KEEP_UPPERCASE,
  KNOWN_MISSPELLINGS,
  PRODUCT_WORDS,
} from "@/lib/product-words";

export type SpellingFix = { from: string; to: string };
export type TidiedName = { name: string; fixes: SpellingFix[]; changed: boolean };

/** Edit distance with adjacent swaps counted as one change, stopping early past `max`. */
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows: number[][] = [];
  for (let i = 0; i <= a.length; i += 1) {
    rows[i] = [i];
    for (let j = 1; j <= b.length; j += 1) rows[i][j] = i === 0 ? j : 0;
  }
  for (let i = 1; i <= a.length; i += 1) {
    let best = Infinity;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        value = Math.min(value, rows[i - 2][j - 2] + 1);
      }
      rows[i][j] = value;
      best = Math.min(best, value);
    }
    if (best > max) return max + 1;
  }
  return rows[a.length][b.length];
}

const WORDS_BY_FIRST_LETTER = new Map<string, string[]>();
for (const word of PRODUCT_WORDS) {
  const list = WORDS_BY_FIRST_LETTER.get(word[0]) ?? [];
  list.push(word);
  WORDS_BY_FIRST_LETTER.set(word[0], list);
}

/** The one listed word this looks like a misspelling of, or null when unsure. */
export function suggestWord(word: string): string | null {
  const lower = word.toLowerCase();
  if (lower.length < 4 || !/^[a-z]+$/.test(lower) || PRODUCT_WORDS.has(lower)) return null;
  const max = lower.length >= 8 ? 2 : 1;
  let bestDistance = max + 1;
  let matches: string[] = [];
  for (const candidate of WORDS_BY_FIRST_LETTER.get(lower[0]) ?? []) {
    if (candidate.length < 4 || isRiskyChange(lower, candidate)) continue;
    const distance = editDistance(lower, candidate, max);
    if (distance < bestDistance) {
      bestDistance = distance;
      matches = [candidate];
    } else if (distance === bestDistance && distance <= max) {
      matches.push(candidate);
    }
  }
  return bestDistance <= max && matches.length === 1 ? matches[0] : null;
}

// Changes that too often turn one real word into another, so they are never made on a guess:
// adding or dropping an ending ("Crisp" / "Crisps", "Creamy" / "Cream"), and swapping one letter
// in a short word ("Storm" / "Stork", "Mint" / "Mini"). Typing slips in short words are usually a
// missing or doubled letter, which is still fixed.
function isRiskyChange(word: string, candidate: string) {
  const [shorter, longer] = word.length <= candidate.length ? [word, candidate] : [candidate, word];
  if (
    longer.startsWith(shorter) &&
    ["s", "es", "y", "ies", "d", "ed"].includes(longer.slice(shorter.length))
  ) {
    return true;
  }
  return word.length === candidate.length && word.length < 6;
}

function capitalise(word: string) {
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

/** Give the replacement the same capitals as the word it replaces. */
function matchCase(original: string, replacement: string) {
  if (original === original.toUpperCase()) return replacement.toUpperCase();
  if (original[0] === original[0].toUpperCase()) return capitalise(replacement);
  return replacement.toLowerCase();
}

const UNIT = /^(\d+(?:[.,]\d+)?)(ml|l|lt|ltr|kg|g|gr|s|pk|x)$/i;

function tidyUnit(token: string) {
  const match = token.match(UNIT);
  if (!match) return null;
  const unit = match[2].toLowerCase();
  if (unit === "l" || unit === "lt" || unit === "ltr") return `${match[1]}L`;
  if (unit === "gr") return `${match[1]}g`;
  return `${match[1]}${unit}`;
}

function isShouting(name: string) {
  const letters = name.replace(/[^A-Za-z]/g, "");
  if (letters.length < 4) return false;
  const upper = letters.replace(/[^A-Z]/g, "").length;
  return upper / letters.length >= 0.8;
}

export function tidyProductName(raw: string): TidiedName {
  const original = String(raw ?? "");
  const collapsed = original.replace(/\s+/g, " ").trim();
  const shouting = isShouting(collapsed);
  const fixes: SpellingFix[] = [];

  const tokens = collapsed.split(" ").map((token) => {
    const unit = tidyUnit(token);
    if (unit) return unit;

    const match = token.match(/^([^A-Za-z]*)([A-Za-z][A-Za-z']*)([^A-Za-z]*)$/);
    if (!match) return token;
    const [, before, word, after] = match;
    const key = word.toLowerCase().replace(/'/g, "");

    // Joined to a number ("4TH", "12YRS"): leave the word, only lower its capitals.
    if (/\d$/.test(before)) return shouting ? `${before}${word.toLowerCase()}${after}` : token;

    let replacement: string | null =
      KNOWN_MISSPELLINGS[key] ?? ABBREVIATIONS[key] ?? suggestWord(key);
    if (replacement === key) replacement = null;

    let out = word;
    if (replacement) {
      out = shouting ? replacement : matchCase(word, replacement);
      fixes.push({ from: word, to: shouting ? capitalise(replacement) : out });
    }
    if (shouting) {
      const outKey = out.toLowerCase().replace(/'/g, "");
      out = KEEP_UPPERCASE.has(outKey) ? out.toUpperCase() : capitalise(out);
    }
    return `${before}${out}${after}`;
  });

  const name = tokens.join(" ");
  return { name, fixes, changed: name !== original };
}

/** A short note for the store, e.g. `Fixed spelling: Rasberry → Raspberry.` */
export function describeSpellingFixes(fixes: SpellingFix[]) {
  if (!fixes.length) return "";
  return `Fixed spelling: ${fixes.map((fix) => `${fix.from} → ${fix.to}`).join(", ")}.`;
}
