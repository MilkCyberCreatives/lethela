// Starts the site on Lethela's own server.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { DATABASE, MOVE_STATUS, RELEASE, readSettings } from "./home.ts";
import { readFrontDoor } from "./front-door.mjs";
import { giveNextItsKeys } from "./next-keys.ts";

const version = JSON.parse(fs.readFileSync(path.join(RELEASE, "version.json"), "utf8"));
const engines = path.join(RELEASE, "node_modules", ".prisma", "client");
const engine = fs.readdirSync(engines).find((name) => name.includes("rhel-openssl-3.0.x"));

process.chdir(RELEASE);
Object.assign(process.env, readSettings(), {
  NODE_ENV: "production",
  LETHELA_IN_HOUSE: "true",
  LETHELA_COMMIT: version.commit,
  DATABASE_PROVIDER: "sqlite",
  DATABASE_URL: `file:${DATABASE}`,
  UPLOAD_STORAGE: "database",
  NEXT_TELEMETRY_DISABLED: "1",
});
giveNextItsKeys(path.join(RELEASE, ".next"), process.env.NEXTAUTH_SECRET);
// Axxess hides which Linux it runs, so Prisma cannot pick its engine by itself.
if (engine && !process.env.PRISMA_QUERY_ENGINE_LIBRARY) {
  process.env.PRISMA_QUERY_ENGINE_LIBRARY = path.join(engines, engine);
}

const site = new URL(process.env.NEXTAUTH_URL || "https://www.lethela.co.za");
// Next builds full addresses (such as the page to return to after paying) from the host and port it
// is told, so it is told the public ones. The real ones are put back when it starts listening.
const ownPort = Number(process.env.PORT) || 3000;
const ownHost = process.env.HOSTNAME || "127.0.0.1";
const publicPort = Number(site.port) || (site.protocol === "https:" ? 443 : 80);
process.env.HOSTNAME = site.hostname;
process.env.PORT = String(publicPort);

// Prisma would make an empty database if there were none, so the site waits for the real one.
const waiting = !fs.existsSync(DATABASE);
const WAITING_PAGE = `<!doctype html><html lang="en-ZA"><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><title>Lethela</title>
<body style="font-family:sans-serif;text-align:center;padding:20vh 24px">
<h1>Lethela is moving house</h1><p>We'll be back in a few minutes. Please try again shortly.</p>`;

const createServer = http.createServer.bind(http) as (...args: unknown[]) => http.Server;
http.createServer = ((...args: unknown[]) => {
  const app = args.pop();
  if (typeof app !== "function") return createServer(...args, app);
  const server = createServer(...args, (req: http.IncomingMessage, res: http.ServerResponse) => {
    if (waiting) {
      if (req.url === "/move-status") {
        const known = fs.existsSync(MOVE_STATUS);
        res.writeHead(200, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
        return res.end(known ? fs.readFileSync(MOVE_STATUS) : "Nothing copied yet");
      }
      res.writeHead(503, { "Content-Type": "text/html", "Retry-After": "120" });
      return res.end(WAITING_PAGE);
    }
    const asked = readFrontDoor(req.url || "/", process.env.NEXTAUTH_SECRET);
    if (!asked) {
      // Somebody opened this address directly: there is one Lethela, on www.
      const looking = req.method === "GET" || req.method === "HEAD";
      const to = /^\/(?![\\/])/.test(req.url || "") ? String(req.url) : "/";
      const headers = { Location: new URL(to, site).href, "X-Robots-Tag": "noindex" };
      res.writeHead(looking ? 308 : 404, headers);
      return res.end();
    }
    req.url = asked;
    // Vercel puts the visitor's own address first and does not let a visitor choose it.
    const visitor = String(req.headers["x-forwarded-for"] || "").split(",")[0];
    req.headers["x-forwarded-for"] = visitor.trim();
    delete req.headers["x-real-ip"];
    req.headers.host = site.host;
    req.headers["x-forwarded-host"] = site.host;
    req.headers["x-forwarded-proto"] = site.protocol.slice(0, -1);
    return app(req, res);
  });
  const listen = server.listen.bind(server) as (...args: unknown[]) => http.Server;
  server.listen = ((port: unknown, _host: unknown, ...rest: unknown[]) =>
    listen(port === publicPort ? ownPort : port, ownHost, ...rest)) as typeof server.listen;
  // Next asks where it is listening and would use that port in the addresses it builds.
  server.address = () => ({ address: site.hostname, family: "IPv4", port: publicPort });
  return server;
}) as typeof http.createServer;

await import("../server.js" as string);
