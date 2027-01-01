import type {DocumentReference,Transaction} from "firebase-admin/firestore";
import {createHash} from "node:crypto";
import {cleanPhoto,LogUpError} from "./log-up";
import {Conflict} from "./game";

type Team={id:string;name:string;members:string[];hunter:boolean};
type Scope={round?:string;room?:string};
export type ProfileTask=Scope & {action:"profile";edit?:"personal"|"team";photo?:string|null;assignment?:string};
export type Portrait={name:string;photo:string|null};
export type Profile=Portrait & {members:Portrait[];initialHunter:boolean;captured?:{points:number;count:number}};
type Reservation={room:string;round:string;at:number};
const account=(event:DocumentReference,id:string)=>event.firestore.collection("playerProfiles").doc(id);
const assignment=(t:Team)=>createHash("sha256").update(JSON.stringify([t.id,...t.members.slice().sort()])).digest("hex");
const frozen=(ref:DocumentReference,round:string,id:string)=>ref.collection("portraits").doc(round+"-"+id);

// 予約中のルームだけ、開始時刻までアカウントの変更を反映する。
export async function freeze(tx:Transaction,event:DocumentReference,ref:DocumentReference,teams:Team[],round:string,at?:number){
  const ids=teams.flatMap(t=>t.members);
  const rows=await tx.getAll(...ids.map(id=>account(event,id)));
  for(const row of rows){
    tx.set(frozen(ref,round,row.id),{photo:row.get("photo")??null});
    if(at){
      const pending:Reservation[]=row.get("pending")??[];
      tx.set(row.ref,{pending:[...pending.filter(p=>p.at>Date.now() && p.room!==ref.id),{room:ref.id,round,at}]},{merge:true});
    }
  }
}

// 親文書を初期化してもサブコレクションは残るため、同じ取引で削除する。
export async function clearPortraits(tx:Transaction,ref:DocumentReference){
  const rows=await Promise.all(["portraits","teamPortraits"].map(name=>tx.get(ref.collection(name).select())));
  for(const collection of rows)for(const row of collection.docs)tx.set(row.ref,{photo:null});
}

export function profileStore(event:DocumentReference){
  return async(uid:string,operator:boolean,input:ProfileTask)=>{
    const {room,round,edit,photo}=input;
    const deny=():never=>{throw new LogUpError(403,"profile_denied");};
    if(room!==undefined && (typeof room!=="string" || !/^[a-f0-9]{32}$/.test(room)))return deny();
    const ref=room?event.collection("testGames").doc(room):event.collection("setup").doc("teams");
    return event.firestore.runTransaction(async tx=>{
      const plan=(await tx.get(ref)).data()??{};
      if(room && (!plan.round || plan.round!==round))return deny();
      const teams:Team[]=plan.published??[];
      const mine=teams.find(t=>t.members.includes(uid));
      const people:{id:string;name:string}[]=plan.people??[];
      const joined=room?people.some(p=>p.id===uid):!!mine || (await tx.get(event.collection("participants").doc(uid))).exists;
      if(!joined && !(operator && !edit))return deny();
      const now=Date.now(),locked=!!plan.game || !!plan.scheduled && plan.scheduled<=now;
      const scope=plan.round??"event";
      const teamRef=(t:Team)=>ref.collection("teamPortraits").doc(scope+"-"+assignment(t));
      const personal=account(event,uid);
      if(edit){
        if(locked || !joined || !["team","personal"].includes(edit))return deny();
        if(photo!==null && (typeof photo!=="string" || photo.length>22000))return deny();
        const image=photo===null?null:cleanPhoto(photo).toString("base64");
        if(edit==="team"){
          if(!mine || input.assignment!==assignment(mine))throw new Conflict();
          tx.set(teamRef(mine),{photo:image});
        }else{
          const pending:Reservation[]=(await tx.get(personal)).get("pending")??[];
          const active=pending.filter(p=>p.at>now);
          const rooms=active.length?await tx.getAll(...active.map(p=>event.collection("testGames").doc(p.room))):[];
          const valid=active.filter((p,i)=>rooms[i].get("round")===p.round && rooms[i].get("scheduled")===p.at);
          for(const p of valid)tx.set(frozen(event.collection("testGames").doc(p.room),p.round,uid),{photo:image});
          tx.set(personal,{photo:image,pending:valid});
        }
        return {saved:true};
      }
      const person=(id:string)=>locked?frozen(ref,scope,id):account(event,id);
      if(!locked && !joined)return deny();
      if(!locked)return {personal:(await tx.get(person(uid))).get("photo")??null,
        team:mine?(await tx.get(teamRef(mine))).get("photo")??null:null,assignment:mine?assignment(mine):null};
      if(!mine && !operator)return deny();
      if(!operator&&plan.archive&&plan.game&&(plan.game.end||plan.game.runningSince!==null&&now>=plan.game.runningSince+plan.game.remaining))return deny();
      const profiles:Profile[]=await Promise.all(teams.map(async(t,i)=>({
        name:t.name,initialHunter:t.hunter,photo:(await tx.get(teamRef(t))).get("photo")??null,
        captured:plan.captureScores?.[i]?{points:plan.captureScores[i].points,count:plan.captureScores[i].count}:undefined,
        members:await Promise.all(t.members.map(async id=>({
          name:room?people.find(p=>p.id===id)?.name??"参加者":(await tx.get(event.collection("participants").doc(id))).get("name")??"参加者",
          photo:(await tx.get(person(id))).get("photo")??null
        })))
      })));
      return {profiles};
    });
  };
}
