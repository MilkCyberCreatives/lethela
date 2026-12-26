import { expandToken, tokenize } from "@/lib/search-match";

// Matches from the start of a word, so "ice" does not bring up every juice.
const hasWord = (text: string, word: string) => ` ${text}`.includes(` ${word}`);
const squash = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "");

const tokenizeAll = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Finds items in one store: every word typed must match the name or description. */
export function filterStoreItems<T extends { name: string; description?: string | null }>(
  items: readonly T[],
  query: string,
): T[] {
  const typed = query.trim();
  if (squash(typed).length < 2) return [...items];
  const words = tokenize(typed);
  const whole = squash(typed);
  return items.filter((item) => {
    const text = tokenizeAll(`${item.name} ${item.description ?? ""}`);
    // "redbull" finds "Red Bull", and "1.25l" finds "1.25 L".
    if (whole.length >= 4 && squash(item.name).includes(whole)) return true;
    return (
      words.length > 0 &&
      words.every((word) => expandToken(word).some((term) => hasWord(text, tokenizeAll(term))))
    );
  });
}
