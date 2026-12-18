// A change a store makes to an item that is already on sale waits here for review, while the
// approved version stays on sale. Pure helpers, so they can be tested without a database.

export const DRAFT_FIELDS = [
  "name",
  "slug",
  "description",
  "priceCents",
  "image",
  "isAlcohol",
  "abv",
] as const;

export type DraftField = (typeof DRAFT_FIELDS)[number];

export type DraftChanges = Partial<{
  name: string;
  slug: string;
  description: string | null;
  priceCents: number;
  image: string | null;
  isAlcohol: boolean;
  abv: number | null;
}>;

type LiveValues = { [K in DraftField]?: unknown };

const blankToNull = (value: unknown) => (value === "" ? null : (value ?? null));

/** True when a value is the same as the live one (an empty text box counts as no value). */
export function sameAsLive(next: unknown, live: unknown) {
  return blankToNull(next) === blankToNull(live);
}

/**
 * Combines a new edit with what is already waiting. A field changed back to its live value drops
 * out, so a store that undoes its edit has nothing left to review.
 */
export function mergeDraft(
  waiting: DraftChanges | null | undefined,
  incoming: DraftChanges,
  live: LiveValues,
): DraftChanges {
  const merged: Record<string, unknown> = { ...(waiting ?? {}) };
  for (const field of DRAFT_FIELDS) {
    if (!(field in incoming)) continue;
    const next = incoming[field];
    if (next === undefined) continue;
    if (sameAsLive(next, live[field])) delete merged[field];
    else merged[field] = blankToNull(next);
  }
  return merged as DraftChanges;
}

export function hasDraftChanges(draft: DraftChanges | null | undefined) {
  return Boolean(draft && Object.keys(draft).length > 0);
}

/** The item as it will look once the waiting change is approved. */
export function withDraft<T extends LiveValues>(
  product: T,
  draft: DraftChanges | null | undefined,
) {
  if (!hasDraftChanges(draft)) return product;
  return { ...product, ...draft } as T;
}

/** Reads stored JSON, keeping only known fields with the right types. */
export function parseDraft(text: string | null | undefined): DraftChanges {
  if (!text) return {};
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return {};
  }
  if (!raw || typeof raw !== "object") return {};
  const value = raw as Record<string, unknown>;
  const out: DraftChanges = {};
  if (typeof value.name === "string") out.name = value.name;
  if (typeof value.slug === "string") out.slug = value.slug;
  if (typeof value.description === "string" || value.description === null)
    out.description = value.description as string | null;
  if (typeof value.priceCents === "number" && Number.isInteger(value.priceCents))
    out.priceCents = value.priceCents;
  if (typeof value.image === "string" || value.image === null)
    out.image = value.image as string | null;
  if (typeof value.isAlcohol === "boolean") out.isAlcohol = value.isAlcohol;
  if (typeof value.abv === "number" || value.abv === null) out.abv = value.abv as number | null;
  return out;
}

const FIELD_LABELS: Record<DraftField, string> = {
  name: "Name",
  slug: "Link",
  description: "Description",
  priceCents: "Price",
  image: "Photo",
  isAlcohol: "Liquor",
  abv: "Alcohol %",
};

/** Plain words for what is waiting, e.g. "Photo and price". */
export function describeDraft(draft: DraftChanges | null | undefined) {
  const labels = DRAFT_FIELDS.filter((field) => draft && field in draft).map(
    (field) => FIELD_LABELS[field],
  );
  if (labels.length === 0) return "";
  const lower = labels.map((label, index) => (index === 0 ? label : label.toLowerCase()));
  if (lower.length === 1) return lower[0];
  return `${lower.slice(0, -1).join(", ")} and ${lower[lower.length - 1]}`;
}
