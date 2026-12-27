import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { collection, connect, digest, nowSeconds, validId } from "./session.js";

export async function issue(db, minutes, consent, now = nowSeconds()) {
  if (!consent || !Number.isInteger(minutes) || minutes < 1 || minutes > 120) {
    throw new Error("同意と検証時間を確認してください");
  }
  const id = randomBytes(16).toString("hex");
  const password = randomBytes(32).toString("base64url");
  const end = now + minutes * 60;
  await db.collection(collection).doc(id).create({
    hash: digest(password).toString("hex"), active: true, consent: true,
    start: now, end, expiresAt: new Date(end * 1000),
    count: 0, maxGap: 0, maxDelay: 0,
  });
  return { id, password, end };
}

export async function inspect(db, id, revoke = false) {
  if (!validId(id)) throw new Error("端末 ID を確認してください");
  const ref = db.collection(collection).doc(id);
  if (revoke) {
    await ref.delete();
    return { deleted: !(await ref.get()).exists };
  }
  const doc = (await ref.get()).data();
  if (!doc) return { exists: false };
  return {
    expires: new Date(doc.end * 1000).toISOString(),
    count: doc.count, maxGapSeconds: doc.maxGap, maxDelaySeconds: doc.maxDelay,
    firstBattery: doc.firstBattery, battery: doc.latest?.battery,
    accuracyMeters: doc.latest?.accuracy, measuredAt: doc.latest?.measuredAt,
    receivedAt: doc.lastReceived,
  };
}

async function main() {
  const [action, value, flag] = process.argv.slice(2);
  if (!process.stdout.isTTY || process.env.CI || process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error("管理用の対話端末で実行してください");
  }
  const db = connect();
  try {
    if (action === "issue") {
      const device = await issue(db, Number(value), flag === "--consented");
      console.log("本人の端末だけに入力してください。画面共有・転載禁止。");
      console.log("Username", device.id);
      console.log("Password", device.password);
      console.log("終了予定", new Date(device.end * 1000).toISOString());
    } else if (action === "status" || action === "revoke") {
      console.log(await inspect(db, value, action === "revoke"));
    } else {
      throw new Error("操作を確認してください");
    }
  } finally {
    await db.terminate();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => {
    console.error("操作失敗。認証・入力・同意・接続を確認してください。");
    process.exitCode = 1;
  });
}
