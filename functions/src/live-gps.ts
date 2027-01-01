import {status,type Ledger} from "./log-up-state";
import {createHash,randomBytes} from "node:crypto";
import type {DocumentReference,Transaction} from "firebase-admin/firestore";
import {current,InvalidGame,type Game} from "./game";
import {LogUpError} from "./log-up";
import {runnerGrid,visible,type Feed} from "./visibility";

type Team={members:string[];name:string;hunter:boolean};
type Plan={log?:Ledger;published:Team[];game?:Game;activeFrom?:number};
type Registry={devices:Record<string,string>;seed?:string;detectionMode?:string;monitorFrom?:number};
type Task={archiveConsent?:unknown;logUpConsent?:unknown;command?:unknown;consent?:unknown;share?:unknown;format?:unknown;fine?:unknown;manage?:unknown};
const key=()=>randomBytes(16).toString("hex");
const registry=(event:DocumentReference)=>event.collection("setup").doc("liveGps");
const devices=(event:DocumentReference)=>event.collection("owntracksTrials");
const denied=():never=>{throw new LogUpError(403,"gps_denied");};
const policy={share:true,format:"mesh",fine:500};

function validDevice(row:FirebaseFirestore.DocumentData|undefined,uid:string,now:number){
  return row?.liveEvent===true && row.owner===uid && row.active===true && row.consent===true &&
    row.share===true && row.format===policy.format && row.fine===policy.fine && row.end*1000>now;
}

export function liveGpsStore(event:DocumentReference, clock = Date.now){
  return async(uid:string,operator:boolean,input:Task)=>{
    const {command,manage}=input;
    if(manage && (!operator || command!=="health"))return denied();
    return event.firestore.runTransaction(async tx=>{
      const plan=(await tx.get(event.collection("setup").doc("teams"))).data() as Plan|undefined;
      const members=plan?.published.flatMap(t=>t.members)??[];
      const ref=registry(event);
      const data=(await tx.get(ref)).data() as Registry|undefined;
      const ids=data?.devices??{},old=ids[uid];
      const now=clock();
      // 編成から外れた本人も発行済み端末を失効できる。
      if(!manage && !members.includes(uid) && !old)return denied();
      if(command==="health"){
        const rows=await Promise.all((manage?members:[uid]).map(async id=>{
          const name=manage?(await tx.get(event.collection("participants").doc(id))).get("name"):"自分";
          const row=ids[id]?(await tx.get(devices(event).doc(ids[id]))).data():undefined;
          const enabled=validDevice(row,id,now);
          const fix=enabled?row?.latest:undefined;
          return {name,own:id===uid,enabled,measuredAt:fix?.measuredAt??null,receivedAt:fix?.receivedAt??null,
            accuracy:fix?.accuracy??null,battery:fix?.battery??null};
        }));
        return {rows,now};
      }
      // 実行権限は作成・更新のみ。資格と測位データを丸ごと失効記録に置き換える。
      const revoke=()=>tx.set(devices(event).doc(old),{active:false,consent:false,expiresAt:new Date(now)});
      if(command==="withdraw"){
        if(old){revoke();delete ids[uid];tx.set(ref,{...data,devices:ids});}
        return {withdrawn:true};
      }
      if(command!=="issue" || !members.includes(uid) || input.consent!==true || input.share!==true ||
        input.format!==policy.format || input.fine!==policy.fine)return denied();
      if(plan?.game && current(plan.game,now).end)throw new InvalidGame();
      const device=key(),password=randomBytes(32).toString("base64url");
      const start=Math.ceil(now/1000),end=start+30*86400;
      if(old)revoke();
      const gpsAt=data?.detectionMode==="gps"||data?.detectionMode==="both"?start+181:null;
      tx.create(devices(event).doc(device),{gpsAt,alertAt:gpsAt,liveEvent:true,round:event.id,owner:uid,...policy,
        active:true,consent:true,archiveConsent:input.archiveConsent===true,logUpConsent:input.logUpConsent===true,consentedAt:now,start,end,expiresAt:new Date(end*1000),
        hash:createHash("sha256").update(password).digest("hex"),count:0,maxGap:0,maxDelay:0});
      tx.set(ref,{...data,seed:data?.seed??key(),devices:{...ids,[uid]:device}});
      return {device,password};
    });
  };
}

export async function liveMarkers(tx:Transaction,event:DocumentReference,plan:Plan,uid:string,manage:boolean,now:number){
  const {game,activeFrom}=plan;
  if(!game || !activeFrom || game.runningSince===null || current(game,now).end)return [];
  const data=(await tx.get(registry(event))).data() as Registry|undefined;
  if(!data?.seed || (!manage && !data.devices[uid]))return [];
  const seed=data.seed;
  const sides=plan.published.map((t,i)=>({...t,hunter:t.hunter || game.caught.includes(i)}));
  const owners=sides.flatMap(t=>t.members).filter(id=>data.devices[id]);
  if(!owners.length)return [];
  const rows=await tx.getAll(...owners.map(id=>devices(event).doc(data.devices[id])));
  const feeds=new Map<string,Feed>();
  const consented=new Set<string>();
  rows.forEach((doc,i)=>{
    const row=doc.data();
    if(row && row.round===event.id && validDevice(row,owners[i],now)){
      if(row.logUpConsent===true)consented.add(owners[i]);
      feeds.set(owners[i],{latest:row.latest,slots:row.slots,separatedSince:row.separatedSince});
    }
  });
  if(!manage && !feeds.has(uid))return [];
  const hunter=sides.some(t=>t.hunter && t.members.includes(uid));
  return visible(sides,feeds,uid,manage,Math.floor(now/1000),Math.ceil(activeFrom/1000),(team,epoch,extended,member)=>{
    const pick=createHash("sha256").update(seed+":"+team+":"+epoch).digest().readUInt32BE();
    const normal=runnerGrid(policy.fine,hunter,pick,extended);
    if(!consented.has(sides[team].members[member]))return normal;
    return Math.min(normal,status(plan,team,now).penalty?.mesh??normal);
  });
}
