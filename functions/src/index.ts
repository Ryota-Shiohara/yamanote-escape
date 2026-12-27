export { eventRoster } from "./roster";
export { discordLogin } from "./login";
import { onRequest } from "firebase-functions/v2/https";
import { receive } from "./receive";

// 架空の端末1台だけを扱う。プロセスをまたぐ保存・同期は行わない。
const authorization = "Basic " + Buffer.from("demo:fixture").toString("base64");
let latest: number | undefined;

export const owntracksLab = onRequest({ region: "asia-northeast1" }, (req, res) => {
  res.set("Cache-Control", "no-store");
  if (process.env.FUNCTIONS_EMULATOR !== "true" ||
      process.env.GCLOUD_PROJECT !== "demo-yamanote-escape") {
    res.status(404).end();
    return;
  }
  if (req.method !== "POST") {
    res.set("Allow", "POST").status(405).end();
    return;
  }
  if (req.get("authorization") !== authorization) {
    res.set("WWW-Authenticate", 'Basic realm="demo"').status(401).end();
    return;
  }
  if (!req.is("application/json")) {
    res.status(415).end();
    return;
  }

  const now = Math.floor(Date.now() / 1000);
  const session = { active: true, consent: true, start: now - 3600, end: now + 1 };
  const outcome = receive(req.body, session, now, latest);
  if (outcome.result === "accepted") latest = outcome.fix.measuredAt;
  res.set("X-Lab-Result", outcome.result);
  res.status(outcome.result === "invalid" ? 400 : 200).json([]);
});
