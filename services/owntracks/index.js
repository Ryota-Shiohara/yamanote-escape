import { collection, connect, credentials, nowSeconds } from "./session.js";
import { receive } from "./receive.ts";

const db = connect();

export async function ingest(db, auth, body, arrival, clock = nowSeconds, game = false) {
  const event=db.collection("events").doc("ye-001");
  const ref = (game ? event : db).collection(collection).doc(auth.id);
  return db.runTransaction(async tx => {
    const trial = (await tx.get(ref)).data();
    if (!trial || !auth.matches(trial.hash)) return 401;
    const now = clock();
    if (trial.consent !== true || trial.active !== true ||
        !Number.isSafeInteger(trial.start) || !Number.isSafeInteger(trial.end) ||
        arrival < trial.start || now >= trial.end || arrival >= trial.end) return 403;

    if (game) {
      if (!/^[a-f0-9]{32}$/.test(trial.roomId)) return 403;
      const room=(await tx.get(event.collection("testGames").doc(trial.roomId))).data();
      if (!room?.gps || !trial.round || room.round!==trial.round || room.devices?.[trial.owner]!==auth.id ||
          !room.published?.some(team=>team.members.includes(trial.owner))) return 403;
      const g=room.game;
      const from=g ? room.activeFrom : room.scheduled;
      const until=g ? g.runningSince+g.remaining : from+room.minutes*60000;
      if (g && (g.end || g.runningSince===null) || !Number.isSafeInteger(from) || !Number.isSafeInteger(until) ||
          arrival*1000<from || Math.max(arrival,now)*1000>=until) return 403;
      // 停止中に測位され、再開後に再送された点も破棄する。
      trial.start=Math.max(trial.start,Math.ceil(from/1000));
    }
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
  if (!["/","/game"].includes(req.path) || req.originalUrl.includes("?")) return res.status(404).end();
  const auth = credentials(req.get("authorization"));
  if (!auth) return res.set("WWW-Authenticate", 'Basic realm="OwnTracks"').status(401).end();
  if (req.rawBody?.length > 16384) return res.status(413).end();
  if (!req.is("application/json")) return res.status(415).end();
  try {
    const status = await ingest(db, auth, req.body, nowSeconds(), nowSeconds, req.path==="/game");
    if (status === 401) res.set("WWW-Authenticate", 'Basic realm="OwnTracks"');
    return res.status(status).json([]);
  } catch {
    // 例外には本文や識別子が含まれる可能性がある。
    return res.set("Retry-After", "30").status(503).json([]);
  }
}
