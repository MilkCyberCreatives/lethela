// Locks what the one-time copy sends, so that only Lethela's own server can open it, and proves
// that a request came from that server. The public halves are in server-key.json.
import crypto from "node:crypto";

export type PublicKeys = { sign: string; seal: string };
export type PrivateKeys = PublicKeys & { signPrivate: string; sealPrivate: string };

const publicKey = (value: string) =>
  crypto.createPublicKey({ key: Buffer.from(value, "base64"), format: "der", type: "spki" });
const privateKey = (value: string) =>
  crypto.createPrivateKey({ key: Buffer.from(value, "base64"), format: "der", type: "pkcs8" });
const text = (key: crypto.KeyObject, type: "spki" | "pkcs8") =>
  (key.export({ format: "der", type } as crypto.KeyExportOptions<"der">) as Buffer).toString(
    "base64",
  );

export function createKeys(): PrivateKeys {
  const sign = crypto.generateKeyPairSync("ed25519");
  const seal = crypto.generateKeyPairSync("x25519");
  return {
    sign: text(sign.publicKey, "spki"),
    seal: text(seal.publicKey, "spki"),
    signPrivate: text(sign.privateKey, "pkcs8"),
    sealPrivate: text(seal.privateKey, "pkcs8"),
  };
}

const message = (time: string, body: string) => Buffer.from(`lethela-handover\n${time}\n${body}`);

export function signRequest(keys: PrivateKeys, time: string, body: string) {
  return crypto.sign(null, message(time, body), privateKey(keys.signPrivate)).toString("base64");
}

export function isSignedRequest(
  keys: PublicKeys,
  time: string | null,
  body: string,
  signature: string | null,
  now = Date.now(),
) {
  if (!keys.sign || !time || !signature) return false;
  if (!(Math.abs(now - Number(time)) < 120_000)) return false;
  return crypto.verify(
    null,
    message(time, body),
    publicKey(keys.sign),
    Buffer.from(signature, "base64"),
  );
}

function secretFor(shared: Buffer, ephemeral: Buffer) {
  return Buffer.from(crypto.hkdfSync("sha256", shared, ephemeral, "lethela-handover", 32));
}

export function seal(keys: PublicKeys, data: Buffer) {
  const once = crypto.generateKeyPairSync("x25519");
  const head = once.publicKey.export({ format: "der", type: "spki" });
  const shared = crypto.diffieHellman({
    privateKey: once.privateKey,
    publicKey: publicKey(keys.seal),
  });
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", secretFor(shared, head), iv);
  const body = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([head, iv, cipher.getAuthTag(), body]);
}

export function open(keys: PrivateKeys, sealed: Buffer) {
  const head = sealed.subarray(0, 44); // an X25519 public key in this form is always 44 bytes
  const shared = crypto.diffieHellman({
    privateKey: privateKey(keys.sealPrivate),
    publicKey: crypto.createPublicKey({ key: head, format: "der", type: "spki" }),
  });
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    secretFor(shared, head),
    sealed.subarray(44, 56),
  );
  decipher.setAuthTag(sealed.subarray(56, 72));
  return Buffer.concat([decipher.update(sealed.subarray(72)), decipher.final()]);
}
