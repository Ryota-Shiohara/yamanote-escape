import { randomBytes } from "node:crypto";
import type { DocumentReference } from "firebase-admin/firestore";
import { firstEvent } from "./discord";
import { Conflict, InvalidGame, type GameEvent } from "./game";

const groups=["start","pause","capture","end"] as const;
type Group=typeof groups[number];
type Message={key:string;text:string};
export type Delivery={channel:string;kinds:Group[];messages:Message[];claim?:string;until?:number;failed?:boolean;sent?:number};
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
export function enqueue(d:Delivery,events:GameEvent[],teams:{name:string}[]) {
  for (const event of events) {
    const [group,body]=text[event.kind];
    if(!d.kinds.includes(group)) continue;
    const target=event.target===undefined?"":teams[event.target]?.name;
    const label=target && /^TEAM \d{1,2}$/.test(target)?target+"　":"";
    d.messages.push({key:randomBytes(12).toString("hex"),text:"【テスト】"+label+body});
  }
  if(d.messages.length>40) {d.messages=d.messages.slice(-40);d.failed=true;}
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
    tx.update(ref,{"delivery.claim":claim,"delivery.until":Date.now()+30000});
    return {channel:d.channel,batch:d.messages.slice(0,5)};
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
      d.sent=Date.now();
    }
    delete d.claim;delete d.until;
    d.failed=failed;
    tx.update(ref,{delivery:d});
  });
  return {status:failed?"failed":"sent"};
}
