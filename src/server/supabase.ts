// /src/server/supabase.ts
import fs from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import {
  databasePublicUrl,
  prepareFileForStorage,
  readDatabaseFile,
  saveDatabaseFile,
} from "@/server/database-files";

type UploadInput = {
  path: string;
  buffer: Buffer;
  contentType: string;
  visibility?: "public" | "private";
};

const SAFE_PATH = /^[a-zA-Z0-9][a-zA-Z0-9/_\-.]{1,220}$/;

function readEnv(...names: string[]) {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return "";
}

function supabaseUrl() {
  return readEnv("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL");
}

function supabaseServiceRole() {
  return readEnv("SUPABASE_SERVICE_ROLE", "SUPABASE_SERVICE_ROLE_KEY");
}

function supabasePublicBucket() {
  return readEnv("SUPABASE_BUCKET", "SUPABASE_STORAGE_BUCKET");
}

function supabasePrivateBucket() {
  return readEnv("SUPABASE_PRIVATE_BUCKET", "SUPABASE_PRIVATE_STORAGE_BUCKET");
}

function normalizedStorageMode() {
  return (process.env.UPLOAD_STORAGE || "").trim().toLowerCase();
}

function isProductionRuntime() {
  return process.env.NODE_ENV === "production";
}

function isVercelRuntime() {
  return Boolean(
    process.env.VERCEL === "1" || process.env.VERCEL_ENV?.trim() || process.env.VERCEL_URL?.trim(),
  );
}

// Built-in storage in Lethela's own database. Production always uses it, unless UPLOAD_STORAGE
// names local disk on a server (not Vercel) that keeps its files. Supabase, a paid outside service, is never
// used in production even when an old UPLOAD_STORAGE=supabase setting remains: the owner chose
// built-in storage, and the old Supabase project no longer answers. Outside production, Supabase
// and local disk are used only when UPLOAD_STORAGE names them.
export function hasDatabaseStorageConfig() {
  const mode = normalizedStorageMode();
  if (mode === "database") return true;
  if (!isProductionRuntime()) return false;
  return mode !== "local" || isVercelRuntime();
}

export function hasSupabaseStorageConfig() {
  const mode = normalizedStorageMode();
  if (mode === "local" || mode === "database") return false;
  if (isProductionRuntime()) return false;
  return Boolean(supabaseUrl() && supabaseServiceRole() && supabasePublicBucket());
}

export function hasPrivateStorageConfig() {
  if (hasDatabaseStorageConfig()) return true;
  return hasSupabaseStorageConfig() && Boolean(supabasePrivateBucket());
}

export function hasLocalStorageConfig() {
  const mode = normalizedStorageMode();
  if (mode && mode !== "local") return false;
  if (isProductionRuntime() && isVercelRuntime()) return false;
  if (isProductionRuntime()) {
    return Boolean(
      process.env.STORAGE_LOCAL_DIR?.trim() && process.env.STORAGE_PUBLIC_PATH?.trim(),
    );
  }
  return Boolean(
    process.env.STORAGE_LOCAL_DIR?.trim() ||
      process.env.STORAGE_PUBLIC_PATH?.trim() ||
      process.env.NODE_ENV !== "production",
  );
}

export function hasStorageConfig() {
  return hasDatabaseStorageConfig() || hasSupabaseStorageConfig() || hasLocalStorageConfig();
}

export function storageProvider() {
  if (hasDatabaseStorageConfig()) return "database";
  if (hasSupabaseStorageConfig()) return "supabase";
  if (hasLocalStorageConfig()) return "local";
  return "none";
}

export function storageConfigSummary() {
  return {
    mode: normalizedStorageMode() || "auto",
    provider: storageProvider(),
    hasSupabaseUrl: Boolean(supabaseUrl()),
    hasSupabaseServiceRole: Boolean(supabaseServiceRole()),
    hasPublicBucket: Boolean(supabasePublicBucket()),
    hasPrivateBucket: Boolean(supabasePrivateBucket()),
    hasLocalStorage: hasLocalStorageConfig(),
  };
}

function publicPathPrefix() {
  return (process.env.STORAGE_PUBLIC_PATH || "/uploads").trim().replace(/\/+$/, "") || "/uploads";
}

