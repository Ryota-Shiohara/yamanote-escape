import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { defineSecret } from "firebase-functions/params";
import { begin, finish, origin } from "./discord";

import { onRequest } from "firebase-functions/v2/https";

const discordSecret = defineSecret("DISCORD_CLIENT_SECRET");

export const discordLogin = onRequest({
  region: "asia-northeast1", maxInstances: 2, secrets: [discordSecret],
  serviceAccount: "discord-login@yamanote-escape.iam.gserviceaccount.com",
}, async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  if (req.method !== "POST" || req.get("origin") !== origin ||
      !req.is("application/json") || req.originalUrl.includes("?")) {
    res.status(403).end();
    return;
  }
  // Hosting が転送する Cookie 名。ログイン処理にだけ使用する。
  const options = { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/api/discord" };
  if (req.body?.action === "start") {
    const { state, url } = begin();
    res.cookie("__session", state, { ...options, maxAge: 300000 });
    res.json({ url });
    return;
  }
  if (req.body?.action !== "finish") {
    res.status(400).end();
    return;
  }
  const cookies = (req.get("cookie") ?? "").split(/;\s*/).filter(c => c.startsWith("__session="));
  const state = cookies.length === 1 ? cookies[0].slice("__session=".length) : undefined;
  res.clearCookie("__session", options);
  const result = await finish(req.body, state, {
    secret: discordSecret.value(), request: fetch,
    mint: uid => getAuth(getApps()[0] ?? initializeApp()).createCustomToken(uid),
  });
  res.status(result.status).json(result.body);
});
