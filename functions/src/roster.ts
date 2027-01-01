import {botSettings} from "./bot-settings";
import {verifyDestination} from "./notices";
import {liveGpsStore} from "./live-gps";
import {profileStore,type ProfileTask} from "./profiles";
import {missionStore} from "./mission-store";
import {logUpStore,LogUpError,type LogUpInput} from "./log-up";
import { roomStore, Forbidden, type RoomInput } from "./rooms";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore, type Firestore } from "firebase-admin/firestore";
import { defineSecret } from "firebase-functions/params";
import { onRequest } from "firebase-functions/v2/https";
import { firstEvent, origin } from "./discord";

import { Conflict, InvalidGame } from "./game";
import { Closed, Invalid, teamStore, type Person } from "./teams";
import { demoStore, demoNotice, demoDestination, Full, type DemoInput } from "./demos";
import { InvalidDemo } from "./simulation";
import {resultStore,type Task} from './result-store';
type Store = {
  results:ReturnType<typeof resultStore>;
  discord:ReturnType<typeof botSettings>;
  gps: ReturnType<typeof liveGpsStore>;
  profiles: ReturnType<typeof profileStore>;
  missions: ReturnType<typeof missionStore>;
  logUp: ReturnType<typeof logUpStore>;
  rooms: ReturnType<typeof roomStore>;
  demos: ReturnType<typeof demoStore>;
  demoDestination: (text?:unknown)=>Promise<{channel:string;player:string}>;
  registered: (uid: string) => Promise<boolean>;
  register: (uid: string, person: Person) => Promise<void>;
  teams: ReturnType<typeof teamStore>;
};

export function firestoreRoster(db: Firestore, clock = Date.now, random = Math.random): Store {
  const event = db.collection("events").doc(firstEvent.id);
  const participants = event.collection("participants");
  return {
    results:resultStore(event,clock),discord:botSettings(event),gps:liveGpsStore(event,clock),
    profiles:profileStore(event),
    registered: async uid => (await participants.doc(uid).get()).exists,
    register: async (uid, person) => {
      await db.runTransaction(async tx => {
        const row = participants.doc(uid);
        if ((await tx.get(row)).exists) return;
        if ((await tx.get(event.collection("setup").doc("teams"))).get("game")) throw new Closed();
        tx.create(row, { ...person, joinedAt: FieldValue.serverTimestamp() });
      });
    },
    missions: missionStore(event,clock),
    logUp: logUpStore(event,clock),
    rooms: roomStore(event),
    demos: demoStore(db, firstEvent.id),demoDestination:text=>demoDestination(event,text),
    teams: teamStore(event, firstEvent.teamSize,clock,random),
  };
}

type Dependencies = {
  verify: (token: string) => Promise<{ uid: string; firebase: { sign_in_provider: string } }>;
  request: typeof fetch;
  bot: string;
  store: Store;
};

export async function handleRoster(action: unknown, authorization: string | undefined, deps: Dependencies, input: RoomInput & DemoInput & LogUpInput & {name?: unknown; teams?: unknown; revision?: unknown} = {}) {
  const failure = (status: number, error: string) => ({ status, body: { error } });
  if (typeof action !== "string" || !["results","discord","status","join","list","save","publish","rename","live","scan","control","demo","room","log_up","mission","profile","gps"].includes(action)) return failure(400, "invalid");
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
    if(action==='results')return {status:200,body:await deps.store.results(uid,operator,input as unknown as Task)};
    if(action==="discord"){
      if(!operator)return failure(403,"operator_required");
      return {status:200,body:await deps.store.discord(input)};
    }
    if(action==="gps")return {status:200,body:await deps.store.gps(uid,operator,input)};
    if(action==="profile")return {status:200,body:await deps.store.profiles(uid,operator,input as ProfileTask)};
    if (action === "mission") return {status:200,body:await deps.store.missions(uid,operator,input,deps)};
    if (action === "log_up") return {status:200,body:await deps.store.logUp(uid,operator,input)};
    if (action === "demo") {
      if (!operator) return failure(403, "operator_required");
      if(input.command==="notify"){
        const {channel,player}=await deps.store.demoDestination(input.text);
        return {status:200,body:await demoNotice({...input,channel},deps,player)};
      }
      if(input.command==="verify"){
        const channels=await Promise.all([deps.store.demoDestination(),deps.store.demoDestination("鬼 1組 ／ 逃走 1組"),deps.store.demoDestination("LOG UP の受付が始まりました。"),deps.store.demoDestination("TEAM 01 ミッション 1 達成")]);
        await Promise.all(channels.map(({channel})=>verifyDestination(deps,channel)));
        return {status:200,body:{verified:true}};
      }
      return { status: 200, body: await deps.store.demos(input) };
    }
    if (action === "scan") return {status:200,body:await deps.store.teams.control(uid,{},input)};
    if (action === "control") {
      if (!operator) return failure(403, "operator_required");
      return { status: 200, body: await deps.store.teams.control(uid, input) };
    }
    if (action === "live") {
      if (input.command === "admin" && !operator) return failure(403, "operator_required");
      const body = await deps.store.teams.live(uid, operator && input.command === "admin");
      return body ? { status: 200, body } : failure(403, "assignment_required");
    }
    if (action === "list" || action === "save" || action === "publish") {
      if (!operator) return failure(403, "operator_required");
      if (action !== "list") await deps.store.teams.edit(input, action === "publish");
      return { status: 200, body: await deps.store.teams.admin() };
    }
    const username = member.user.username;
    const name = member.nick || member.user.global_name || username;
    if (typeof name !== "string" || typeof username !== "string" || !username) return unavailable;
    if (action === "room") return {status:200,body:await deps.store.rooms({uid,name,operator},input,{bot:deps.bot,request:deps.request})};
    if (action === "join") await deps.store.register(uid, { name, username });
    const joined = action === "join" || await deps.store.registered(uid);
    if (action === "rename") {
      if (!joined) return failure(403, "registration_required");
      await deps.store.teams.rename(uid, input);
    }
    const team = joined ? await deps.store.teams.mine(uid) : null;
    const closed = !team && await deps.store.teams.closed();
    return { status: 200, body: { name, username, operator, joined, team, closed } };
  } catch (error) {
    if (error instanceof LogUpError) return failure(error.status,error.message);
    if (error instanceof Forbidden) return failure(403, "room_denied");
    if (error instanceof InvalidDemo) return failure(400, "invalid_demo");
    if (error instanceof Full) return failure(409, "library_full");
    if (error instanceof Closed) return failure(409, "closed");
    if (error instanceof InvalidGame) return failure(400, "invalid_game");
    if (error instanceof Conflict) return failure(409, "conflict");
    if (error instanceof Invalid) return failure(400, "invalid_teams");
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
  }, req.body);
  res.status(result.status).json(result.body);
});
