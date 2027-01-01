import { platforms } from "./fieldData";
import type { Game } from "./game";
import { points, settle, type Ledger } from "./log-up-state";

export type Moment={kind:string;at:number;t:number;team?:number;by?:number;actor?:string;delta?:number};
export type Plan={resultSettings?:Config;started:number;game:Game;published:{name:string;id:string;members:string[];hunter:boolean}[];
 log:Ledger;captureScores?:Record<number,{points:number;count:number;log?:number}>;archive:boolean};
export type Fix={t:number;x:number;y:number;a:number;segment:number};
export type EventRow={t:number;label:string;team?:number;delta?:number};
export type Status="DNF"|"DQ";
export const defaults={accuracy:50,gap:180000,speed:150,coverage:70,radius:150,dwell:120000,near:200};
type Config=typeof defaults;
export function resultSettings(input?:Partial<Config>){
 const config={...defaults};
 for(const key of Object.keys(config) as (keyof Config)[]){
  const value=input?.[key];
  if(typeof value==="number"&&Number.isFinite(value)&&value>0&&value<=(key==="coverage"?100:defaults[key]*5))config[key]=value;
 }
 return config;
}
const distance=(p:Fix,q:Fix)=>Math.hypot((p.x-q.x)*90400,(p.y-q.y)*111000);
export function track(input:Fix[],end:number,switchAt:number,c=defaults){
 const path:Fix[]=[],stations=new Set<string>(),bins=new Set<number>();
 const segments=new Map<number,number>();
 let metres=0,escape=0,stop="",since=0;
 for(const p of input.slice().sort((a,b)=>a.t-b.t)){
  if(![p.t,p.a,p.x,p.y].every(Number.isFinite)||p.t<0||p.t>end||p.a<0||p.a>c.accuracy)continue;
  const q=path.at(-1),dt=q?p.t-q.t:Infinity;
  if(dt<=0)continue;
  if(q&&dt<=c.gap&&p.segment===q.segment){
   const d=distance(p,q);
   if(d*3600/dt>c.speed)continue;
   const bin=Math.floor(p.t/30000);
   segments.set(bin,segments.get(bin)??0);
   if(d>Math.max(p.a,q.a)){
    segments.set(bin,segments.get(bin)!+d);
    metres+=d;
    escape+=d*Math.max(0,Math.min(1,(switchAt-q.t)/dt));
   }
  }else stop="";
  bins.add(Math.floor(p.t/30000));path.push(p);
  let closest="",best=c.radius;
  for(const [name,[x,y]] of platforms){
   const d=Math.hypot((p.x-x)*90400,(p.y-y)*111000);
   if(d<best){best=d;closest=name}
  }
  if(stop!==closest){stop=closest;since=p.t}
  if(stop&&p.t-since>=c.dwell)stations.add(stop);
 }
 return {path,segments,metres:Math.round(metres),escape:Math.round(escape),stations:[...stations],
 coverage:end?Math.min(100,Math.floor(100*bins.size/Math.ceil(end/30000))):0};
}
export function encounters(paths:Fix[][],players:{team:number;name:string}[],turn:number[],c=defaults){
 const rows:EventRow[]=[];
 for(let i=0;i<players.length;i++)for(let j=i+1;j<players.length;j++){
  const a=players[i],b=players[j],u=turn[a.team],v=turn[b.team];
  if(a.team===b.team)continue;
  let k=0,last=-Infinity,best=Infinity;
  const other=paths[j];
  for(const p of paths[i]){
   while(k+1<other.length&&Math.abs(other[k+1].t-p.t)<Math.abs(other[k].t-p.t))k++;
   const q=other[k];
   if(!q||p.segment!==q.segment||Math.abs(p.t-q.t)>15000||p.a+q.a>60)continue;
   const t=Math.max(p.t,q.t);
   if((p.t>=u)===(q.t>=v)||t>=Math.max(u,v)||t<Math.min(u,v))continue;
   const d=distance(p,q);
   if(d>c.near)continue;
   if(t-last>180000){best=Infinity;rows.push({t,label:""})}
   last=t;
   if(d<best){best=d;rows[rows.length-1]={t,label:a.name+" × "+b.name+"　推定 "+Math.max(50,Math.ceil(d/50)*50)+"m以内"}}
  }
 }
 return rows.sort((a,b)=>a.t-b.t);
}
// 得点変動・毎時の最低点・未提出期間で区切り、重複した公開補正は1区間にまとめる。
function penalties(team:number,end:number,events:EventRow[],log:Ledger,elapsed:(at:number)=>number){
 const rule=log.rules;
 const cuts=new Set([0,end]);
 const changes=events.filter(e=>e.team===team&&e.delta);
 for(const e of changes)cuts.add(e.t);
 const intervals=Object.values(log.rounds).flatMap(r=>{
  const p=r.posts[team];
  if(!r.required?.includes(team)||p&&!p.late)return [];
  const from=elapsed(r.closesAt),to=elapsed(Math.min(r.closesAt+rule.missingMinutes*60000,p?.rescuedAt??Infinity));
  cuts.add(from);cuts.add(to);
  return [{from,to}];
 });
 for(let t=rule.afterMinutes*60000;t<end;t+=3600000)cuts.add(t);
 const times=[...cuts].filter(t=>t<=end).sort((a,b)=>a-b);
 let count=0,duration=0,active=false;
 for(let i=0;i<times.length;i++){
  const t=times[i],step=Math.floor((t-rule.afterMinutes*60000)/3600000);
  const min=Array.isArray(rule.minimum)?rule.minimum[Math.min(step,rule.minimum.length-1)]??0:rule.minimum;
  const score=changes.reduce((sum,e)=>sum+(e.t<=t?e.delta!:0),0);
  const next=t<end&&(step>=0&&score<min||intervals.some(p=>p.from<=t&&t<p.to));
  if(next!==active){
   events.push({t,team,label:next?"公開精度補正開始":"公開精度補正終了"});
   if(next)count++;
   active=next;
  }
  if(next)duration+=times[i+1]-t;
 }
 return {count,duration};
}
export function summarize(plan:Plan,history:Moment[],names:Record<string,string>,tracks:Record<string,Fix[]>,flags:Record<number,Status>,c:Config=defaults){
 const g=plan.game,end=g.duration-g.remaining;
 if(!g.end)throw Error("unfinished");
 const moments=history.slice().sort((a,b)=>a.at-b.at);
 const finish=moments.find(m=>m.kind==="finish"||m.kind==="all")?.at??moments.find(m=>m.kind==='time')?.at??g.runningSince;
 if(finish===null)throw Error("missing end");
 const elapsed=(at:number)=>{
  const m=moments.slice().reverse().find(m=>m.at<=at);
  return m?Math.min(end,m.t+(m.kind==="pause"?0:at-m.at)):0;
 };
 settle(plan,finish,true);
 const captures=moments.filter(m=>m.kind==='capture'&&m.team!==undefined);
 const rounds=Object.values(plan.log.rounds),events:EventRow[]=[{t:0,label:"ゲーム開始"}];
 for(const m of moments){
  if(m.kind==="pause"||m.kind==="resume")events.push({t:m.t,label:m.kind==="pause"?"一時停止":"再開"});
  if(m.kind==="mission")events.push({t:m.t,label:(m.delta!>0?"ミッション達成":"達成取消"),team:m.team,delta:m.delta});
 }
 for(const m of captures)events.push({t:m.t,team:m.team,label:(m.by===undefined?"捕獲":plan.published[m.by].name+" が捕獲")+"・鬼に転換"});
 for(const r of rounds)events.push({t:elapsed(r.openedAt),label:"LOG UP 受付開始"});
 const paths:Fix[][]=[],segmentsByTeam=plan.published.map(()=>new Map<number,number[]>());
 const players=plan.published.flatMap((s,team)=>s.members.map(id=>{
  const turn=s.hunter?0:captures.find(m=>m.team===team)?.t??end;
  const {path,segments,...stats}=track(tracks[id]??[],end,turn,c);
  paths.push(path);
  const bins=segmentsByTeam[team];
  for(const [bin,d] of segments)bins.set(bin,[...(bins.get(bin)??[]),d]);
  return {team,name:names[id]??"参加者",...stats,catches:captures.filter(m=>m.actor===id).length};
 }));
 const teams=plan.published.map((s,i)=>{
  const caught=captures.find(m=>m.team===i);
  const required=rounds.filter(r=>r.required?.includes(i)),posts=required.map(r=>r.posts[i]);
  let log=0;
  for(const r of required){
   const value=points(r,i,plan.log.rules),p=r.posts[i];
   if(value&&p){
    const initial=p.late?plan.log.rules.late:plan.log.rules.normal;
    events.push({t:elapsed(Math.max(r.closesAt,p.postedAt)),team:i,label:"LOG UP",delta:initial});
    if(p.rescuedAt)events.push({t:elapsed(p.rescuedAt),team:i,label:"遅刻救済",delta:value-initial});
    log+=value;
   }
  }
  const score=plan.captureScores?.[i]?.points??((plan.log.missions[i]??0)+log);
  log=plan.captureScores?.[i]?.log??log;
  const bins=[...segmentsByTeam[i].values()];
  const penalty=penalties(i,s.hunter?0:caught?.t??end,events,plan.log,elapsed);
  return {i,name:s.name,hunter:s.hunter,caught:caught?.t??null,by:caught?.by??null,
   catches:captures.filter(m=>m.by===i).map(m=>m.team!),status:flags[i]??"",rank:0,
   score,mission:score-log,log,required:required.length,normal:posts.filter(p=>p&&!p.late).length,
   late:posts.filter(p=>p?.late&&!p.rescuedAt).length,rescued:posts.filter(p=>p?.rescuedAt).length,
   missed:posts.filter(p=>!p).length,submitted:rounds.filter(r=>r.posts[i]).length,
   count:plan.captureScores?.[i]?.count??moments.filter(m=>m.kind==="mission"&&m.team===i).reduce((n,m)=>n+Math.sign(m.delta!),0),
   penalty,metres:bins.length?Math.round(bins.reduce((total,b)=>total+b.reduce((n,d)=>n+d,0)/b.length,0)):null};
 });
 const valid=teams.filter(t=>!t.status&&!t.hunter);
 const survivors=valid.filter(t=>t.caught===null);
 const victory=g.end==='manual'||!valid.length||(!survivors.length&&g.end==='all'&&!!flags[captures.at(-1)?.team??-1])||(!survivors.length&&g.end!=='all')?"記録のみ":survivors.length?"逃走陣営の勝利":"鬼陣営の勝利";
 if(victory!=="記録のみ")for(const t of valid)t.rank=1+valid.filter(o=>t.caught!==null?
  o.caught===null||o.caught>t.caught:o.caught===null&&(o.score>t.score||o.score===t.score&&o.mission>t.mission)).length;
 const awards:{title:string;winner:string;reason:string}[]=[];
 const give=(title:string,winner:string,reason:string)=>awards.push({title,winner,reason});
 const eligible=teams.filter(t=>t.status!=="DQ");
 const first=captures[0]?.by;
 if(g.end==='all'&&captures.length&&!flags[captures.at(-1)!.team!])give("LAST SURVIVOR",teams[captures.at(-1)!.team!].name,"最後まで逃走");
 if(first!==undefined&&flags[first]!=="DQ")give("FIRST CATCH",teams[first].name,"最初の捕獲");
 for(const t of eligible){
  if(t.catches.length&&t.catches.length===Math.max(...eligible.map(o=>o.catches.length)))give("TOP HUNTER",t.name,t.catches.length+"組を捕獲");
  if(!t.hunter&&t.catches.length)give("SECOND WIND",t.name,"転換後に"+t.catches.length+"組を捕獲");
  if(t.required>=3&&t.normal===t.required)give("PERFECT LOGGER",t.name,t.required+"回すべて正常提出");
  for(const key of ["mission","log"] as const)if(t[key]>0&&t[key]===Math.max(...eligible.map(o=>o[key])))give(key==="mission"?"MISSION MASTER":"LOG UP MASTER",t.name,t[key]+" pt 獲得");
 }
 const people=players.filter(p=>flags[p.team]!=="DQ");
 const runners=people.filter(p=>p.coverage>=c.coverage);
 for(const p of people){
  const who=teams[p.team].name+" / "+p.name;
  if(runners.includes(p)&&p.metres&&p.metres===Math.max(...runners.map(o=>o.metres)))give("LONG RUNNER",who,"推定 "+(p.metres/1000).toFixed(2)+" km");
  if(p.stations.length&&p.stations.length===Math.max(...people.map(o=>o.stations.length)))give("TOKYO TRAVELLER",who,p.stations.length+"駅周辺に滞在");
 }
 events.push({t:end,label:"ゲーム終了"});
 return {started:plan.started,finish,end,victory,teams,players,awards,events:events.sort((a,b)=>a.t-b.t),
  near:encounters(paths,players,teams.map(t=>t.hunter?0:t.caught??Infinity),c),paths};
}
export type Summary=Omit<ReturnType<typeof summarize>,"paths">;
