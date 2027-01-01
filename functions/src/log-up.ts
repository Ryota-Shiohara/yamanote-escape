import {due,hourOf,roundId,hourMs,schedule,settle,rules,points,type Ledger,type Rules} from "./log-up-state";
import {Timestamp, type DocumentReference} from "firebase-admin/firestore";
import {current, type Game} from "./game";
import {logUpPhotoBytes,logUpPhotoDimension} from "./log-up-photo";

export type LogUpInput = {
  command?: unknown; round?: unknown; team?: unknown; photos?: unknown; location?: unknown;
};
export class LogUpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
const reject = () => { throw new LogUpError(400, "invalid_log_up"); };

// ベースラインJPEGだけを受け付け、アプリケーション領域とコメントを保存前に除く。
export function cleanPhoto(value: unknown): Buffer {
  if (typeof value !== "string" || value.length > Math.ceil(logUpPhotoBytes / 3) * 4 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return reject();
  const bytes = Buffer.from(value,"base64");
  if (bytes.length > logUpPhotoBytes || bytes[0] !== 255 || bytes[1] !== 216) return reject();
  const parts = [bytes.subarray(0,2)];
  let frame = false;
  let i = 2;
  while (i+4 <= bytes.length) {
    if (bytes[i] !== 255) return reject();
    const marker = bytes[i+1];
    const length = bytes.readUInt16BE(i+2);
    const end = i+2+length;
    if (length < 2 || end > bytes.length) return reject();
    if (marker === 0xc0) {
      if (frame || length < 11 || bytes[i+4] !== 8 ||
          ![bytes.readUInt16BE(i+5),bytes.readUInt16BE(i+7)].every(n=>n>0 && n<=logUpPhotoDimension)) return reject();
      frame = true;
    }
    if (marker === 0xda) {
      if (!frame) return reject();
      for (let j=end;j<bytes.length-1;j++) {
        if (bytes[j] !== 255) continue;
        const next = bytes[++j];
        if (next === 217 && j === bytes.length-1) return Buffer.concat([...parts,bytes.subarray(i)]);
        if (next !== 0 && (next < 208 || next > 215)) return reject();
      }
      return reject();
    }
    if (!(marker >= 0xe0 && marker <= 0xef) && marker !== 0xfe) {
      if (![0xc0,0xc4,0xdb,0xdd].includes(marker)) return reject();
      parts.push(bytes.subarray(i,end));
    }
    i=end;
  }
  return reject();
}

export function locationOf(value: unknown, now: number) {
  if (value == null) return null;
  if (typeof value !== "object") return reject();
  const {latitude,longitude,accuracy,capturedAt} = value as Record<string,unknown>;
  if (typeof latitude !== "number" || !(latitude>=-90 && latitude<=90) ||
      typeof longitude !== "number" || !(longitude>=-180 && longitude<=180) ||
      typeof accuracy !== "number" || !(accuracy>=0 && accuracy<=10000) ||
      typeof capturedAt !== "number" || !Number.isSafeInteger(capturedAt) || capturedAt>now+30000 || capturedAt<now-86400000) return reject();
  return {latitude,longitude,accuracy,capturedAt};
}

type Team = {hunter:boolean;id:string;name:string;members:string[]};
type Round = {hour:number;closesAt:number};
type Config = {rules?:Partial<Rules>;photoDays:number;locationDays:number;shareAfterEnd?:boolean};
const day = 86400000;
const validDays = (days:number) => Number.isInteger(days) && days>=1 && days<=90;
const validRound = (value:unknown): value is string => typeof value==="string" && /^\d{8,10}$/.test(value);

type Plan={published:Team[];game?:Game;log?:Ledger;autoAt?:number};

// Bot からのみ実行。HTTP の入力では自動開催権限を指定できない。
export function autoOpen(event:DocumentReference,clock=Date.now,random=Math.random){
  return store(event,clock,true,random)("",true,{command:"open"});
}
export function logUpStore(event:DocumentReference,clock=Date.now){
  return store(event,clock,false);
}
function store(event:DocumentReference,clock:()=>number,automatic:boolean,random=Math.random) {
  const rounds = event.collection("logUpRounds");
  const latestRounds = rounds.orderBy("hour","desc");
  const teams = event.collection("setup").doc("teams");
  const settings = event.collection("setup").doc("logUp");
  return async (uid:string,operator:boolean,input:LogUpInput) => {
    const command = input.command;
    if (typeof command!=="string" || !["list","photo","submit","open","rescue"].includes(command)) return reject();
    const received = clock();
    const photos = command==="submit" && Array.isArray(input.photos) && input.photos.length===2
      ? input.photos.map(cleanPhoto) : null;
    if (command==="submit" && !photos) return reject();
    const position = command==="submit" ? locationOf(input.location,received) : null;
    return event.firestore.runTransaction(async tx=>{
      const plan = (await tx.get(teams)).data() as (Plan & {archive?:boolean})|undefined;
      const now=clock();
      if(!plan || !plan.published)throw new LogUpError(409,"log_up_closed");
      settle(plan,now);
      const published = plan?.published ?? [];
      const own = published.find(team=>team.members.includes(uid));
      if (!own && !operator) throw new LogUpError(403,"assignment_required");
      const game = plan?.game && current(plan.game,now);
      const config = (await tx.get(settings)).data() as Config|undefined;
      if(plan.archive&&game?.end&&!operator)throw new LogUpError(409,'log_up_closed');
      const configured = plan.archive || !!config && validDays(config.photoDays) && validDays(config.locationDays);
      if (command==="open") {
        if(automatic && !due(plan,now))return {};
        if (!operator) throw new LogUpError(403,"operator_required");
        if (!game || game.end || game.runningSince===null) throw new LogUpError(409,"log_up_closed");
        const hour=hourOf(now);
        const ref=rounds.doc(roundId(hour));
        const exists=(await tx.get(ref)).exists;
        if(automatic){
          const expired=now>hourOf(plan.autoAt!)*hourMs+600000;
          tx.update(teams,{autoAt:schedule(expired?now:hour*hourMs+600001,random)});
          if(expired || exists || !configured)return {};
        }else if(exists)throw new LogUpError(409,"round_exists");
        if(!configured)throw new LogUpError(409,"log_up_closed");
        const closesAt=now+180000;
        const log=plan.log??{rounds:{},missions:{},rules:rules(config?.rules)};
        log.rounds[ref.id]={openedAt:now,closesAt,posts:{}};
        tx.update(teams,{log});
        tx.create(ref,{hour,openedAt:now,closesAt,automatic});
        return {};
      }
      if (command==="list") {
        const list = await tx.get(latestRounds.limit(30));
        return {configured,now,teams:published.map(({id,name})=>({id,name})),shareAfterEnd:config?.shareAfterEnd===true,rounds:await Promise.all(list.docs.map(async (row,index)=>{
          const round = row.data() as Round;
          const record=plan.log?.rounds[row.id];
          const posts = await tx.get(row.ref.collection("logUpPosts").select("expiresAt","postedAt","late"));
          const items = await Promise.all(posts.docs.filter(p=>(p.get('expiresAt')?.toMillis()??Infinity)>now).map(async p=>{
            const team = published.find(t=>t.id===p.id);
            const allowed = operator || own?.id===p.id || (game?.end && config?.shareAfterEnd===true);
            const place = allowed ? await tx.get(row.ref.collection("logUpLocations").doc(p.id)) : null;
            const i=published.indexOf(team!);
            const entry=record?.posts[i];
            return {rescued:!!entry?.rescuedAt,points:record?.required && plan.log?points(record,i,plan.log.rules):null,
              canRescue:operator && entry?.late && !entry.rescuedAt && !!record?.required?.includes(i) && !game?.end && game?.runningSince!==null,
              team:p.id,name:team?.name ?? "チーム",postedAt:p.get("postedAt"),late:p.get("late")===true,
              location:place?.exists && (place.get('expiresAt')?.toMillis()??Infinity)>now ? place.get("position") : null};
          }));
          return {id:row.id,hour:round.hour,closesAt:record?.closesAt??round.closesAt,
            required:record?.required?.map(i=>published[i].id),submitted:Object.keys(record?.posts??{}).map(i=>published[Number(i)].id),posts:items,canPost:configured && !!own && !!game && !game.end &&
            game.runningSince!==null && (now<round.closesAt || index===0) && !posts.docs.some(p=>p.id===own.id)};
        }))};
      }
      if (!validRound(input.round)) return reject();
      const ref = rounds.doc(input.round);
      if (command==="photo") {
        if (typeof input.team!=="string" || !published.some(t=>t.id===input.team)) return reject();
        const post = await tx.get(ref.collection("logUpPosts").doc(input.team));
        if (!post.exists || post.get('expiresAt')?.toMillis()<=now) throw new LogUpError(404,"photo_expired");
        return {photos:(post.get("photos") as Buffer[]).map(photo=>photo.toString("base64"))};
      }
      const record=plan.log?.rounds[ref.id];
      if(command==="rescue"){
        if(!operator)throw new LogUpError(403,"operator_required");
        const i=published.findIndex(t=>t.id===input.team);
        const entry=record?.posts[i];
        if(!game || game.end || game.runningSince===null || !entry?.late || !record?.required?.includes(i))
          throw new LogUpError(409,"log_up_closed");
        if(!entry.rescuedAt){
          entry.rescuedAt=now;
          tx.update(teams,{log:plan.log});
        }
        return {};
      }
      if (!own || !configured || !game || game.end || game.runningSince===null) throw new LogUpError(409,"log_up_closed");
      const round = await tx.get(ref);
      if (!round.exists || received<(round.get("openedAt")??0)) throw new LogUpError(409,"log_up_closed");
      const closesAt=record?.closesAt??round.get("closesAt");
      const late=received>=closesAt;
      if ((late || now>=closesAt) && (await tx.get(latestRounds.limit(1))).docs[0]?.id!==round.id)
        throw new LogUpError(409,"log_up_closed");
      const post = ref.collection("logUpPosts").doc(own.id);
      const i=published.indexOf(own);
      if (record?.posts[i] || (await tx.get(post)).exists) throw new LogUpError(409,"already_posted");
      if(record){
        record.posts[i]={postedAt:received,late};
        tx.update(teams,{log:plan.log});
      }
      tx.create(post,{postedAt:received,late,photos,...(plan.archive?{archive:true,author:uid}:{expiresAt:Timestamp.fromMillis(now+config!.photoDays*day)})});
      if (position) tx.create(ref.collection("logUpLocations").doc(own.id),{
        position,...(plan.archive?{archive:true}:{expiresAt:Timestamp.fromMillis(now+Math.min(config!.locationDays,config!.photoDays)*day)}),
      });
      return {};
    });
  };
}
