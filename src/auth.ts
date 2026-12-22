// /src/auth.ts
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import NextAuth, { DefaultSession, getServerSession, type NextAuthOptions } from "next-auth";
import type { Adapter, AdapterUser } from "next-auth/adapters";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/server/db";
import { compare } from "bcryptjs";
import { z } from "zod";
import {
  isGoogleEmailVerified,
  normalizeOAuthIntent,
  OAUTH_INTENT_COOKIE,
  roleForOAuthIntent,
} from "@/lib/google-auth";
import { prepareGoogleSignIn } from "@/lib/google-account";
import { VENDOR_STATUS } from "@/lib/vendor-readiness";
import {
  ACCOUNT_LOCK_ATTEMPTS,
  ACCOUNT_LOCK_MINUTES,
  normalizeAppRole,
  recordAuthSecurityEvent,
  type AppRole,
} from "@/lib/auth-security";
import { isEmailVerificationRequired } from "@/lib/email-verification";
import { checkRateLimit } from "@/lib/rate-limit";
import { NormalizedEmailSchema } from "@/lib/identity";
import {
  findLocalSqliteUserByEmail,
  findLocalSqliteUserById,
  updateLocalSqliteAuthState,
} from "@/lib/local-sqlite-auth";

declare module "next-auth" {
  interface Session extends DefaultSession {
    user: {
      id: string;
      role: AppRole;
      email: string;
      name?: string | null;
      image?: string | null;
    };
  }

  interface User {
    id: string;
    role?: AppRole;
    email?: string;
    name?: string | null;
    image?: string | null;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    role?: AppRole;
    email?: string;
    name?: string | null;
    image?: string | null;
    sessionVersion?: number;
  }
}

const credentialsSchema = z.object({
  email: NormalizedEmailSchema,
  password: z.string().min(5).max(200),
});

const DUMMY_PASSWORD_HASH = "$2b$12$C6UzMDM.H6dfI/f/IKcEe.5LmfLCk55ZovXxS6R7v1N4XKpQ6pQeW";
const isProduction = process.env.NODE_ENV === "production";

