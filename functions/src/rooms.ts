import {freeze,clearPortraits} from "./profiles";
import {formats,outside,type Format} from "./field";
import { deliver, progress, enqueue, notices, verifyDestination, type Delivery, type DiscordClient } from "./notices";
import { usable, visible, pairState, runnerGrid, type Feed } from "./visibility";
import { createHash, randomBytes } from "node:crypto";
import type { DocumentReference } from "firebase-admin/firestore";
import { advance, Conflict, current, InvalidGame, record, view, type Command, type Game } from "./game";
import { validateTeams } from "./teams";
import {visits} from "./missions";
import { preview, stations,type Activity } from "./simulation";

export class Forbidden extends Error {}
type User = { uid:string; name:string; operator:boolean };
type Team = ReturnType<typeof validateTeams>[number];
type Correction = {reason:string; at:number; actor:string; target:number};
type Room = {
  activity?:Activity[];
  format?:Format; fine?:number; syncRooms?:boolean; voice?:boolean; delivery?:Delivery; share?:boolean; seed?:string; gps?:boolean; activeFrom?:number; devices?:Record<string,string>;
  title:string; revision:number; created:number; minutes:number;
  people:{id:string;name:string}[]; published:Team[];
  game?:Game; scheduled?:number; fixedUntil?:number;
  round:string; codes:string[]; positions:number[]; corrections:Correction[];
};
export type RoomInput = Command & {
  format?:unknown; fine?:unknown; syncRooms?:unknown; voice?:unknown; channel?:unknown; kinds?:unknown; retry?:unknown; id?:unknown; teams?:unknown; title?:unknown; code?:unknown; reason?:unknown;
  demoGps?:unknown; share?:unknown; gps?:unknown; consent?:unknown; round?:unknown; scheduled?:unknown; fixed?:unknown; manage?:unknown;
};
const key = () => randomBytes(16).toString("hex");
function requireValid(ok: unknown): asserts ok { if (!ok) throw new InvalidGame(); }
function requireAccess(ok: unknown): asserts ok { if (!ok) throw new Forbidden(); }
function title(value:unknown) {
  requireValid(typeof value==="string" && value.trim() && value.length<=48 && !/[\p{Cc}\p{Cf}]/u.test(value));
  return value.trim();
}
function fresh(name:string, minutes:unknown, now:number, source?:Room): Room {
  requireValid(typeof minutes==="number" && Number.isInteger(minutes) && minutes>=1 && minutes<=1440);
  return {format:source?.format??"mesh",fine:source?.fine??500,share:source?.share??false,seed:key(),gps:source?.gps??false,title:name,minutes,revision:0,created:now,people:source?.people??[],published:source?.published??[],
    round:key(),codes:[],positions:[],corrections:[]};
}
function start(room:Room, now:number) {
  requireValid(room.people.length===room.published.flatMap(t=>t.members).length);
  room.game=advance(undefined,room.published,{command:"start",minutes:room.minutes},now);
  room.activeFrom=now;
  delete room.scheduled;
}
// 予約開始と時刻固定の停止は読み取り時にもサーバー時計から算出する。
function tick(room:Room,now:number) {
  if (room.scheduled && now>=room.scheduled) start(room,room.scheduled);
  if (!room.game) return;
  if (room.fixedUntil) {
    room.game.remaining=Math.max(0,room.fixedUntil-now);
    if (!room.game.remaining) {
      room.game=record({...room.game,end:"time"},"time");
      delete room.fixedUntil;
    }
  }
  room.game=current(room.game,now);
}
function output(r:Room,id:string,user:User,manage:boolean,now:number) {
  const joined=r.people.some(p=>p.id===user.uid);
  const info={format:r.format??"mesh",fine:r.fine??500,share:!!r.share,gps:!!r.gps,id,title:r.title,minutes:r.minutes,joined,operator:user.operator,scheduled:r.scheduled??null};
  if (!joined && !manage) return {...info,closed:!!r.game || !!r.scheduled};
  const live=view(r,user.uid,now);
  const index=live.teams.findIndex(t=>t.mine);
  const snapshot={name:r.title,minutes:r.minutes,starts:r.positions,positions:r.positions,
    hunter:r.published.findIndex(t=>t.hunter),scenario:"start" as const,game:r.game??null,auto:false,speed:1};
  return {...info,...live,activity:r.activity??[],round:r.round,fixed:!!r.fixedUntil,
    pins:!r.gps && r.game && (manage || index>=0) ? live.teams.map((t,i)=>({
      ...preview(snapshot,manage?-1:index,i),hunter:t.hunter,selected:t.mine,
    })):[],
    code:r.game && index>=0 && !live.teams[index].hunter && !r.game?.end ? r.codes[index]??null:null,
    admin:manage ? {syncRooms:!!r.syncRooms,voice:!!r.voice,delivery:r.delivery?{channel:r.delivery.channel,kinds:r.delivery.kinds,
      count:r.delivery.messages.length,failed:!!r.delivery.failed,sent:r.delivery.sent??null}:null,people:r.people,teams:r.published,corrections:r.corrections,caught:r.game?.caught??[]} : null};
}
export function roomStore(event:DocumentReference) {
  const devices=event.collection("owntracksTrials");
  const rooms=event.collection("testGames");
  return async (user:User,input:RoomInput,client?:DiscordClient) => {
    const {command,id,manage}=input;
    requireValid(typeof command==="string");
    // デモは試合・保存スナップショットから独立。対象者をリクエストから選ばせない。
    if (input.demoGps===true) {
      requireAccess(user.operator);
      requireValid(command==="health" || command==="issue" || command==="withdraw");
      const device=createHash("sha256").update("demo-gps:"+user.uid).digest("hex").slice(0,32);
      const ref=devices.doc(device);
      const now=Date.now();
      if (command==="health") {
        const data=(await ref.get()).data();
        const enabled=data?.demoGps===true && data.owner===user.uid && data.active===true &&
          data.consent===true && data.end*1000>now;
        const last=enabled?data?.latest:undefined;
        return {now,rows:[{name:"デモ端末",own:true,enabled,
          measuredAt:last?.measuredAt??null,receivedAt:last?.receivedAt??null,
          accuracy:last?.accuracy??null,battery:last?.battery??null}],
          point:last && input.share===true && now/1000-last.measuredAt<=180
            ? [last.longitude,last.latitude] : null};
      }
      if (command==="withdraw") {
        await ref.delete();
        return {withdrawn:true};
      }
      requireValid(input.consent===true);
      const password=randomBytes(32).toString("base64url");
      const start=Math.floor(now/1000),end=start+7200;
      await ref.set({demoGps:true,owner:user.uid,hash:createHash("sha256").update(password).digest("hex"),
        active:true,consent:true,consentedAt:now,start,end,expiresAt:new Date(end*1000),
        count:0,maxGap:0,maxDelay:0});
      return {device,password};
    }
    if (manage || !["join","cancelJoin","read","scan","practiceVisit","move","issue","withdraw","health"].includes(command)) requireAccess(user.operator);
    if (command==="list") {
      const list=await rooms.orderBy("created","desc").select("title","created").get();
      return {items:list.docs.map(d=>({id:d.id,title:d.get("title"),created:d.get("created")}))};
    }
    if (command==="create") {
      const room=fresh(title(input.title),input.minutes,Date.now());
      room.gps=input.gps===true;
      room.share=room.gps && input.share===true;
      if(input.format!==undefined) {
        requireValid(room.share && formats.some(f=>f===input.format));
        room.format=input.format as Format;
      }
      if(input.fine!==undefined) {
        requireValid(room.share && typeof input.fine==="number" && [500,200,50].includes(input.fine));
        room.fine=input.fine;
      }
      const ref=rooms.doc(key());
      await ref.create(room);
      return output(room,ref.id,user,true,Date.now());
    }
    requireValid(typeof id==="string" && /^[a-f0-9]{32}$/.test(id));
    const ref=rooms.doc(id);
    if (command==="deliver" || command==="notifications") {
      requireAccess(user.operator && manage===true && client);
      if(command==="deliver") return deliver(event,id,input.round,client,input.retry===true);
      if(input.channel!==null) {
        const d=notices(input.channel,input.kinds);
        await verifyDestination(client,d.channel);
      }
    }
    return event.firestore.runTransaction(async tx=>{
      const stored=(await tx.get(ref)).data() as Room|undefined;
      requireAccess(stored && stored.round && stored.created!==undefined);
      let room:Room=stored;
      const now=Date.now();
      const before=room.game?.history??[];
      tick(room,now);
      const collect=()=>{
        if(!room.delivery) return false;
        const changes=room.game?.history?.filter(e=>!before.includes(e))??[];
        if(!room.game) return false;
        const queued=room.delivery.messages.length;
        enqueue(room.delivery,changes,room.published);
        const crossed=progress(room.delivery,room.game,changes,room.published.length,now);
        // 読み取りごとの書き込みを避け、通知の境界だけを記録する。
        return changes.length>0 || queued!==room.delivery.messages.length || crossed;
      };
      const locked=room.scheduled || room.game;
      if (command==="health" || command==="issue" || command==="withdraw") {
        const mine=room.people.some(p=>p.id===user.uid);
        requireAccess(room.gps && input.round===room.round && (mine || (manage && command==="health")));
        const registry=room.devices??{};
        if (command==="health") {
          const people=manage?room.people:room.people.filter(p=>p.id===user.uid);
          const rows=await Promise.all(people.map(async person=>{
            const device=registry[person.id];
            const data=device ? (await tx.get(devices.doc(device))).data():undefined;
            const status={name:person.name,own:person.id===user.uid};
            if (!data?.active || !data.consent || data.round!==room.round || data.end*1000<=now)
              return {...status,enabled:false};
            const last=data.latest;
            return {...status,enabled:true,receivedAt:last?.receivedAt??null,measuredAt:last?.measuredAt??null,
              accuracy:last?.accuracy??null,battery:last?.battery??null};
          }));
          return {rows,now};
        }
        const old=registry[user.uid];
        if (command==="issue") requireValid(input.consent===true && (!room.share || (input.share===true && (input.format??"mesh")===(room.format??"mesh") && (input.fine??500)===(room.fine??500))) && !room.game?.end);
        // 再発行・撤回ではハッシュと位置を同じトランザクションで消去する。
        if (old) tx.set(devices.doc(old),{active:false,consent:false,expiresAt:new Date(now)});
        delete registry[user.uid];
        if (command==="withdraw") {
          tx.update(ref,{devices:registry});
          return {withdrawn:true};
        }
        const device=key(), password=randomBytes(32).toString("base64url");
        const start=Math.ceil(now/1000), end=start+30*86400;
        tx.create(devices.doc(device),{
          hash:createHash("sha256").update(password).digest("hex"),active:true,consent:true,share:!!room.share,format:room.format??"mesh",fine:room.fine??500,consentedAt:now,
          start,end,expiresAt:new Date(end*1000),roomId:id,round:room.round,owner:user.uid,
          count:0,maxGap:0,maxDelay:0,
        });
        registry[user.uid]=device;
        tx.update(ref,{devices:registry});
        return {device,password};
      }
      if (command==="read") {
        const changed=manage && collect();
        const result=output(room,id,user,manage===true,now);
        if (!room.gps || !room.share || !room.seed || !room.game || room.game.runningSince===null ||
            (!manage && !room.published.some(t=>t.members.includes(user.uid)))) {if(changed) tx.set(ref,room);return result;}
        const sides=room.published.map((t,i)=>({...t,hunter:t.hunter || room.game!.caught.includes(i)}));
        const feeds=new Map<string,Feed>();
        const ids=Object.values(room.devices??{});
        if (!ids.length) {if(changed) tx.set(ref,room);return result;}
        const docs=await tx.getAll(...ids.map(d=>devices.doc(d)));
        if(changed) tx.set(ref,room);
        for (const row of docs) {
          const data=row.data();
          if (data?.share===true && (data.format??"mesh")===(room.format??"mesh") && (data.fine??500)===(room.fine??500) && data.consent===true && data.active===true && data.end*1000>now &&
              data.roomId===id && data.round===room.round && room.devices?.[data.owner]===row.id) {
            feeds.set(data.owner,{separatedSince:data.separatedSince,slots:data.slots,latest:data.latest});
          }
        }
        if (!manage && !feeds.has(user.uid)) return result;
        const seed=room.seed;
        const draw=(team:number,epoch:number)=>createHash("sha256")
          .update(seed+":"+team+":"+epoch).digest();
        const viewerHunter=sides.some(t=>t.hunter && t.members.includes(user.uid));
        const markers=visible(sides,feeds,user.uid,manage===true,Math.floor(now/1000),Math.ceil(room.activeFrom!/1000),
          (team,epoch,extended)=>{
            const pick=draw(team,epoch).readUInt32BE();
            return runnerGrid(room.fine??500,viewerHunter,pick,extended);
          },room.format,(team,epoch)=>formats[draw(team,epoch)[4]%4]);
        const warnings=room.people.filter(p=>{
          if(!manage && p.id!==user.uid) return false;
          const sample=feeds.get(p.id)?.latest;
          const at=Math.floor(now/1000);
          return usable(sample,at,Math.ceil(room.activeFrom!/1000)) && outside(sample,at);
        }).map(p=>manage?p.name:"自分");
        const separated=sides.filter(side=>{
          if (!manage && !side.members.includes(user.uid)) return false;
          const state=pairState(side,feeds,Math.floor(now/1000),Math.ceil(room.activeFrom!/1000));
          return state==="warning" || state==="extended";
        }).map(side=>side.name);
        return {...result,markers,separated,warnings};
      }
      if (command==="cancelJoin") {
        requireAccess(input.round===room.round && room.people.some(p=>p.id===user.uid));
        requireValid(!locked);
        const device=room.devices?.[user.uid];
        if (device) {
          tx.set(devices.doc(device),{active:false,consent:false,expiresAt:new Date(now)});
          delete room.devices![user.uid];
        }
        room.people=room.people.filter(p=>p.id!==user.uid);
        room.published=room.published.map(t=>({...t,members:t.members.filter(uid=>uid!==user.uid)}))
          .filter(t=>t.members.length);
      } else if (command==="join") {
        if (room.people.some(p=>p.id===user.uid)) return output(room,id,user,manage===true,now);
        requireValid(!locked && room.people.length<14);
        room.people.push({id:user.uid,name:user.name});
      } else if (command==="scan" || command==="practiceVisit" || command==="move") {
        const live=view(room,user.uid,now);
        const me=live.teams.findIndex(t=>t.mine);
        requireAccess(me>=0);
        requireValid(live.phase==="running");
        if(command==="practiceVisit"){
          const visit=visits.find(v=>v.kind===input.target);
          requireValid(visit && room.game && input.round===room.round && !live.teams[me].hunter);
          const activity=room.activity??=[];
          if(activity.some(a=>a.kind===visit.kind))throw new Conflict();
          activity.push({team:me,kind:visit.kind,elapsed:room.game.duration-room.game.remaining});
        }else if (command==="scan") {
          requireAccess(live.teams[me].hunter);
          const target=room.codes.findIndex(c=>c===input.code);
          room.game=advance(room.game,room.published,{command:"capture",target},now);
        } else {
          requireValid(!room.gps);
          const station=input.target;
          requireValid(typeof station==="number" && Number.isInteger(station) && station>=0 && station<stations.length);
          room.positions[me]=station;
        }
      } else {
        requireAccess(user.operator && manage===true);
        if (input.revision!==room.revision) throw new Conflict();
        if(command==="deleteTest" || command==="reset")await clearPortraits(tx,ref);
        if (command==="deleteTest") {
          requireValid(input.round===room.round && input.title===room.title && !room.scheduled &&
            (!room.game || !!room.game.end) && !room.syncRooms && !room.delivery);
          // 招待・編成・端末の紐付けと測位点を同時に無効化する。本番名簿は対象外。
          for (const device of Object.values(room.devices??{})) {
            tx.set(devices.doc(device),{active:false,consent:false,expiresAt:new Date(now)});
          }
          // 既存の最小権限で全面上書きする。created を持たないため一覧にも出ない。
          tx.set(ref,{deleted:true});
          return {deleted:true};
        }
        if (command==="copy") {
          const copy=fresh(title(input.title),room.minutes,now,room);
          const dest=rooms.doc(key());
          tx.create(dest,copy);
          return output(copy,dest.id,user,true,now);
        }
        if (command==="discordRooms") {
          requireValid(input.round===room.round && typeof input.syncRooms==="boolean" &&
            typeof input.voice==="boolean" && (input.syncRooms || !input.voice));
          room.syncRooms=input.syncRooms;
          room.voice=input.voice;
        } else if (command==="notifications") {
          if ((room.delivery?.until??0)>now) throw new Conflict();
          if (input.channel===null) delete room.delivery;
          else {
            room.delivery=notices(input.channel,input.kinds);
            if(room.game) room.delivery.remaining=room.game.remaining;
          }
        } else if (command==="reset") {
          if ((room.delivery?.until??0)>now) throw new Conflict();
          for (const device of Object.values(room.devices??{})) {
            tx.set(devices.doc(device),{active:false,consent:false,expiresAt:new Date(now)});
          }
          room={...fresh(room.title,room.minutes,room.created,room),revision:room.revision};
        } else if (command==="publishTeams" || command==="start" || command==="schedule") {
          requireValid(!locked);
          const registered=new Set(room.people.map(p=>p.id));
          const teams=validateTeams(input.teams,registered,false,2);
          requireValid(teams.length>=2 && teams.every(t=>t.members.length>0) &&
            teams.filter(t=>t.hunter).length===1 && teams.flatMap(t=>t.members).length===registered.size &&
            new Set(teams.map(t=>t.name)).size===teams.length);
          if(command==="publishTeams"){
            room.published=teams;
            room.revision++;
            tx.set(ref,room);
            return output(room,id,user,true,now);
          }
          if (room.gps) {
            const deadline=command==="schedule" && typeof input.scheduled==="number" ? input.scheduled : now;
            const ids=room.people.map(p=>room.devices?.[p.id]);
            requireValid(ids.every((v):v is string=>!!v));
            const entries=await tx.getAll(...ids.map(v=>devices.doc(v)));
            requireValid(entries.every(row=>row.get("consent")===true && row.get("active")===true &&
              row.get("round")===room.round && row.get("end")*1000>deadline+room.minutes*60000));
          }
          room.published=teams;
          room.positions=teams.map((_,i)=>Math.floor(i*stations.length/teams.length));
          room.codes=teams.map(()=>key());
          if (command==="schedule") {
            requireValid(typeof input.scheduled==="number" && Number.isSafeInteger(input.scheduled) &&
              input.scheduled>now && input.scheduled<=now+365*86400000);
            room.scheduled=input.scheduled;
          } else start(room,now);
          await freeze(tx,event,ref,teams,room.round,room.scheduled);
        } else if (command==="correct") {
          const g=room.game, target=input.target;
          requireValid(g && (!g.end || g.end==="all") && typeof target==="number" && g.caught.includes(target) &&
            typeof input.reason==="string" && input.reason.trim() && input.reason.length<=200 && room.corrections.length<100);
          room.corrections.push({target,actor:user.uid,reason:input.reason.trim(),at:now});
          delete g.end;
          room.game=record({...g,caught:g.caught.filter(i=>i!==target)},"correct",target);
          room.codes[target]=key();
        } else {
          requireValid(room.game && ["pause","resume","capture","finish"].includes(String(command)));
          room.game=advance(room.game,room.published,input,now);
          if (command==="resume") room.activeFrom=now;
          if (command==="pause" && input.fixed===true) room.fixedUntil=now+room.game.remaining;
          else delete room.fixedUntil;
        }
      }
      if(command!=="notifications") collect();
      room.revision++;
      tx.set(ref,room);
      return output(room,id,user,manage===true,now);
    });
  };
}
