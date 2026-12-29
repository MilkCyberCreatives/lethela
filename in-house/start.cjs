// The one file that stays put on Lethela's own server (Passenger starts it).
// The site itself is in current/, which tasks.ts replaces when a new version is ready.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Passenger loads this as CommonJS.
const { join } = require("node:path");
import(join(__dirname, "current", "in-house", "app.ts")).catch((error) => {
  console.error(error);
  process.exit(1);
});
