import type {DocumentReference} from "firebase-admin/firestore";
import {InvalidGame,Conflict} from "./game";

export const flags=["sync","start","pause","capture","end","timeLeft","result","logup","voice","emergency","gps","pair"] as const;
export function detectionMode(enabled:string[]){
  return enabled.includes("gps")?(enabled.includes("pair")?"both":"gps"):(enabled.includes("pair")?"pair":"off");
}
export function botSettings(event:DocumentReference){
  const config=event.collection("setup").doc("discordConfig");
  const runtime=event.collection("setup").doc("discordBot");
  return async(input:{command?:unknown;revision?:unknown;enabled?:unknown;manual?:unknown;detectionMode?:unknown})=>{
    return event.firestore.runTransaction(async tx=>{
      const snap=await tx.get(config);
      const status=await tx.get(runtime);
      const revision=snap.get("revision")??0;
      const resources=Object.keys(status.get("ids")??{});
      const numbers:Record<string,number>=status.get("numbers")??{};
      const teamNumbers=Object.fromEntries(Object.entries(numbers).filter(([key,n])=>
        /^team_[a-z0-9-]+$/.test(key)&&Number.isSafeInteger(n)&&n>0));
      const result={resources,teamNumbers,checked:status.get("checked")??0,error:Boolean(status.get("error")),active:status.get("active")===true};
      if(input.command==="list")return {...result,detectionMode:snap.get("detectionMode")??"off",revision,enabled:snap.get("enabled")??["sync"],manual:snap.get("manual")??[]};
      if(input.command!=="save"||!Array.isArray(input.enabled)||!Array.isArray(input.manual)||
        input.enabled.length>flags.length||input.manual.length>resources.length||
        !input.enabled.every(k=>flags.includes(k))||!input.manual.every(k=>resources.includes(k)))throw new InvalidGame();
      if(input.revision!==revision)throw new Conflict();
      const mode=input.detectionMode===undefined?detectionMode(input.enabled):input.detectionMode;
      if(mode!=="off"&&mode!=="gps"&&mode!=="pair"&&mode!=="both")throw new InvalidGame();
      const enabled=input.enabled.filter(k=>k!=="gps"&&k!=="pair");
      if(mode==="gps"||mode==="both")enabled.push("gps");
      if(mode==="pair"||mode==="both")enabled.push("pair");
      const data={revision:revision+1,enabled,manual:input.manual,detectionMode:mode};
      // 受信時に必ず読む登録簿に検知モードを同じトランザクションで反映する。
      if(mode!==snap.get("detectionMode")){
        const registry=event.collection("setup").doc("liveGps");
        const existing=(await tx.get(registry)).data();
        const devices:Record<string,string>=existing?.devices??{};
        const monitorFrom=Date.now();
        const gpsAt=enabled.includes("gps")?Math.ceil(monitorFrom/1000)+181:null;
        const refs=Object.values(devices).map(id=>event.collection("owntracksTrials").doc(id));
        // TTLで削除された端末は復元しない。新しい期間には過去の離脱を持ち越さない。
        if(refs.length){
          const rows=await tx.getAll(...refs,{fieldMask:["active","consent","owner","liveEvent"]});
          for(const row of rows)if(row.get("active")&&row.get("consent")&&row.get("liveEvent")&&devices[row.get("owner")]===row.id){
            tx.update(row.ref,{gpsAt,pairAt:null,alertAt:gpsAt,separatedSince:null,partnerId:null});
          }
        }
        tx.set(registry,{...existing,devices,monitorFrom,detectionMode:mode});
      }
      tx.set(config,data);
      return {...result,...data};
    });
  };
}
