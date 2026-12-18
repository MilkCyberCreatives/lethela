import { STAFF_ROLE_VALUES } from "@/lib/auth-roles";
import { prisma } from "@/lib/db";

export const NOTIFICATION_LIST_LIMIT = 30;

export type NotificationInput = {
  userId: string;
  type: string;
  title: string;
  body?: string | null;
  href?: string | null;
};

let tableReady: Promise<void> | null = null;

function isMissingTable(error: unknown) {
  const code = (error as { code?: string } | null)?.code;
  const message = String((error as { message?: string } | null)?.message ?? "");
  return (
    code === "P2021" || /Notification.*does not exist|no such table: Notification/i.test(message)
  );
}

/**
 * Creates the Notification table when a database was set up before the bell existed. Same
 * approach as the other runtime tables: it only adds what is missing and never changes data.
 */
export function ensureNotificationsTable() {
  tableReady ??= (async () => {
    const postgres = String(process.env.DATABASE_PROVIDER || "").toLowerCase() === "postgresql";
    const time = postgres ? "TIMESTAMP(3)" : "DATETIME";
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "Notification" (
        "id" TEXT PRIMARY KEY,
        "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
        "type" TEXT NOT NULL,
        "title" TEXT NOT NULL,
        "body" TEXT,
        "href" TEXT,
        "readAt" ${time},
        "createdAt" ${time} NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await prisma.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS "Notification_userId_readAt_idx" ON "Notification" ("userId", "readAt")`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS "Notification_userId_createdAt_idx" ON "Notification" ("userId", "createdAt")`,
    );
  })().catch((error) => {
    tableReady = null;
    throw error;
  });
  return tableReady;
}

/** Runs a notification query, creating the table once if it is missing. */
async function withTable<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (!isMissingTable(error)) throw error;
    await ensureNotificationsTable();
    return run();
  }
}

function normalize(input: Omit<NotificationInput, "userId">) {
  return {
    type: input.type.slice(0, 60),
    title: input.title.slice(0, 200),
    body: input.body ? input.body.slice(0, 1000) : null,
    href: input.href ? input.href.slice(0, 500) : null,
  };
}

export async function createNotification(input: NotificationInput) {
  return withTable(() =>
    prisma.notification.create({
      data: { userId: input.userId, ...normalize(input) },
    }),
  );
}

export async function createNotificationForUsers(
  userIds: string[],
  input: Omit<NotificationInput, "userId">,
) {
  const unique = [...new Set(userIds.filter(Boolean))];
  if (unique.length === 0) return { count: 0 };
  const fields = normalize(input);
  return withTable(() =>
    prisma.notification.createMany({
      data: unique.map((userId) => ({ userId, ...fields })),
    }),
  );
}

export async function staffUserIds() {
  const staff = await prisma.user.findMany({
    where: { role: { in: STAFF_ROLE_VALUES as unknown as string[] } },
    select: { id: true },
  });
  return staff.map((row) => row.id);
}

export async function notifyStaff(input: Omit<NotificationInput, "userId">) {
  const ids = await staffUserIds();
  return createNotificationForUsers(ids, input);
}

export async function listNotifications(userId: string, limit = NOTIFICATION_LIST_LIMIT) {
  const take = Math.min(
    Math.max(Math.trunc(limit) || NOTIFICATION_LIST_LIMIT, 1),
    NOTIFICATION_LIST_LIMIT,
  );
  const [items, unreadCount] = await withTable(() =>
    Promise.all([
      prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take,
        select: {
          id: true,
          type: true,
          title: true,
          body: true,
          href: true,
          readAt: true,
          createdAt: true,
        },
      }),
      prisma.notification.count({ where: { userId, readAt: null } }),
    ]),
  );
  return { items, unreadCount };
}

export async function markNotificationsRead(userId: string, opts: { id?: string; all?: boolean }) {
  if (opts.all) {
    return withTable(() =>
      prisma.notification.updateMany({
        where: { userId, readAt: null },
        data: { readAt: new Date() },
      }),
    );
  }
  if (opts.id) {
    return withTable(() =>
      prisma.notification.updateMany({
        where: { id: opts.id, userId, readAt: null },
        data: { readAt: new Date() },
      }),
    );
  }
  return { count: 0 };
}
