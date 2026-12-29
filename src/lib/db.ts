// src/lib/db.ts
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { encryptBankAccountNumber } from "@/lib/bank-data";
import { isInHouse } from "@/lib/in-house";

type DatabaseProvider = "sqlite" | "postgresql";

type PrismaRuntimeInfo = {
  source: "env" | "local-bundled";
  provider: DatabaseProvider;
  url: string;
  seedPath: string | null;
  persistent: boolean;
  scalable: boolean;
  writable: boolean | null;
};

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaRuntimeInfo?: PrismaRuntimeInfo;
};

function toSqliteFileUrl(filePath: string) {
  return `file:${filePath.replace(/\\/g, "/")}`;
}

function findBundledSqlitePath() {
  const candidates = [
    path.join(process.cwd(), "prisma", "dev.db"),
    path.join(process.cwd(), ".next", "server", "prisma", "dev.db"),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return null;
}

function isRelativeSqliteUrl(value: string) {
  return /^file:\.\.?\//.test(value) || value === "file:./dev.db";
}

function resolveSqliteUrl(value: string) {
  if (!isRelativeSqliteUrl(value)) return value;

  const relativePath = value.slice("file:".length);
  const preferredBase = fs.existsSync(path.join(process.cwd(), "prisma"))
    ? path.join(process.cwd(), "prisma")
    : process.cwd();
  return toSqliteFileUrl(path.resolve(preferredBase, relativePath));
}

function sqliteUrl(value: string) {
  const url = resolveSqliteUrl(value);
  // One connection per process: writes queue up instead of failing with "database is locked".
  return isInHouse() && !url.includes("?") ? `${url}?connection_limit=1` : url;
}

function inferProvider(url?: string | null): DatabaseProvider {
  const value = String(url || "")
    .trim()
    .toLowerCase();
  if (value.startsWith("postgres://") || value.startsWith("postgresql://")) {
    return "postgresql";
  }
  return "sqlite";
}

function resolveConfiguredProvider(url?: string | null): DatabaseProvider {
  const configured = process.env.DATABASE_PROVIDER?.trim().toLowerCase();
  if (configured === "postgresql") return "postgresql";
  if (configured === "sqlite") return "sqlite";
  return inferProvider(url);
}

function resolvePrismaRuntimeInfo(): PrismaRuntimeInfo {
  const configuredUrl = process.env.DATABASE_URL?.trim();
  const provider = resolveConfiguredProvider(configuredUrl);
  const isProductionRuntime = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
  const isProductionBuild = process.env.NEXT_PHASE === "phase-production-build";
  const isDeployedBuild = Boolean(process.env.VERCEL);
  const shouldEnforceProductionDatabase =
    isProductionRuntime && (!isProductionBuild || isDeployedBuild);

  if (configuredUrl) {
    if (
      provider === "sqlite" &&
      shouldEnforceProductionDatabase &&
      isRelativeSqliteUrl(configuredUrl)
    ) {
      throw new Error(
        "DATABASE_URL must point to a persistent production database. Relative SQLite paths are not allowed in production.",
      );
    }

    return {
      source: "env",
      provider,
      url: provider === "sqlite" ? sqliteUrl(configuredUrl) : configuredUrl,
      seedPath: null,
      persistent: provider === "postgresql" || !isRelativeSqliteUrl(configuredUrl),
      // Lethela's own server is one machine, so its file is shared by every process there.
      scalable: provider === "postgresql" || isInHouse(),
      writable: null,
    };
  }

  if (isProductionRuntime) {
    throw new Error(
      "DATABASE_URL must be configured for production deployments. Refusing to start with a bundled or temporary database.",
    );
  }

  const bundledPath = findBundledSqlitePath();
  const localPath = bundledPath || path.join(process.cwd(), "prisma", "dev.db");
  return {
    source: "local-bundled",
    provider: "sqlite",
    url: toSqliteFileUrl(localPath),
    seedPath: bundledPath,
    persistent: true,
    scalable: false,
    writable: null,
  };
}

export const prismaRuntimeInfo = globalForPrisma.prismaRuntimeInfo ?? resolvePrismaRuntimeInfo();

function redactDatabaseUrl(value: string) {
  if (value.startsWith("file:")) return "file:[redacted]";

  try {
    const url = new URL(value);
    if (url.password) url.password = "[redacted]";
    if (url.username) url.username = "[redacted]";
    return url.toString();
  } catch {
    return "[redacted]";
  }
}

function protectBankAccountField(value: unknown) {
  if (Array.isArray(value)) {
    value.forEach(protectBankAccountField);
    return;
  }
  if (!value || typeof value !== "object") return;

  const record = value as Record<string, unknown>;
  if (typeof record.bankAccountNumber === "string" && record.bankAccountNumber.trim()) {
    record.bankAccountNumber = encryptBankAccountNumber(record.bankAccountNumber);
  }
}

function addSensitiveDataMiddleware(client: PrismaClient) {
  client.$use(async (params, next) => {
    if (params.model !== "Vendor" && params.model !== "RiderApplication") {
      return next(params);
    }

    if (["create", "createMany", "update", "updateMany"].includes(params.action)) {
      protectBankAccountField(params.args?.data);
    } else if (params.action === "upsert") {
      protectBankAccountField(params.args?.create);
      protectBankAccountField(params.args?.update);
    }

    return next(params);
  });
  return client;
}

if (process.env.NODE_ENV === "production") {
  console.info("[prisma-runtime]", {
    source: prismaRuntimeInfo.source,
    provider: prismaRuntimeInfo.provider,
    persistent: prismaRuntimeInfo.persistent,
    scalable: prismaRuntimeInfo.scalable,
    writable: prismaRuntimeInfo.writable,
    hasSeedPath: Boolean(prismaRuntimeInfo.seedPath),
    url: redactDatabaseUrl(prismaRuntimeInfo.url),
  });
}

export const prisma =
  globalForPrisma.prisma ??
  addSensitiveDataMiddleware(
    new PrismaClient({
      datasources: {
        db: {
          url: prismaRuntimeInfo.url,
        },
      },
      log: ["warn", "error"], // add "query" if you want verbose SQL logs
    }),
  );

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
  globalForPrisma.prismaRuntimeInfo = prismaRuntimeInfo;
}
