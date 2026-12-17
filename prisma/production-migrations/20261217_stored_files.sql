-- Built-in file storage. The app also creates this table itself on first upload
-- (src/server/database-files.ts), so running this by hand is optional. Additive only.
CREATE TABLE IF NOT EXISTS "app_stored_files" (
  "path" TEXT NOT NULL,
  "mime" TEXT NOT NULL,
  "size" INTEGER NOT NULL,
  "data" BYTEA NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "app_stored_files_pkey" PRIMARY KEY ("path")
);
