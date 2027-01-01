import {resultSettings} from './results';
import {schedule,settle,status,rules,type Ledger} from "./log-up-state";
import {randomBytes} from "node:crypto";
import {scanCapture,type ScanInput,type CaptureDetail} from "./capture";
import {liveMarkers} from "./live-gps";
import {freeze} from "./profiles";
import { advance, Conflict, view, type Game, type Command } from "./game";
import type { DocumentReference } from "firebase-admin/firestore";

export type Person = { name: string; username: string };
type Team = { id: string; name: string; members: string[]; hunter: boolean };
type Plan = { archive?:boolean;started?:number; log?:Ledger; autoAt?:number; codes?:string[]; captures?:Record<number,CaptureDetail>;  activeFrom?:number; captureScores?:Record<number,{points:number;count:number;log?:number}>; game?: Game; revision: number; publishedRevision: number; draft: Team[] | null; published: Team[] };
export class Invalid extends Error {}
export class Closed extends Error {}

function validName(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.length > 64 ||
      /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value)) throw new Invalid();
  return value.trim();
}

// 登録者のリストはイベント内から読み直し、送信された名簿や役割は信用しない。
export function validateTeams(input: unknown, registered: Set<string>, publish: boolean, size: number): Team[] {
  if (!Array.isArray(input) || input.length > 100) throw new Invalid();
  const assigned = new Set<string>();
  const ids = new Set<string>();
  const teams = input.map(t => {
    if (!t || typeof t.id !== "string" || !/^[a-z0-9-]{1,64}$/.test(t.id) ||
        ids.has(t.id) || typeof t.hunter !== "boolean" || !Array.isArray(t.members) ||
        t.members.length > size || (publish && t.members.length !== size)) throw new Invalid();
    ids.add(t.id);
    for (const id of t.members) {
      if (!registered.has(id) || assigned.has(id)) throw new Invalid();
      assigned.add(id);
    }
    return { id: t.id, name: validName(t.name), members: t.members, hunter: t.hunter };
  });
  const hunters = teams.filter(t => t.hunter).length;
  if (hunters > 1 || (publish && (hunters !== 1 || teams.length < 2))) throw new Invalid();
  return teams;
}

function readPlan(value: FirebaseFirestore.DocumentData | undefined): Plan {
  return value ? value as Plan : { revision: 0, publishedRevision: 0, draft: null, published: [] };
}

function gameView(plan:Plan,uid:string,now:number,operator:boolean){
  settle(plan,now);
  const state={...view(plan,uid,now),archive:plan.archive===true};
  const teams=state.teams.map((team,i)=>{
    const {logPoints,penalty}=status(plan,i,now);
    return {...team,logPoints,...(operator || team.mine?{penalty:penalty??null}:{})};
  });
  // 各回で追加・確定・投稿・救済は各一度。既存の進行取得に同梱する。
  let logVersion=0;
  for(const round of Object.values(plan.log?.rounds??{})){
    logVersion+=1+Number(!!round.required);
    for(const post of Object.values(round.posts))logVersion+=post.rescuedAt?2:1;
  }
  if(plan.archive&&state.phase==='ended'&&!operator)return {...state,teams:[],end:null,history:[],logVersion:0};
  return {...state,teams,logVersion};
}

