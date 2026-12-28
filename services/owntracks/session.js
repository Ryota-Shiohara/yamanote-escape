import { Firestore } from "@google-cloud/firestore";
import { createHash, timingSafeEqual } from "node:crypto";

export const collection = "owntracksTrials";
export const nowSeconds = () => Math.floor(Date.now() / 1000);
export const digest = secret => createHash("sha256").update(secret).digest();
export const validId = id => typeof id === "string" && /^[a-f0-9]{32}$/.test(id);

export function connect() {
  const emulator = process.env.FIRESTORE_EMULATOR_HOST;
  if (emulator && !/^127\.0\.0\.1:\d+$/.test(emulator)) throw new Error("ローカル環境を確認してください");
  return new Firestore({
    projectId: emulator ? "demo-yamanote-escape" : "yamanote-escape",
    ignoreUndefinedProperties: true,
  });
}

export function credentials(header) {
  const match = /^Basic ([A-Za-z0-9+/]{100,104}={0,2})$/i.exec(header ?? "");
  if (!match) return;
  const decoded = Buffer.from(match[1], "base64");
  if (decoded.toString("base64") !== match[1]) return;
  const [id, secret, ...extra] = decoded.toString("utf8").split(":");
  if (extra.length) return;
  return deviceCredentials(id, secret);
}

export function deviceCredentials(id, secret) {
  if (!validId(id) || typeof secret !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(secret)) return;
  const candidate = digest(secret);
  return {
    id,
    matches: hash => typeof hash === "string" && /^[a-f0-9]{64}$/.test(hash) &&
      timingSafeEqual(candidate, Buffer.from(hash, "hex")),
  };
}
