import { collection, connect, credentials, nowSeconds } from "./session.js";
import { receive } from "./receive.ts";

const db = connect();

export async function ingest(db, auth, body, arrival, clock = nowSeconds) {
  const ref = db.collection(collection).doc(auth.id);
  return db.runTransaction(async tx => {
    const trial = (await tx.get(ref)).data();
    if (!trial || !auth.matches(trial.hash)) return 401;
    const now = clock();
    if (trial.consent !== true || trial.active !== true ||
        !Number.isSafeInteger(trial.start) || !Number.isSafeInteger(trial.end) ||
        arrival < trial.start || now >= trial.end || arrival >= trial.end) return 403;

    const previous = trial.latest;
    const outcome = receive(body, trial, arrival, previous?.measuredAt);
    if (outcome.result === "invalid") return 400;
    if (outcome.result !== "accepted") return 200;
    const fix = outcome.fix;
    const received = Math.max(arrival, trial.lastReceived ?? arrival);
    tx.update(ref, {
      latest: fix,
      count: trial.count + 1,
      firstBattery: trial.firstBattery ?? fix.battery ?? null,
      lastReceived: received,
      maxGap: Math.max(trial.maxGap, received - (trial.lastReceived ?? received)),
      maxDelay: Math.max(trial.maxDelay, arrival - fix.measuredAt),
    });
    return 200;
  });
}

export async function owntracks(req, res) {
  res.set("Cache-Control", "no-store");
  if (req.method !== "POST") return res.set("Allow", "POST").status(405).end();
  if (req.path !== "/" || req.originalUrl.includes("?")) return res.status(404).end();
  const auth = credentials(req.get("authorization"));
  if (!auth) return res.set("WWW-Authenticate", 'Basic realm="OwnTracks"').status(401).end();
  if (req.rawBody?.length > 16384) return res.status(413).end();
  if (!req.is("application/json")) return res.status(415).end();
  try {
    const status = await ingest(db, auth, req.body, nowSeconds());
    if (status === 401) res.set("WWW-Authenticate", 'Basic realm="OwnTracks"');
    return res.status(status).json([]);
  } catch {
    // 例外には本文や識別子が含まれる可能性がある。
    return res.set("Retry-After", "30").status(503).json([]);
  }
}
