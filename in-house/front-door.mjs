// @ts-check
// Visitors reach Lethela's own server through www.lethela.co.za on Vercel. Vercel shows that it is
// Vercel with a path only the two of them can work out (from NEXTAUTH_SECRET), so a direct visitor
// cannot pretend to be somebody else: rate limits trust the visitor's address that Vercel sends.
import crypto from "node:crypto";

/** @param {string | undefined} secret */
export function frontDoorPath(secret) {
  if (!secret) throw new Error("NEXTAUTH_SECRET is needed to reach Lethela's own server");
  return `/_front/${crypto.createHmac("sha256", secret).update("lethela-front-door").digest("hex")}`;
}

/**
 * Everything goes to Lethela's own server, except the one-time copy and the package it collects.
 * @param {string} backend
 * @param {string | undefined} secret
 */
export function frontDoorRewrites(backend, secret) {
  return [
    {
      source: "/:path((?!api/handover$|in-house-package/).*)",
      destination: `${backend}${frontDoorPath(secret)}/:path`,
    },
  ];
}

/**
 * The address a visitor asked for, or null when the request did not come through the front door.
 * @param {string} url
 * @param {string | undefined} secret
 */
export function readFrontDoor(url, secret) {
  const door = Buffer.from(frontDoorPath(secret));
  const start = Buffer.from(url.slice(0, door.length));
  if (start.length !== door.length || !crypto.timingSafeEqual(start, door)) return null;
  const rest = url.slice(door.length);
  return rest.startsWith("/") ? rest : `/${rest}`;
}
