// Picks the drinks and snacks to suggest next to a cart, so customers are reminded to add a
// cold drink, a mixer, ice or a snack before they pay.

const NOT_FOR_SALE_ALONE = /\b(cup|cups|straw|straws|bag only|deposit)\b/i;
const MIXER =
  /coke|coca|cola|fanta|sprite|tonic|dry lemon|lemonade|ginger|stoney|soda|schweppes|appletiser|\bice\b|red bull|power play|monster|burn\b|water/i;
const DRINK =
  /coke|coca|cola|fanta|sprite|tonic|dry lemon|lemonade|ginger|stoney|soda|schweppes|appletiser|red bull|power play|monster|burn\b|powerade|energy|water|valpre|juice|liqui|spar-?letta|twist|cooler/i;
const SNACK =
  /simba|doritos|lays|chips|nik ?naks|fritos|biltong|peanuts|nuts|crisps|chocolate|sweets|biscuit|popcorn/i;

export type SuggestionKind = "mixer" | "drink" | "snack";

export function suggestionKind(name: string): SuggestionKind | null {
  if (NOT_FOR_SALE_ALONE.test(name)) return null;
  if (SNACK.test(name)) return "snack";
  if (MIXER.test(name)) return "mixer";
  if (DRINK.test(name)) return "drink";
  return null;
}

type Candidate = { id: string; name: string; image?: string | null };

/**
 * Orders the store's drinks and snacks for this cart: with liquor in the cart, mixers and ice
 * come first; otherwise cold drinks and snacks take turns. Items already in the cart are left out.
 */
export function pickSuggestions<T extends Candidate>(
  candidates: T[],
  opts: { exclude: Set<string>; cartHasAlcohol: boolean; limit?: number },
): T[] {
  const limit = opts.limit ?? 8;
  const pool = candidates.filter((item) => !opts.exclude.has(item.id));
  const withPhotoFirst = (list: T[]) =>
    [...list].sort((a, b) => Number(Boolean(b.image)) - Number(Boolean(a.image)));
  const byKind = (kinds: SuggestionKind[]) =>
    withPhotoFirst(pool.filter((item) => kinds.includes(suggestionKind(item.name)!)));

  const first = opts.cartHasAlcohol ? byKind(["mixer"]) : byKind(["mixer", "drink"]);
  const second = opts.cartHasAlcohol ? byKind(["snack", "drink"]) : byKind(["snack"]);
  const picked: T[] = [];
  const seen = new Set<string>();
  for (let i = 0; picked.length < limit && (i < first.length || i < second.length); i += 1) {
    for (const item of [first[i], second[i]]) {
      if (item && !seen.has(item.id) && picked.length < limit) {
        seen.add(item.id);
        picked.push(item);
      }
    }
  }
  return picked;
}
