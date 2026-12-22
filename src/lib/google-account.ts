import type { PrismaClient } from "@prisma/client";

type GoogleAccountDb = { user: Pick<PrismaClient["user"], "findFirst" | "update"> };

/**
 * Runs before NextAuth creates or links a Google sign-in. On a first Google sign-in `userId` is
 * Google's own id, not a Lethela one, so a new customer has no row to update yet (updating by id
 * alone made every first Google sign-in fail); the adapter creates the account right after this.
 *
 * An account made with a password whose email was never confirmed may have been made by someone
 * else. The first time Google proves who owns the address, that password and any open sessions
 * stop working, so the other person cannot keep access.
 */
export async function prepareGoogleSignIn(
  db: GoogleAccountDb,
  input: { userId: string; email?: string | null; isOwner: boolean },
) {
  const email = input.email?.trim().toLowerCase() || "";
  const select = {
    id: true,
    passwordHash: true,
    emailVerifiedAt: true,
    accounts: { where: { provider: "google" }, select: { id: true }, take: 1 },
  } as const;
  const existing =
    (await db.user.findFirst({ where: { id: input.userId }, select })) ??
    (email ? await db.user.findFirst({ where: { email }, select }) : null);
  if (!existing) return { existing: false as const, passwordCleared: false };

  const passwordCleared = Boolean(
    existing.passwordHash && !existing.emailVerifiedAt && existing.accounts.length === 0,
  );
  await db.user.update({
    where: { id: existing.id },
    data: {
      emailVerifiedAt: existing.emailVerifiedAt ?? new Date(),
      ...(input.isOwner ? { role: "OWNER" } : {}),
      ...(passwordCleared ? { passwordHash: null, sessionVersion: { increment: 1 } } : {}),
    },
  });
  return { existing: true as const, passwordCleared };
}