export function teamStore(event: DocumentReference, size: number, clock = Date.now, random = Math.random) {
  const ref = event.collection("setup").doc("teams");
  const participants = event.collection("participants");
  return {
    async closed() {
      return !!(await ref.get()).get("game");
    },
    async live(uid: string, operator: boolean) {
      const live=await event.firestore.runTransaction(async tx=>{
        const plan = readPlan((await tx.get(ref)).data());
        if (!operator && !plan.published.some(t => t.members.includes(uid))) return null;
        const now=clock();
        const state=gameView(plan,uid,now,operator);
        const index=state.teams.findIndex(t=>t.mine && !t.hunter);
        const markers=await liveMarkers(tx,event,plan,uid,operator,now);
        const runner=!operator && state.phase==="running" && index>=0;
        return {state:{...state,markers},runner,code:runner?plan.codes?.[index]:undefined};
      },{readOnly:true});
      if(!live?.runner)return live?.state??null;
      if(live.code)return {...live.state,code:live.code};
      // 導入前から進行中のゲームだけ初回に発行。通常のポーリングでは端末の更新をロックしない。
      return event.firestore.runTransaction(async tx=>{
        const plan=readPlan((await tx.get(ref)).data());
        const state=gameView(plan,uid,clock(),operator);
        const index=state.teams.findIndex(t=>t.mine && !t.hunter);
        if(state.phase!=="running" || index<0)throw new Conflict();
        if(!plan.codes){
          plan.codes=plan.published.map(()=>randomBytes(16).toString("hex"));
          tx.update(ref,{codes:plan.codes});
        }
        return {...state,code:plan.codes[index]};
      });
    },
    async control(uid: string, input: Command, scan?:ScanInput) {
      return event.firestore.runTransaction(async tx => {
        const plan = readPlan((await tx.get(ref)).data());
        const now = clock();
        if(scan){
          const {target,detail}=scanCapture(plan,uid,scan,now);
          input={command:"capture",target};
          plan.captures={...plan.captures,[target]:detail};
        }else if (input.revision !== plan.revision) throw new Conflict();
        const game = advance(plan.game, plan.published, input, now);
        settle(plan,now,!!game.end);
        const next = { ...plan, revision: plan.revision + 1, game };
        if(input.command==="start" || input.command==="resume"){
          next.activeFrom=now;
          next.autoAt=schedule(now,random);
        }
        if(input.command==="start"){
          const config=await tx.get(event.collection("setup").doc("logUp"));
          Object.assign(next,{resultSettings:resultSettings((await tx.get(event.collection('setup').doc('resultSettings'))).data())});
          next.archive=true;next.started=now;
          next.log={rules:rules(config.get("rules")??{}),missions:{},rounds:{}};
          next.codes=plan.published.map(()=>randomBytes(16).toString("hex"));
          await freeze(tx,event,ref,plan.published,"event");
        }
        if(input.command==="capture" && typeof input.target==="number"){
          const rows=await tx.get(event.collection("missionPosts").where("team","==",plan.published[input.target].id));
          const approved=rows.docs.filter(row=>!row.get("pending"));
          Object.assign(next,{captureScores:{...plan.captureScores,[input.target]:{
            ...(plan.archive?{log:status(plan,input.target,now).logPoints}:{}),count:approved.length,points:approved.reduce((sum,row)=>sum+row.get("points"),status(plan,input.target,now).logPoints)
          }}});
        }
        if(next.archive){
          const entry={at:now,t:game.duration-game.remaining,kind:input.command,...(input.command==='capture'?{team:input.target,...(scan?{actor:uid,by:plan.published.findIndex(t=>t.members.includes(uid))}:{})}:{})};
          tx.create(event.collection('gameEvents').doc(),entry);
          if(game.end==='all')tx.create(event.collection('gameEvents').doc(),{...entry,kind:'all'});
        }
        tx.set(ref, next);
        return gameView(next,uid,now,!scan);
      });
    },
    async admin() {
      const rows = await participants.orderBy("joinedAt").select("name", "username").get();
      const {codes,captures,autoAt,log,...plan} = readPlan((await ref.get()).data());
      return {
        participants: rows.docs.map(doc => ({ id: doc.id, name: doc.get("name"), username: doc.get("username") })),
        ...plan, locked: !!plan.game,
      };
    },
    async edit(input: {revision?: unknown; teams?: unknown}, publish: boolean) {
      await event.firestore.runTransaction(async tx => {
        const plan = readPlan((await tx.get(ref)).data());
        if (plan.game) throw new Closed();
        if (input.revision !== plan.revision) throw new Conflict();
        const members = await tx.get(participants.select());
        const teams = validateTeams(input.teams, new Set(members.docs.map(d => d.id)), publish, size);
        const revision = plan.revision + 1;
        tx.set(ref, publish
          ? { revision, publishedRevision: plan.publishedRevision + 1, draft: null, published: teams }
          : { ...plan, revision, draft: teams });
      });
    },
    async mine(uid: string) {
      const plan = readPlan((await ref.get()).data());
      const team = plan.published.find(t => t.members.includes(uid));
      if (!team) return null;
      const partner = team.members.find(id => id !== uid);
      if (!partner) throw new Invalid();
      const row = await participants.doc(partner).get();
      return { name: team.name, hunter: team.hunter, revision: plan.publishedRevision,
        partner: { name: row.get("name"), username: row.get("username") } };
    },
    async rename(uid: string, input: {name?: unknown; revision?: unknown}) {
      const name = validName(input.name);
      await event.firestore.runTransaction(async tx => {
        const plan = readPlan((await tx.get(ref)).data());
        if (plan.game) throw new Closed();
        const own = plan.published.find(t => t.members.includes(uid));
        if (!own || input.revision !== plan.publishedRevision) throw new Conflict();
        // 運営が未公開の別名を保存している場合はそのまま残す。
        const replace = (t: Team) => t.id === own.id && t.name === own.name ? { ...t, name } : t;
        tx.set(ref, {
          revision: plan.revision + 1, publishedRevision: plan.publishedRevision + 1,
          published: plan.published.map(replace), draft: plan.draft?.map(replace) ?? null,
        });
      });
    },
  };
}
