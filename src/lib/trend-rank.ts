/** A small deterministic hash so ties shuffle the same way for everyone within one hour. */
function tieBreak(id: string, seed: number) {
  let hash = seed;
  for (let index = 0; index < id.length; index += 1) {
    hash = (Math.imul(hash ^ id.charCodeAt(index), 2654435761) >>> 0) % 4294967296;
  }
  return hash;
}

/**
 * Orders drinks by what is trending: units sold in confirmed orders over the last 30 days, most
 * first. Drinks with the same count (including the many with no sales yet) are shuffled, and the
 * shuffle changes every hour so the row keeps moving.
 */
export function rankByTrend<T extends { id: string }>(
  items: T[],
  unitsSold: Map<string, number>,
  now = new Date(),
) {
  const seed = Math.floor(now.getTime() / 3_600_000);
  return [...items].sort((a, b) => {
    const difference = (unitsSold.get(b.id) ?? 0) - (unitsSold.get(a.id) ?? 0);
    return difference !== 0 ? difference : tieBreak(a.id, seed) - tieBreak(b.id, seed);
  });
}
