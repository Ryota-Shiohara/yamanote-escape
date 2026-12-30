import { randomUUID } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { Conflict } from "./game";
import { InvalidDemo, parseSnapshot, type Saved } from "./simulation";
import {verifyDestination,type DiscordClient} from "./notices";
import {eventPayload} from "./discord-embed";
import {starts} from "./solo";
import {nearestStation} from "./field";
import {visits,initialRule} from "./missions";

export type DemoInput = { command?: unknown; id?: unknown; revision?: unknown; snapshot?: unknown; channel?:unknown; text?:unknown; nonce?:unknown; scannedAt?:unknown };
export class Full extends Error {}

export async function demoDestination(event:FirebaseFirestore.DocumentReference,text?:unknown){
  const [bot,settings]=await Promise.all([
    event.collection("setup").doc("discordBot").get(),
    event.collection("setup").doc("discordConfig").get(),
  ]);
  const key=typeof text==="string" && /^TEAM 0[1-7] ミッション \d+ 達成$/.test(text)?"mission":
    typeof text==="string" && /^鬼 [1-7]組 ／ 逃走 [0-7]組$/.test(text)?"result":
    text==="LOG UP の受付が始まりました。"?"logup":"feed";
  const manual=settings.get("manual")??[];
  const channel=bot.get("ids")?.[key];
  if(bot.get("active")!==true || manual.some((id:string)=>[key,"cat_game","player"].includes(id)) ||
    typeof channel!=="string" || !/^[1-9]\d{16,19}$/.test(channel))throw new InvalidDemo();
  const player=bot.get("ids")?.player;
  if(typeof player!=="string" || !/^[1-9]\d{16,19}$/.test(player))throw new InvalidDemo();
  return {channel,player};
}

// 模擬イベントの定型文だけを送信する。任意の文章や位置情報は受け付けない。
export async function demoNotice(input:DemoInput,client:DiscordClient,player:string) {
  const {channel,text,nonce}=input;
  if(typeof channel!=="string" || typeof text!=="string" || typeof nonce!=="string" ||
    !/^[a-f0-9]{24}$/.test(nonce) || !/^(?:ゲーム開始|一時停止|再開|ゲーム終了|残り(?:10|5|1)分|鬼 [1-7]組 ／ 逃走 [0-7]組|TEAM 0[1-7] 捕獲・鬼に転換|TEAM 0[1-7] 捕獲訂正|TEAM 0[1-7] ミッション \d+ 達成|TEAM 0[1-7]-[12] がVCに入室|LOG UP の受付が始まりました。)$/.test(text)) throw new InvalidDemo();
  const mission=/^(TEAM 0[1-7]) ミッション (\d+) 達成$/.exec(text);
  const visit=mission && visits.find(v=>v.id===Number(mission[2]));
  if(mission && !visit)throw new InvalidDemo();
  const match=/^TEAM 0([1-7]) 捕獲・鬼に転換$/.exec(text);
  let capture:import("./capture").CaptureDetail|undefined;
  if(match){
    const scannedAt=input.scannedAt;
    if(scannedAt!==undefined && (typeof scannedAt!=="number" || !Number.isSafeInteger(scannedAt) ||
      scannedAt<0 || scannedAt>Date.now()+60000))throw new InvalidDemo();
    const [longitude,latitude]=starts[Number(match[1])-1];
    capture={scannedAt:typeof scannedAt==="number"?scannedAt:Date.now(),
      place:nearestStation({latitude,longitude})+"駅周辺\n緯度 "+latitude.toFixed(6)+"　経度 "+longitude.toFixed(6)+"\n（シミュレーション用の固定地点）"};
  }
  await verifyDestination(client,channel);
  const response=await client.request("https://discord.com/api/v10/channels/"+channel+"/messages",{
    method:"POST",redirect:"error",signal:AbortSignal.timeout(5000),
    headers:{Authorization:"Bot "+client.bot,"Content-Type":"application/json"},
    body:JSON.stringify({...mission && visit?{embeds:[{title:"ミッション達成",description:mission[1]+"　"+visit.name,color:0x12865c,fields:[{name:"獲得ポイント",value:"+"+initialRule.points+" pt"}],footer:{text:"ひとりシミュレーション"}}],allowed_mentions:{parse:[]}}:eventPayload(text,true,player,capture),nonce,enforce_nonce:true}),
  });
  if(!response.ok)throw new Error("notification_failed");
  return {sent:true};
}

// 少人数の運営向け。共有一覧を1文書に収め、削除権限を既定DB全体に追加しない。
export function demoStore(db: Firestore, eventId: string) {
  const ref = db.collection("demoLibraries").doc(eventId);
  return async ({command,id,revision,snapshot}: DemoInput) => {
    if (command==="list") return { items: (await ref.get()).get("items") ?? [] };
    if (command!=="create" && command!=="save" && command!=="remove") throw new InvalidDemo();
    const data = command==="remove" ? null : parseSnapshot(snapshot);
    return db.runTransaction(async tx=>{
      const items: Saved[] = (await tx.get(ref)).get("items") ?? [];
      if (command==="create" && items.length>=30) throw new Full();
      const old = command==="create" ? undefined : items.find(item=>item.id===id);
      if (command!=="create" && (!old || old.revision!==revision)) throw new Conflict();
      const item = data && {id:old?.id ?? randomUUID(), revision:(old?.revision ?? 0)+1,
        updated:Date.now(), snapshot:data};
      const rest = items.filter(row=>row!==old);
      tx.set(ref,{items:item ? [item,...rest] : rest});
      return {item};
    });
  };
}
