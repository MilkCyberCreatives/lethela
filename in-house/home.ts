import fs from "node:fs";
import path from "node:path";

// Where everything lives on the server:
//   start.cjs  current -> releases/<commit>  data/lethela.db  backups/  private/ (0700)
const release = path.resolve(import.meta.dirname, "..");
export const HOME = process.env.LETHELA_HOME || path.resolve(release, "..", "..");
export const DATABASE = path.join(HOME, "data", "lethela.db");
export const PRIVATE = path.join(HOME, "private");
export const RELEASE = release;
/** How far the move is, in one line without any data. Shown at /move-status until it is done. */
export const MOVE_STATUS = path.join(HOME, "move-status.txt");

export type Settings = Record<string, string>;

/** The live settings (keys included). They only ever exist in this private file. */
export function readSettings(): Settings {
  const read = (name: string) => {
    const file = path.join(PRIVATE, name);
    return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as Settings) : {};
  };
  // overrides.json wins, for a value that must differ from what Vercel had.
  return { ...read("settings.json"), ...read("overrides.json") };
}

export function writePrivate(name: string, value: unknown) {
  fs.mkdirSync(PRIVATE, { recursive: true, mode: 0o700 });
  const file = path.join(PRIVATE, name);
  fs.writeFileSync(`${file}.new`, JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.renameSync(`${file}.new`, file);
}

export function restart() {
  fs.mkdirSync(path.join(HOME, "tmp"), { recursive: true });
  fs.writeFileSync(path.join(HOME, "tmp", "restart.txt"), String(Date.now()));
}
