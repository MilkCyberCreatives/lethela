// Plain facts about a product, read only from its own name and price, so customers know exactly
// what they are buying (one bottle or a case, its size, bottle or can). Nothing is guessed: a
// fact that is not in the name is left out.

export type ProductFacts = {
  /** "660ml", "1.25L", "120g". */
  size: string | null;
  /** "can", "bottle", "non-returnable bottle", "returnable bottle", "plastic bottle". */
  container: string | null;
  /** Items in a pack or case; null for a single item. */
  packCount: number | null;
  /** Price of one item in a pack or case. */
  perItemCents: number | null;
  /** "Cider", "Beer", "Whisky", "Soft drink", "Snack"... */
  kind: string | null;
  isCombo: boolean;
  /** One line for cards: "12 × 660ml non-returnable bottles · R19.17 each" or "Single 750ml bottle". */
  summary: string | null;
};

// Liquor and other items are told apart first, so "Red Bull" is never read as red wine and
// "Ginger Beer" never as beer.
const LIQUOR_KINDS: Array<[RegExp, string]> = [
  // Ready-mixed drinks first, so "MxD Vodka Guarana" or "Smirnoff Berry Twist" is not read as a
  // bottle of vodka.
  [
    /m ?x ?d\b|b ?& ?t\b|guarana|twist|smirnoff (ice|storm|spin|crush|berry|pine)|spritzer|cooler|& ?(tonic|cola|lemonade|soda)/i,
    "Spirit cooler",
  ],
  [/cognac|hennessy|martell|remy|bisquit|honor vs/i, "Cognac"],
  [
    /whisk|bells|j ?& ?b\b|jameson|johnnie|chivas|glen|ballantine|haig|harrier|grant|black & white|three ?ships?|monkey shoulder|jack daniel/i,
    "Whisky",
  ],
  [
    /\bvodka|absolut|smirnoff (?!ice|storm|spin|crush|berry|pine)|ciroc|skyy|russian bear|durkov|nostrovia|red square vodka/i,
    "Vodka",
  ],
  [/\bgin\b(?! ?&| and)|gordon'?s|strettons|beefeater|bickens/i, "Gin"],
  [/\brum\b|captain morgan(?! spiced rum & cola)/i, "Rum"],
  [/brandy|klipdrift(?! ?&)|richelieu|viceroy|old buck(?! gin)|wellington/i, "Brandy"],
  [/shooter|\bbug\b/i, "Shooter"],
  [/amarula|liqueur|jager|cape velvet|wild africa|firewater|mokador/i, "Liqueur"],
  [/cider|strong ?bow|hunter|savanna|redds|bernini|brutal fruit|flying fish|ff dry/i, "Cider"],
  [
    /& ?(dry lemon|lemon|cola|tonic|grapefruit|pine|cranberry|mint|soda|ginger)|cooler|spritzer|punch|daiquiri|mojito|pina colada|cosmopolitan|martini|chillers|bahama|b&t|m ?x ?d|esprit|kix|detroit|extreme|smirnoff (ice|storm|spin|crush)|red square (?!vodka)|sparkling cocktail/i,
    "Spirit cooler",
  ],
  [
    /wine|red\b|white\b|ros[eé]|rosato|blanc|harvest|merlot|cabernet|shiraz|pinotage|chardonnay|sauvignon|tassenberg|drostdy|nederburg|autumn harvest|4th street|cape style|rain ?dance|robertson|\br ?w\b|chateau|j \. c \. le roux|sparkling wine|secco|kanonkop|rupert|wolftrap|fat bastard|multana|old brown|paarl perle|saint|sain /i,
    "Wine",
  ],
  [
    /lager|beer|pilsner|stout|draught|castle|black label|hansa|lion|heineken|amstel|corona|stella|windhoek|miller|carling|sol\b|guinness|striped horse|radler/i,
    "Beer",
  ],
];
const OTHER_KINDS: Array<[RegExp, string]> = [
  [/red bull|monster|power play|burn|energy|reload/i, "Energy drink"],
  [/water|valpre/i, "Water"],
  [/powerade/i, "Sports drink"],
  [
    /coke|coca|cola|fanta|sprite|stoney|ginger|tonic|lemonade|dry lemon|schweppes|appletiser|spar-?letta|twist|soda/i,
    "Soft drink",
  ],
  [/juice|liqui ?fruit/i, "Juice"],
  [/milk/i, "Milk"],
  [/simba|doritos|lays|chips|nik ?naks|crisps/i, "Snack"],
  [/\bice\b/i, "Ice"],
];

// Things that are not food or drink: no bottle, can or "single" wording for these.
const ACCESSORY = /\b(cups?|straws?|bucket|glass(es)?|lighter|serviettes?|plates?)\b/i;

const BOTTLED = new Set([
  "Cognac",
  "Whisky",
  "Vodka",
  "Gin",
  "Rum",
  "Brandy",
  "Liqueur",
  "Shooter",
]);

function sizeOf(name: string) {
  const match = name.match(/(\d+(?:[.,]\d+)?)\s*(ml|l|lt|litre|liter|g|kg)\b/i);
  if (!match) return null;
  const amount = match[1].replace(",", ".");
  const unit = match[2].toLowerCase();
  if (unit === "ml") return `${amount}ml`;
  if (unit === "g") return `${amount}g`;
  if (unit === "kg") return `${amount}kg`;
  return `${amount}L`;
}

function packOf(name: string) {
  const patterns = [
    /case of (\d+)/i,
    /(\d+)\s*-\s*pack/i,
    /(\d+)\s*pack\b/i,
    /pack of (\d+)/i,
    /\b(\d+)\s*[x×*]\s*\d/i,
    /^(\d+)\s*[x×]\s/i,
  ];
  for (const pattern of patterns) {
    const match = name.match(pattern);
    const count = match ? Number(match[1]) : NaN;
    if (Number.isInteger(count) && count >= 2 && count <= 48) return count;
  }
  return null;
}

function containerOf(name: string) {
  const n = name.toLowerCase();
  if (/\bcans?\b|\d\s*ml\s*can/.test(n)) return "can";
  if (/\bnrb\b|non[- ]?returnable/.test(n)) return "non-returnable bottle";
  if (/\brb\b|returnable/.test(n)) return "returnable bottle";
  if (/\bpet\b|plastic/.test(n)) return "plastic bottle";
  if (/\bbag\b/.test(n)) return "bag";
  return null;
}

export function productFacts(input: {
  name: string;
  priceCents?: number | null;
  isAlcohol?: boolean | null;
}): ProductFacts {
  const name = String(input.name || "");
  const size = sizeOf(name);
  const packCount = packOf(name);
  const accessory = ACCESSORY.test(name);
  const container = accessory ? null : containerOf(name);
  const liquorKind = input.isAlcohol
    ? LIQUOR_KINDS.find(([pattern]) => pattern.test(name))?.[1]
    : undefined;
  const kind = accessory
    ? "Accessory"
    : (liquorKind ?? OTHER_KINDS.find(([pattern]) => pattern.test(name))?.[1] ?? null);
  const isCombo = /\bcombo\b/i.test(name);
  const price = Number(input.priceCents);
  const perItemCents =
    packCount && Number.isFinite(price) && price > 0 ? Math.round(price / packCount) : null;

  // When the name does not say, only spirits and wine are safely "bottles"; a 440ml cooler or
  // soft drink could be a can, so its container is left out.
  const unit =
    container ??
    (kind && BOTTLED.has(kind) && size ? "bottle" : kind === "Snack" && size ? "packet" : null);

  let summary: string | null = null;
  if (packCount) {
    const what = [size, unit ? `${unit}s` : size ? "" : "items"].filter(Boolean).join(" ");
    const each = perItemCents ? ` · R${(perItemCents / 100).toFixed(2)} each` : "";
    summary = `${packCount} × ${what}${each}`;
  } else if (isCombo) {
    summary = "Combo deal";
  } else if (size && unit) {
    summary = `Single ${size} ${unit}`;
  } else if (size && !accessory) {
    summary = `Single ${size}`;
  }

  return { size, container: unit, packCount, perItemCents, kind, isCombo, summary };
}

export type FactRow = { label: string; value: string };

function capitalise(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Rows for the "What you get" list on a product page. Only facts found in the name appear. */
export function productFactRows(facts: ProductFacts): FactRow[] {
  const rows: FactRow[] = [];
  if (facts.packCount) {
    const pack =
      facts.packCount === 6
        ? "6-pack"
        : facts.packCount >= 12
          ? `Case of ${facts.packCount}`
          : `Pack of ${facts.packCount}`;
    rows.push({ label: "You get", value: `${pack}, priced as one item` });
  } else if (facts.isCombo) {
    rows.push({ label: "You get", value: "Combo deal: see the description for what is included" });
  } else if (facts.size || facts.container) {
    rows.push({ label: "You get", value: `One ${facts.container ?? "item"}` });
  }
  if (facts.size)
    rows.push({ label: facts.packCount ? "Size of each" : "Size", value: facts.size });
  if (facts.container) rows.push({ label: "Container", value: capitalise(facts.container) });
  if (facts.kind && facts.kind !== "Accessory") rows.push({ label: "Type", value: facts.kind });
  if (facts.perItemCents) {
    rows.push({ label: "Works out at", value: `R${(facts.perItemCents / 100).toFixed(2)} each` });
  }
  return rows;
}
