import { randomBytes } from "node:crypto";
import type { DocumentReference } from "firebase-admin/firestore";
import { firstEvent } from "./discord";
import { Conflict, InvalidGame, type GameEvent, type Game } from "./game";

const groups=["start","pause","capture","end","timeLeft","result"] as const;
type Group=typeof groups[number];
type Message={key:string;text:string;deadline?:number;capture?:import("./capture").CaptureDetail};
export type Delivery={channel:string;kinds:Group[];messages:Message[];batchSize?:number;remaining?:number;claim?:string;until?:number;failed?:boolean;sent?:number};
export type DiscordClient={request:typeof fetch;bot:string};

export function notices(channel:unknown,kinds:unknown):Delivery {
  if(typeof channel!=="string" || !/^[1-9]\d{16,19}$/.test(channel) || !Array.isArray(kinds) ||
    !kinds.length || kinds.length>groups.length || !kinds.every(k=>groups.includes(k))) throw new InvalidGame();
  return {channel,kinds:[...new Set<Group>(kinds)],messages:[]};
}
const text:Record<GameEvent["kind"],[Group,string]>={
  start:["start","ゲームを開始しました。"],pause:["pause","一時停止しました。安全な場所で待機してください。"],
  resume:["pause","ゲームを再開しました。"],capture:["capture","鬼に転換しました。"],correct:["capture","捕獲を訂正しました。"],
  finish:["end","運営がゲームを終了しました。"],all:["end","全組捕獲。鬼陣営の勝利です。"],time:["end","制限時間が終了しました。"],
};

// 任意の投稿文、招待先、位置、氏名、訂正理由は通知に載せない。
export function enqueue(d:Delivery,events:GameEvent[],teams:{name:string}[],captures?:Record<number,import("./capture").CaptureDetail>) {
  for (const event of events) {
    const [group,body]=text[event.kind];
    if(!d.kinds.includes(group)) continue;
    const target=event.target===undefined?"":teams[event.target]?.name;
    const label=target && /^TEAM \d{1,2}$/.test(target)?target+"　":"";
    const capture=event.kind==="capture" && event.target!==undefined && captures?.[event.target];
    d.messages.push({key:randomBytes(12).toString("hex"),text:"【テスト】"+label+body,...(capture?{capture}:{})});
  }
  trim(d);
}

// 結果不明の送信内容を先頭に固定し、同一nonceに新しい通知を混ぜない。
function trim(d:Delivery) {
  if(d.messages.length>40) {
    const keep=d.batchSize??0;
    d.messages.splice(keep,d.messages.length-40);
    d.failed=true;
  }
}
export function progress(d:Delivery,game:Game,events:GameEvent[],teams:number,now:number) {
  const before=d.remaining??game.duration;
  d.remaining=game.remaining;
  const keep=d.batchSize??0;
  d.messages=d.messages.filter((m,i)=>i<keep || !m.deadline ||
    (m.deadline>now && game.runningSince!==null && !game.end));
  const minutes=d.kinds.includes("timeLeft") && [1,5,10].find(m=>before>m*60000 && game.remaining<=m*60000);
  if(!game.end && game.runningSince!==null) {
    if(minutes && game.remaining>minutes*60000-30000) {
      d.messages.push({key:randomBytes(12).toString("hex"),text:"【テスト】残り約"+minutes+"分です。",
        deadline:now+game.remaining-(minutes*60000-30000)});
    }
  }
  if(d.kinds.includes("result") && events.some(e=>["all","time","finish"].includes(e.kind))) {
    const hunters=1+game.caught.length;
    d.messages.push({key:randomBytes(12).toString("hex"),
      text:"【テスト】終了時点　逃走 "+(teams-hunters)+"組 ／ 鬼 "+hunters+"組"});
  }
  trim(d);
  return !!minutes;
}
async function api(client:DiscordClient,path:string,body?:object) {
  return client.request("https://discord.com/api/v10/channels/"+path,{
    method:body?"POST":"GET",redirect:"error",signal:AbortSignal.timeout(5000),
    headers:{Authorization:"Bot "+client.bot,"Content-Type":"application/json"},
    ...(body?{body:JSON.stringify(body)}:{}),
  });
}
export async function verifyDestination(client:DiscordClient,channel:string) {
  if(!/^[1-9]\d{16,19}$/.test(channel)) throw new InvalidGame();
  const res=await api(client,channel);
  if(!res.ok) throw new InvalidGame();
  const info=await res.json();
  if(info.id!==channel || info.guild_id!==firstEvent.guildId || info.type!==0) throw new InvalidGame();
}

