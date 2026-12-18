function normalise(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * The description worth showing to a shopper, or null.
 * Imported stock often carries filler such as "Snacks and extras from <store>.",
 * which only repeats the store name the page already shows beside "Sold by".
 */
export function productBlurb(description?: string | null, vendorName?: string | null) {
  const text = (description || "").trim();
  if (!text) return null;
  const store = vendorName ? normalise(vendorName) : "";
  if (store) {
    // Size ranges in brackets, as in "Cold drink from <store> (400ml-440ml range).", are filler too.
    // So is a trailing "18+ only.": the page already marks liquor as 18+.
    const plain = normalise(
      text.replace(/\([^)]*\)/g, " ").replace(/\b18\s*\+?\s*only\.?\s*$/i, " "),
    );
    if (plain === store) return null;
    // A short sentence that only says what kind of item it is and who sells it.
    if (plain.endsWith(`from ${store}`) && plain.split(" ").length <= store.split(" ").length + 6) {
      return null;
    }
  }
  return text;
}
