// Where Lethela's live database lives. "neon" reads DATABASE_URL, as always. "supabase" reads the
// connection that the Supabase integration adds in Vercel. Changing this line is the whole switch,
// and changing it back is the rollback. See docs/DATABASE_MOVE.md before touching it.
export type DatabaseHome = "neon" | "supabase";
export const DATABASE_HOME: DatabaseHome = "neon";

type Env = Record<string, string | undefined>;

function supabaseUrl(value: string | undefined) {
  try {
    const url = new URL(String(value || "").trim());
    if (!/^postgres(ql)?:$/.test(url.protocol)) return null;
    return /(^|\.)supabase\.(com|co)$/.test(url.hostname) ? url : null;
  } catch {
    return null;
  }
}

// Vercel puts a prefix of the owner's choice in front of these names, because Neon already uses the
// plain ones. So the ending and the host decide, never the full name.
function findSupabaseUrl(env: Env, ending: string) {
  const found = Object.keys(env)
    .filter((name) => name.endsWith(ending))
    .map((name) => supabaseUrl(env[name]))
    .filter((url): url is URL => url !== null);
  if (new Set(found.map((url) => url.toString())).size > 1) {
    throw new Error(`More than one Supabase database is connected (${ending}). Keep only one.`);
  }
  return found[0] ?? null;
}

/** The pooled connection the site uses for every request. */
export function supabaseRuntimeUrl(env: Env = process.env) {
  const url = findSupabaseUrl(env, "POSTGRES_PRISMA_URL");
  if (!url) return null;
  // Port 6543 shares connections between requests, which Prisma has to be told.
  if (url.port === "6543") url.searchParams.set("pgbouncer", "true");
  if (!url.searchParams.has("connection_limit")) url.searchParams.set("connection_limit", "5");
  return url.toString();
}

/** The connection that holds one session, needed for the one-time copy. */
export function supabaseSessionUrl(env: Env = process.env) {
  return findSupabaseUrl(env, "POSTGRES_URL_NON_POOLING")?.toString() ?? null;
}

export function resolveDatabaseUrl(env: Env = process.env, home: DatabaseHome = DATABASE_HOME) {
  const current = env.DATABASE_URL?.trim() || undefined;
  if (home === "neon") return current;
  const moved = supabaseRuntimeUrl(env);
  if (moved) return moved;
  // Quietly going back to the old database would split new orders over two places.
  if (env.VERCEL_ENV === "production") {
    throw new Error("The Supabase database is not connected to this Vercel project.");
  }
  // Preview builds have no Supabase connection. Point them at nothing, so they can't show old data,
  // write to the old database or use up its hours. Pages build as they do when a database is down.
  if (env.VERCEL_ENV === "preview") return "postgresql://preview@127.0.0.1:1/none";
  return current;
}