// 外部送信はトランザクション外で行い、失敗時は同じ nonce で再試行する。
export async function deliver(event:DocumentReference,id:unknown,round:unknown,client:DiscordClient,retry:boolean) {
  if(typeof id!=="string" || !/^[a-f0-9]{32}$/.test(id) || typeof round!=="string") throw new InvalidGame();
  const ref=event.collection("testGames").doc(id);
  const claim=randomBytes(12).toString("hex");
  const job=await event.firestore.runTransaction(async tx=>{
    const row=await tx.get(ref);
    const d=row.get("delivery") as Delivery|undefined;
    if(!d || row.get("round")!==round || !d.messages.length || (d.failed && !retry) || (d.until??0)>Date.now()) return;
    // 時刻通知は単独で送信し、期限切れの再送を防ぐ。
    const now=Date.now();
    const running=row.get("game.runningSince")!=null && !row.get("game.end");
    const live=d.messages.filter(m=>!m.deadline || (running && m.deadline>now));
    if(live.length!==d.messages.length) {
      if(live[0]!==d.messages[0]) delete d.batchSize;
      d.messages=live;
      if(!live.length) {
        d.failed=false;
        tx.update(ref,{delivery:d});
        return;
      }
    }
    const timed=d.messages.findIndex(m=>m.deadline!==undefined);
    d.batchSize??=timed===0?1:timed<0?Math.min(5,d.messages.length):Math.min(5,timed);
    d.claim=claim;
    d.until=now+30000;
    tx.update(ref,{delivery:d});
    return {channel:d.channel,batch:d.messages.slice(0,d.batchSize)};
  });
  if(!job) return {status:"idle"};
  let failed=false;
  try {
    await verifyDestination(client,job.channel);
    const res=await api(client,job.channel+"/messages",{
      content:job.batch.map(m=>m.text).join("\n"),nonce:job.batch[0].key,enforce_nonce:true,
      allowed_mentions:{parse:[]},
    });
    failed=!res.ok;
  } catch {failed=true;}
  await event.firestore.runTransaction(async tx=>{
    const row=await tx.get(ref);
    const d=row.get("delivery") as Delivery|undefined;
    if(!d || d.claim!==claim || row.get("round")!==round) throw new Conflict();
    if(!failed) {
      const sent=new Set(job.batch.map(m=>m.key));
      d.messages=d.messages.filter(m=>!sent.has(m.key));
      delete d.batchSize;
      d.sent=Date.now();
    }
    delete d.claim;delete d.until;
    d.failed=failed;
    tx.update(ref,{delivery:d});
  });
  return {status:failed?"failed":"sent"};
}

export async function notifyVisit(client:DiscordClient,data:{channel:string;team:string;name:string;points:number;capturedAt:number}){
  await verifyDestination(client,data.channel);
  const time=new Date(data.capturedAt+9*3600000).toISOString().slice(11,19);
  const team=data.team.replace(/[<>@*_~`|]/g,"");
  const res=await api(client,data.channel+"/messages",{
    embeds:[{title:"ミッション達成",description:team+"　"+data.name,color:0x12865c,
      fields:[{name:"獲得ポイント",value:"+"+data.points+" pt",inline:true},{name:"撮影時刻",value:time+" JST",inline:true}]}],
    allowed_mentions:{parse:[]},
  });
  if(!res.ok) throw new Error("notification_failed");
}