const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
const ownerEmails = new Set(
  (process.env.ADMIN_BOOTSTRAP_EMAILS || "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean),
);

function isConfiguredOwner(email?: string | null) {
  return Boolean(email && ownerEmails.has(email.trim().toLowerCase()));
}

async function readOAuthSignupIntent() {
  try {
    const store = await cookies();
    return normalizeOAuthIntent(store.get(OAUTH_INTENT_COOKIE)?.value);
  } catch {
    return "customer" as const;
  }
}

// Wrap the Prisma adapter so a first-time Google sign-up provisions the same
// records the email/password registration routes create. The intent cookie is
// only read here, when a brand-new user row is created, so it cannot change the
// role of an account that already exists.
const baseAdapter = PrismaAdapter(prisma);
const adapter: Adapter = {
  ...baseAdapter,
  async createUser(data: Omit<AdapterUser, "id">) {
    const intent = await readOAuthSignupIntent();
    const role = roleForOAuthIntent(intent);
    const email = data.email;
    const user = (await prisma.user.create({
      data: {
        email,
        name: data.name ?? null,
        image: data.image ?? null,
        emailVerified: data.emailVerified ?? null,
        emailVerifiedAt: data.emailVerified ?? new Date(),
        role,
      },
    })) as AdapterUser;

    if (role === "VENDOR") {
      const slug = `vendor-${randomUUID().replaceAll("-", "").slice(0, 16)}`;
      const vendor = await prisma.vendor.create({
        data: {
          name: "New vendor",
          slug,
          email,
          ownerId: user.id,
          status: VENDOR_STATUS.DRAFT,
          isActive: false,
          cuisine: "[]",
        },
        select: { id: true },
      });
      await prisma.vendorMember.create({
        data: { vendorId: vendor.id, userId: user.id, role: "OWNER" },
      });
    } else if (role === "RIDER") {
      await prisma.riderApplication.create({
        data: {
          id: randomUUID(),
          userId: user.id,
          fullName: "",
          email,
          phone: "",
          status: "DRAFT",
        },
      });
    }

    return user;
  },
};

export const authOptions: NextAuthOptions = {
  adapter,
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 },
  jwt: { maxAge: 8 * 60 * 60 },
  cookies: {
    sessionToken: {
      name: isProduction ? "__Secure-lethela.session-token" : "lethela.session-token",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: isProduction,
      },
    },
  },
  providers: [
    ...(googleClientId && googleClientSecret
      ? [
          Google({
            clientId: googleClientId,
            clientSecret: googleClientSecret,
            authorization: { params: { prompt: "select_account" } },
            // Someone who signed up with email and password can later use
            // "Continue with Google" for the same address. This is only safe
            // because the signIn callback refuses any Google profile whose
            // email Google has not verified.
            allowDangerousEmailAccountLinking: true,
          }),
        ]
      : []),
    Credentials({
      name: "Email & Password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(raw, request) {
        const headers = new Headers();
        Object.entries(request.headers || {}).forEach(([name, value]) => {
          if (typeof value === "string") headers.set(name, value);
          else if (Array.isArray(value)) headers.set(name, value.join(","));
        });
        const rateLimit = await checkRateLimit({
          key: "auth-login",
          limit: 10,
          windowMs: 15 * 60 * 1000,
          headers,
        });
        if (!rateLimit.ok) return null;

        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;
        const { email, password } = parsed.data;

        const localUser = await findLocalSqliteUserByEmail(email);
        const user = localUser ?? (await prisma.user.findUnique({ where: { email } }));
        if (!user?.passwordHash) {
          await compare(password, DUMMY_PASSWORD_HASH).catch(() => false);
          await recordAuthSecurityEvent({
            email,
            eventType: "LOGIN",
            outcome: "FAILED",
          });
          return null;
        }

        const lockedUntil = user.lockedUntil ? new Date(user.lockedUntil) : null;
        if (lockedUntil && lockedUntil.getTime() > Date.now()) {
          await recordAuthSecurityEvent({
            userId: user.id,
            email,
            eventType: "ACCOUNT_LOCKED",
            outcome: "BLOCKED",
          });
          return null;
        }

        const ok = await compare(password, user.passwordHash);
        if (!ok) {
          const failedAttempts = user.failedLoginAttempts + 1;
          const shouldLock = failedAttempts >= ACCOUNT_LOCK_ATTEMPTS;
          const nextLockedUntil = shouldLock
            ? new Date(Date.now() + ACCOUNT_LOCK_MINUTES * 60 * 1000)
            : null;
          if (localUser) {
            await updateLocalSqliteAuthState(user.id, {
              failedLoginAttempts: failedAttempts,
              lockedUntil: nextLockedUntil,
            });
          } else {
            await prisma.user.update({
              where: { id: user.id },
              data: { failedLoginAttempts: failedAttempts, lockedUntil: nextLockedUntil },
            });
          }
          await recordAuthSecurityEvent({
            userId: user.id,
            email,
            eventType: shouldLock ? "ACCOUNT_LOCKED" : "LOGIN",
            outcome: "FAILED",
          });
          return null;
        }

        const emailVerifiedAt = "emailVerifiedAt" in user ? user.emailVerifiedAt : null;
        if (!localUser && isEmailVerificationRequired() && !emailVerifiedAt) {
          await recordAuthSecurityEvent({
            userId: user.id,
            email,
            eventType: "LOGIN",
            outcome: "BLOCKED",
          });
          return null;
        }

        if (localUser) {
          await updateLocalSqliteAuthState(user.id, {
            failedLoginAttempts: 0,
            lockedUntil: null,
          });
        } else {
          await prisma.user.update({
            where: { id: user.id },
            data: { failedLoginAttempts: 0, lockedUntil: null },
          });
        }
        await recordAuthSecurityEvent({
          userId: user.id,
          email,
          eventType: "LOGIN",
          outcome: "SUCCESS",
        });

        return {
          id: user.id,
          email: user.email,
          name: user.name ?? null,
          image: user.image ?? null,
          role: normalizeAppRole(user.role),
          sessionVersion: user.sessionVersion,
        };
      },
    }),
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider === "google" && !isGoogleEmailVerified(profile)) {
        return "/signin?error=GoogleEmailNotVerified";
      }
      if (account?.provider === "google" && user.id) {
        const nextRole = isConfiguredOwner(user.email) ? "OWNER" : undefined;
        await prepareGoogleSignIn(prisma, {
          userId: user.id,
          email: user.email,
          isOwner: Boolean(nextRole),
        });
        if (nextRole) user.role = nextRole;
      }
      return true;
    },
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = isConfiguredOwner(user.email) ? "OWNER" : normalizeAppRole(user.role);
        token.email = user.email ?? token.email ?? "";
        token.name = user.name ?? null;
        token.image = user.image ?? null;
        token.sessionVersion = "sessionVersion" in user ? Number(user.sessionVersion || 0) : 0;
      } else if (token.id) {
        const localUser = await findLocalSqliteUserById(token.id);
        const current =
          localUser ??
          (await prisma.user.findUnique({
            where: { id: token.id },
            select: { role: true, sessionVersion: true },
          }));
        if (!current || current.sessionVersion !== Number(token.sessionVersion || 0)) {
          token.id = "";
          token.email = "";
          token.role = "CUSTOMER";
          return token;
        }
        token.role = normalizeAppRole(current.role);
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id ?? "";
        session.user.role = token.role ?? "CUSTOMER";
        session.user.email = token.email ?? session.user.email ?? "";
        session.user.name = token.name ?? session.user.name ?? null;
        session.user.image = token.image ?? session.user.image ?? null;
      }
      return session;
    },
  },
  pages: {
    signIn: "/signin",
  },
  events: {
    async signOut({ token }) {
      if (token?.email) {
        await recordAuthSecurityEvent({
          userId: token.id || null,
          email: token.email,
          eventType: "LOGOUT",
          outcome: "SUCCESS",
        });
      }
    },
  },
};

export async function auth() {
  return getServerSession(authOptions);
}

export const nextAuthHandler = NextAuth(authOptions);