function localStorageRoot() {
  return path.resolve(
    process.env.STORAGE_LOCAL_DIR || path.join(process.cwd(), "public", "uploads"),
  );
}

function localPrivateStorageRoot() {
  return path.resolve(
    process.env.STORAGE_PRIVATE_DIR || path.join(process.cwd(), ".data", "private-uploads"),
  );
}

function assertSafeStoragePath(filename: string) {
  const normalized = filename.replace(/^\/+/, "").replace(/\/{2,}/g, "/");
  if (normalized.includes("..") || !SAFE_PATH.test(normalized)) {
    throw new Error("Unsafe upload path.");
  }
  return normalized;
}

export function createAdminClient() {
  const url = supabaseUrl();
  const key = supabaseServiceRole();
  if (!url || !key) throw new Error("Supabase server env not set");
  return createClient(url, key, { auth: { persistSession: false } });
}

export function publicUrl(path: string) {
  const base = process.env.STORAGE_BUCKET_URL;
  if (base) return `${base}/${path}`;
  if (storageProvider() === "local") {
    return `${publicPathPrefix()}/${path.replace(/^\/+/, "")}`;
  }
  return path;
}

export async function uploadStoredFile(input: UploadInput) {
  const filename = assertSafeStoragePath(input.path);
  const visibility = input.visibility || "public";

  if (storageProvider() === "database") {
    const prepared = await prepareFileForStorage(input.buffer, input.contentType, visibility);
    const storedPath = filename.replace(/\.[a-z0-9]+$/i, `.${prepared.extension}`);
    await saveDatabaseFile(storedPath, prepared.buffer, prepared.mime);
    return {
      path: storedPath,
      url: visibility === "public" ? databasePublicUrl(storedPath) : null,
      provider: "database" as const,
      visibility,
    };
  }

  if (storageProvider() === "supabase") {
    const supa = createAdminClient();
    const bucket = visibility === "private" ? supabasePrivateBucket() : supabasePublicBucket();
    if (!bucket) {
      throw new Error(
        visibility === "private"
          ? "Private document storage is not configured."
          : "Public storage bucket is not configured.",
      );
    }
    const { data, error } = await supa.storage.from(bucket).upload(filename, input.buffer, {
      contentType: input.contentType,
      upsert: false,
    });

    if (error) throw new Error(error.message);

    const publicData =
      visibility === "public" ? supa.storage.from(bucket).getPublicUrl(filename).data : null;
    return {
      path: data?.path || filename,
      url: publicData?.publicUrl || (visibility === "public" ? publicUrl(filename) : null),
      provider: "supabase" as const,
      visibility,
    };
  }

  if (!hasLocalStorageConfig()) {
    throw new Error("Durable storage is not configured for uploads.");
  }

  const root = visibility === "private" ? localPrivateStorageRoot() : localStorageRoot();
  const target = path.resolve(root, filename);
  if (!target.startsWith(root + path.sep) && target !== root) {
    throw new Error("Unsafe upload path.");
  }

  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, input.buffer);

  return {
    path: filename,
    url: visibility === "public" ? publicUrl(filename) : null,
    provider: "local" as const,
    visibility,
  };
}

export async function readPrivateStoredFile(filename: string) {
  const safeFilename = assertSafeStoragePath(filename);
  if (!safeFilename.startsWith("private/")) throw new Error("Private file path required.");

  if (storageProvider() === "database") {
    const stored = await readDatabaseFile(safeFilename);
    if (!stored) throw new Error("Document not found.");
    return stored.data;
  }

  if (storageProvider() === "supabase") {
    const bucket = supabasePrivateBucket();
    if (!bucket) throw new Error("Private document storage is not configured.");
    const supa = createAdminClient();
    const { data, error } = await supa.storage.from(bucket).download(safeFilename);
    if (error || !data) throw new Error(error?.message || "Document not found.");
    return Buffer.from(await data.arrayBuffer());
  }

  if (!hasLocalStorageConfig()) {
    throw new Error("Durable private storage is not configured.");
  }

  const root = localPrivateStorageRoot();
  const target = path.resolve(root, safeFilename);
  if (!target.startsWith(root + path.sep)) throw new Error("Unsafe private file path.");
  return fs.readFile(target);
}
