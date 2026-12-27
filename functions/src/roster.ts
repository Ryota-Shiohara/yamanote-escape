import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore, type Firestore } from "firebase-admin/firestore";
import { defineSecret } from "firebase-functions/params";
import { onRequest } from "firebase-functions/v2/https";
import { firstEvent, origin } from "./discord";

type Person = { name: string; username: string };
type Store = {
  registered: (uid: string) => Promise<boolean>;
  register: (uid: string, person: Person) => Promise<void>;
  list: () => Promise<Person[]>;
};

export function firestoreRoster(db: Firestore): Store {
  const participants = db.collection("events").doc(firstEvent.id).collection("participants");
  return {
    registered: async uid => (await participants.doc(uid).get()).exists,
    register: async (uid, person) => {
      try {
        await participants.doc(uid).create({ ...person, joinedAt: FieldValue.serverTimestamp() });
      } catch (error) {
        // gRPC ALREADY_EXISTS。連打・通信再試行では最初の登録内容を維持する。
        if ((error as { code?: number })?.code !== 6) throw error;
      }
    },
    list: async () => {
      const rows = await participants.orderBy("joinedAt").select("name", "username").get();
      return rows.docs.map(doc => ({ name: doc.get("name"), username: doc.get("username") }));
    },
  };
}

type Dependencies = {
  verify: (token: string) => Promise<{ uid: string; firebase: { sign_in_provider: string } }>;
  request: typeof fetch;
  bot: string;
  store: Store;
};

export async function handleRoster(action: unknown, authorization: string | undefined, deps: Dependencies) {
  const failure = (status: number, error: string) => ({ status, body: { error } });
  if (action !== "status" && action !== "join" && action !== "list") return failure(400, "invalid");
  const bearer = /^Bearer ([^\s]+)$/.exec(authorization ?? "");
  const unauthorized = failure(401, "login_required");
  if (!bearer) return unauthorized;
  let uid: string;
  try {
    const user = await deps.verify(bearer[1]);
    if (user.firebase.sign_in_provider !== "custom" || !/^discord:[1-9]\d{16,19}$/.test(user.uid))
      return unauthorized;
    uid = user.uid;
  } catch {
    return unauthorized;
  }
  const unavailable = failure(503, "unavailable");
  if (!deps.bot) return unavailable;
  try {
    const id = uid.slice("discord:".length);
    const url = `https://discord.com/api/v10/guilds/${firstEvent.guildId}/members/${id}`;
    const response = await deps.request(url, {
      headers: { Authorization: "Bot " + deps.bot }, redirect: "error", signal: AbortSignal.timeout(8000),
    });
    if (response.status === 404 && (await response.json()).code === 10007)
      return failure(403, "membership_required");
    if (!response.ok) return unavailable;
    const member = await response.json();
    if (member.user?.id !== id || !Array.isArray(member.roles) ||
        !member.roles.every((role: unknown) => typeof role === "string")) return unavailable;
    const operator = member.roles.includes(firstEvent.operatorRoleId);
    if (action === "list") {
      if (!operator) return failure(403, "operator_required");
      return { status: 200, body: { participants: await deps.store.list() } };
    }
    const username = member.user.username;
    const name = member.nick || member.user.global_name || username;
    if (typeof name !== "string" || typeof username !== "string" || !username) return unavailable;
    if (action === "join") await deps.store.register(uid, { name, username });
    const joined = action === "join" || await deps.store.registered(uid);
    return { status: 200, body: { name, username, operator, joined } };
  } catch {
    return unavailable;
  }
}

const botToken = defineSecret("DISCORD_BOT_TOKEN");

export const eventRoster = onRequest({
  region: "asia-northeast1", maxInstances: 2, secrets: [botToken],
  serviceAccount: "event-roster@yamanote-escape.iam.gserviceaccount.com",
}, async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  if (req.method !== "POST" || req.get("origin") !== origin ||
      !req.is("application/json") || req.originalUrl.includes("?")) {
    res.status(403).end();
    return;
  }
  const app = getApps()[0] ?? initializeApp();
  const result = await handleRoster(req.body?.action, req.get("authorization"), {
    verify: token => getAuth(app).verifyIdToken(token),
    store: firestoreRoster(getFirestore(app)), request: fetch, bot: botToken.value(),
  });
  res.status(result.status).json(result.body);
});
