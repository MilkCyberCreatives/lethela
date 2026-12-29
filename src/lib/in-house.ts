// Lethela's own server keeps the live data in a SQLite file. Local development also uses SQLite, and
// there the site takes shortcuts: sample stores, a sample order and trimmed copies of some queries.
// Real customers must never meet those, so every shortcut asks here first.
type Env = Record<string, string | undefined>;

/** True on Lethela's own server, which sets LETHELA_IN_HOUSE=true. */
export function isInHouse(env: Env = process.env) {
  return env.LETHELA_IN_HOUSE?.trim().toLowerCase() === "true";
}

/** True on a developer's or test machine that runs on a SQLite file. Never on a live server. */
export function isLocalSqlite(env: Env = process.env) {
  if (env.VERCEL || isInHouse(env)) return false;
  return (
    env.DATABASE_PROVIDER?.trim().toLowerCase() === "sqlite" ||
    Boolean(env.DATABASE_URL?.trim().toLowerCase().startsWith("file:"))
  );
}
