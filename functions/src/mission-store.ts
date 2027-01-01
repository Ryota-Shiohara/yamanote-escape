import {FieldValue,Timestamp,type DocumentReference} from "firebase-admin/firestore";
import {current,type Game} from "./game";
import {cleanPhoto,locationOf,LogUpError} from "./log-up";
import {active,distance,initialRule,reward,visits,type VisitRule} from "./missions";
import {boundary} from "./fieldData";
import {inside} from "./field";
import {notifyVisit,verifyDestination,type DiscordClient} from "./notices";

type Input={command?:unknown;visit?:unknown;team?:unknown;photos?:unknown;location?:unknown;
  capturedAt?:unknown;rule?:unknown;channel?:unknown;manage?:unknown;since?:unknown;consent?:unknown};
type Team={id:string;name:string;members:string[];hunter:boolean};
type Config={revision?:number;rules?:Record<number,VisitRule>;channel?:string};
const fail=(code:string,status=400):never=>{throw new LogUpError(status,code);};
export function parseRule(input:unknown):VisitRule {
  if(!input || typeof input!=="object") return fail("invalid_rule");
  const {radius,points,limit,drop,start,until}=input as VisitRule;
  if(![radius,points,limit,drop,start,until].every(Number.isSafeInteger) ||
    radius<1 || radius>1000 || points<1 || points>10000 || limit!==1 ||
    drop!==0 || start< -1 || start>86400000 || until<0 || until>86400000 ||
    (until && until<=start)) return fail("invalid_rule");
  return {radius,points,limit,drop,start,until};
}
export function missionStore(event:DocumentReference, clock = Date.now){
  const setup=event.collection("setup"),settings=setup.doc("missions");
  const posts=event.collection("missionPosts"),photos=event.collection("missionPhotos");
  return async(uid:string,operator:boolean,input:Input,client:DiscordClient)=>{
    const admin=operator && input.manage===true;
    const {command,visit,channel}=input;
    if((input.manage || command==="configure" || command==="cancel" || command==="approve") && !admin) return fail("operator_required",403);
    if(command==="channel"){
      if(!admin || typeof channel!=="string") return fail("operator_required",403);
      if(channel) await verifyDestination(client,channel);
      await settings.set({channel},{merge:true});
      return {};
    }
    const pair=command==="submit" && Array.isArray(input.photos) && input.photos.length===2
      ? input.photos.map(cleanPhoto):null;
    if(command==="submit" && !pair)return fail("invalid_photos");
    const result=await event.firestore.runTransaction(async tx=>{
      const now=clock();
      const plan=(await tx.get(setup.doc("teams"))).data() as {archive?:boolean;published?:Team[];game?:Game;log?:import("./log-up-state").Ledger}|undefined;
      const teams=plan?.published??[], index=teams.findIndex(t=>t.members.includes(uid));
      const own=teams[index];
      if(!own && !admin) return fail("assignment_required",403);
      const game=plan?.game && current(plan.game,now);
      if(plan?.archive&&game?.end&&!admin)return fail('mission_closed',409);
      const elapsed=game?game.duration-game.remaining:0;
      const config=(await tx.get(settings)).data() as Config|undefined;
      const ruleFor=(id:number)=>({...initialRule,...config?.rules?.[id],limit:1,drop:0});
      const item=visits.find(m=>m.id===visit);
      if(command==="configure" && admin && item && !game?.end){
        tx.set(settings,{rules:{[item.id]:parseRule(input.rule)}},{merge:true});
        return {};
      }
      if(!game && !admin) return fail("mission_closed",409);
      const running=game && !game.end && game.runningSince!==null;
      const canShoot=running && own && !own.hunter && !game.caught.includes(index);
      if(command==="list"){
        const revision=config?.revision??0;
        const summary={elapsed,own:own?.id??null,canShoot:!!canShoot,revision,
          channel:admin?config?.channel??"":undefined,
          rules:visits.map(({id})=>({id,...ruleFor(id)})).filter(r=>admin || active(r,elapsed))};
        if(input.since===revision && !game?.end)return summary;
        const rows=await tx.get(posts);
        const entries=rows.docs.map(r=>r.data()).filter(p=>!p.pending || admin || p.team===own?.id)
          .map(({team,id,points,capturedAt,pending,expiresAt,position})=>({
            team,teamIndex:teams.findIndex(t=>t.id===team),id,points,capturedAt,pending,name:teams.find(t=>t.id===team)?.name,
            hasPhoto:!game?.end && (expiresAt?.toMillis()??Infinity)>now,
            position:!game?.end && (expiresAt?.toMillis()??Infinity)>now?position:null,
          })).sort((a,b)=>b.capturedAt-a.capturedAt);
        return {...summary,entries};
      }
      if(!item || !game || game.end) return fail("mission_closed",409);
      const team=command==="submit"?own:teams.find(t=>t.id===input.team);
      if(!team) return fail("invalid_team");
      const key=item.id+"-"+team.id,ref=posts.doc(key),pic=photos.doc(key);
      const prev=(await tx.get(ref)).data();
      if(command==="photo"){
        if(!prev || (prev.pending && !admin && team.id!==own?.id) || prev.expiresAt?.toMillis()<=now)
          return fail("photo_expired",404);
        const file=await tx.get(pic);
        if(!file.exists) return fail("photo_expired",404);
        // 旧形式の投稿は外カメラのみ表示する。
        const pair:Buffer[]=file.get("photos")??[file.get("photo")];
        return {photos:pair.map(image=>image.toString("base64"))};
      }
      const adjust=(delta:number)=>{
        if(plan?.log && delta) {
          const i=teams.indexOf(team);
          if(plan.archive)tx.create(event.collection('gameEvents').doc(),{kind:'mission',at:now,t:elapsed,team:i,delta,visit:item.id});
          plan.log.missions[i]=(plan.log.missions[i]??0)+delta;
          tx.update(setup.doc("teams"),{"log.missions":plan.log.missions});
        }
      };
      if(command==="cancel" && admin && prev){
        if(!prev.pending)adjust(-prev.points);
        tx.set(settings,{revision:FieldValue.increment(1)},{merge:true});
        tx.delete(ref);tx.delete(pic);return {};
      }
      const rule=ruleFor(item.id);
      const approve=command==="approve" && admin && prev?.pending;
      if(!approve && (!pair || !canShoot || !active(rule,elapsed) || input.consent!==true))
        return fail("mission_closed",409);
      if(!approve && prev) return fail("already_posted",409);
      const completed=await tx.get(posts.where("id","==",item.id));
      const points=reward(rule,completed.docs.filter(p=>!p.get("pending")).length);
      if(!points) return fail("mission_full",409);
      tx.set(settings,{revision:FieldValue.increment(1)},{merge:true});
      let capturedAt:number;
      if(approve){
        if(prev!.expiresAt?.toMillis()<=now) return fail("photo_expired",404);
        capturedAt=prev!.capturedAt;
        tx.update(ref,{pending:false,points});
      }else{
        const shot=input.capturedAt;
        if(typeof shot!=="number" || !Number.isSafeInteger(shot) || shot<now-30000 || shot>now+5000 ||
          shot<now-elapsed || !active(rule,elapsed+shot-now)) return fail("stale_photo");
        capturedAt=shot;
        const position=locationOf(input.location,now);
        if(position && Math.abs(shot-position.capturedAt)>10000) return fail("stale_photo");
        const pending=!position || position.accuracy>rule.radius || distance(item.point,position)>rule.radius ||
          !inside({...position,measuredAt:0,receivedAt:0},boundary);
        const retention=plan?.archive?{archive:true,author:uid}:{expiresAt:Timestamp.fromMillis(now+game.remaining+86400000)};
        tx.create(pic,{photos:pair,...retention});
        tx.create(ref,{id:item.id,team:team.id,capturedAt,position,pending,points:pending?0:points,...retention});
        if(pending) return {pending:true};
      }
      adjust(points);
      return {points,notice:config?.channel?{channel:config.channel,team:team.name,name:item.name,points,capturedAt}:null};
    });
    if("notice" in result && result.notice){
      const sent=await notifyVisit(client,result.notice).then(()=>true,()=>false);
      return {points:result.points,sent};
    }
    return result;
  };
}
