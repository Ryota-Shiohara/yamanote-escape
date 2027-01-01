import {gzipSync,gunzipSync} from "node:zlib";
import type {DocumentReference} from "firebase-admin/firestore";
import {Conflict,current,InvalidGame} from "./game";
import {LogUpError} from "./log-up";
import {defaults,track,summarize,type Plan,type Fix,type Moment,type Status} from "./results";
import {firstEvent} from "./discord";

export type Task={action:"results";event?:string;command?:string;version?:number;flags?:Record<number,Status>;reason?:string;index?:number;round?:string;team?:number;visit?:number};
function denied():never{throw new LogUpError(403,"result_closed")}
export function resultStore(root:DocumentReference, clock = Date.now){
 const db=root.firestore;
 return async(uid:string,operator:boolean,input:Task)=>{
  const {command="view",event=firstEvent.id}=input;
  const library=db.collection("resultLibraries").doc(uid).collection("events");
  if(command==="list")return {events:(await library.orderBy("started","desc").get()).docs.map(d=>({id:d.id,started:d.get("started")}))};
  if(typeof event!=="string"||!/^ye-\d{3,8}$/.test(event))return denied();
  const ref=root.parent.doc(event),setup=ref.collection("setup"),control=setup.doc("results"),runs=ref.collection("resultRuns");
  const plan=(await setup.doc("teams").get()).data() as Plan;
  const ids=plan?.published?.flatMap(s=>s.members)??[];
  if(!plan?.archive||!plan.game||(!operator&&!ids.includes(uid)))return denied();
  const game=current(plan.game,clock());
  if(!game.end)return denied();
  const endAt=plan.game.runningSince===null?null:plan.game.runningSince+plan.game.remaining;
  const state=(await control.get()).data()??{version:0,public:0,confirmed:0};
  const version=operator?state.version:state.public;
  const meta={event,version,mine:plan.published.findIndex(t=>t.members.includes(uid)),public:state.public,confirmed:operator?state.confirmed:state.public};
  if(command==="view"){
   if(!version)return meta;
   const row=await runs.doc(String(version)).get();
   const parts:number=row.get("parts");
   const blocks=await db.getAll(...Array.from({length:parts},(_,i)=>row.ref.collection("blocks").doc(String(i))));
   const summary=JSON.parse(gunzipSync(Buffer.concat(blocks.map(d=>d.get("bytes")))).toString("utf8"));
   if(!state.removed){
    summary.capturePlaces=Object.entries((plan as Plan&{captures?:Record<string,{place:string}>}).captures??{}).flatMap(([team,detail])=>{
     const parts=/緯度 (-?[0-9.]+)　経度 (-?[0-9.]+)/.exec(detail.place);
     return parts?[{team:+team,x:Number(parts[2]),y:Number(parts[1])}]:[];
    });
   }
   return {...meta,summary:state.removed?{...summary,photos:[],near:[]}:summary,reason:row.get("reason"),flags:row.get("flags")};
  }
  if(command==="path"||command==="photo"){
   if(!version||input.version!==version||state.removed)return denied();
   if(command==="path"){
    const index=input.index;
    if(typeof index!=="number"||!Number.isInteger(index)||!ids[index])return denied();
    const chunks=await ref.collection("positionHistory").where("owner","==",ids[index]).get();

    return {path:track(chunks.docs.flatMap(d=>Object.values(d.get("points")) as Fix[]),game.duration-game.remaining,0,plan.resultSettings??defaults).path};
   }
   const team=typeof input.team==="number"&&plan.published[input.team];
   if(!team)return denied();
   let photo,position;
   if(typeof input.round==="string"&&/^\d+$/.test(input.round)&&plan.log.rounds[input.round]?.posts[input.team!]){
    const round=ref.collection("logUpRounds").doc(input.round);
    photo=round.collection("logUpPosts").doc(team.id);
    position=(await round.collection("logUpLocations").doc(team.id).get()).get("position");
   }else if(Number.isSafeInteger(input.visit)){
    const key=input.visit+"-"+team.id;
    const post=await ref.collection("missionPosts").doc(key).get();
    if(!post.get("archive")||post.get("pending"))return denied();
    position=post.get('position');
    photo=ref.collection('missionPhotos').doc(key);
   }else return denied();
   const data=await photo.get();
   if(!data.get("archive"))return denied();
   return {position:position??null,photos:(data.get("photos") as Buffer[]).map(b=>b.toString("base64"))};
  }
  if(!operator)return denied();
  if(input.version!==version)throw new Conflict();
  if(command==="build"){
   if(state.removed)throw new Conflict();
   const reason=typeof input.reason==="string"?input.reason.trim().slice(0,240):"";
   const flags=input.flags??{};
   if(typeof flags!=="object"||Array.isArray(flags)||((version||Object.keys(flags).length)&&!reason))throw new InvalidGame();
   for(const [key,value] of Object.entries(flags))if(!/^\d+$/.test(key)||!plan.published[+key]||!["DNF","DQ"].includes(value))throw new InvalidGame();
   const [history,gps,people,posts]=await Promise.all([ref.collection("gameEvents").get(),ref.collection("positionHistory").get(),
    db.getAll(...ids.map(id=>ref.collection("participants").doc(id))),ref.collection("missionPosts").where("archive","==",true).get()]);
   const names=Object.fromEntries(people.map(p=>[p.id,p.get("name")??"参加者"]));
   const tracks:Record<string,Fix[]>={};
   for(const d of gps.docs)(tracks[d.get("owner")]??=[]).push(...Object.values(d.get("points")) as Fix[]);
   const historyRows=history.docs.map(d=>d.data() as Moment);
   if(endAt!==null)historyRows.push({kind:"time",at:endAt,t:game.duration});
   const {paths,...base}=summarize({...plan,game},historyRows,names,tracks,flags,plan.resultSettings??defaults);
   const photos=Object.entries(plan.log.rounds).flatMap(([round,r])=>Object.keys(r.posts).map(i=>({round,team:+i,at:r.posts[+i].postedAt})));
   const missions=posts.docs.filter(d=>!d.get("pending")).map(d=>({visit:d.get("id"),team:plan.published.findIndex(s=>s.id===d.get("team")),at:d.get("capturedAt")}));
   const summary={...base,photos:[...photos,...missions].sort((a,b)=>a.at-b.at)};
   const bytes=gzipSync(JSON.stringify(summary)),limit=512*1024,parts=Math.ceil(bytes.length/limit);
   await db.runTransaction(async tx=>{
    const old=await tx.get(control);
    if((old.get("version")??0)!==version||old.get("removed")!==state.removed)throw new Conflict();
    const run=runs.doc(String(version+1));
    for(let i=0;i<parts;i++)tx.create(run.collection("blocks").doc(String(i)),{bytes:bytes.subarray(i*limit,(i+1)*limit)});
    tx.create(run,{parts,victory:summary.victory,flags,reason,actor:uid,created:clock(),algorithm:1,rules:plan.log.rules,settings:plan.resultSettings??defaults});
    tx.set(control,{...state,version:version+1,confirmed:0});
   });
   return {};
  }
  if(!version)throw new InvalidGame();
  if(command==="purge"){
   if(input.reason!=="履歴と写真を削除")throw new InvalidGame();
   await db.runTransaction(async tx=>{
    const row=await tx.get(control);
    if(row.get("version")!==version||row.get("public")!==version)throw new Conflict();
    tx.update(control,{removed:true});
   });
   const collections=[ref.collection("positionHistory"),ref.collection("missionPhotos"),ref.collection("missionPosts")];
   for(const round of Object.keys(plan.log.rounds))for(const kind of ["logUpPosts","logUpLocations"])
    collections.push(ref.collection("logUpRounds").doc(round).collection(kind));
   for(const col of collections){
    const docs=await col.select().get();
    for(let i=0;i<docs.size;i+=400){
     const batch=db.batch();
     for(const doc of docs.docs.slice(i,i+400))batch.delete(doc.ref);
     await batch.commit();
    }
   }
   await setup.doc("teams").update({captures:{}});
   return {};
  }
  return db.runTransaction(async tx=>{
   const old=await tx.get(control);
   if(old.get("version")!==version)throw new Conflict();
   if(command==="confirm")tx.update(control,{confirmed:version});
   else if(command==="publish"&&old.get("confirmed")===version){
    if(old.get("public")===version)return {};
    const result=await tx.get(runs.doc(String(version)));
    tx.update(setup.doc('teams'),{release:{version,victory:result.get('victory')}});
    tx.update(control,{public:version,publishedAt:clock()});
    for(const id of new Set([...ids,uid]))tx.set(db.collection("resultLibraries").doc(id).collection("events").doc(event),{started:plan.started});
   }else throw new InvalidGame();
   return {};
  });
 };
}
