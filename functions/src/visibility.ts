import {hint,type Format} from "./field";
// 実際の端末ID・電池・精度はこの関数の返り値に含めない。
export type Sample={latitude:number;longitude:number;measuredAt:number;receivedAt:number;accuracy?:number};
export type Feed={separatedSince?:number|null;latest?:Sample;slots?:Record<string,Sample>};
type Side={name?:string;members:string[];hunter:boolean};
export type Marker={wards?:string[];station?:boolean;label:string;team:number;member?:number;point:[number,number];area:string;radius:number;measuredAt:number;hunter:boolean};
export const policy={
  stale:180,hide:600,rotation:600,minimumSeparation:250,grace:120,
  runnerSteps:[2000,1000,500],hunterSteps:[15,30,45,60],
};
const origin=[139.74,35.69];
const xMetres=90400, yMetres=111000;
export function metres(a:Sample,b:Sample) {
  return Math.hypot((a.longitude-b.longitude)*xMetres,(a.latitude-b.latitude)*yMetres);
}
export function usable(s:Sample|undefined,now:number,from:number):s is Sample {
  return !!s && Number.isFinite(s.longitude) && Number.isFinite(s.latitude) &&
    s.measuredAt>=from && s.measuredAt<=s.receivedAt && s.receivedAt<=now && now-s.measuredAt<policy.hide;
}
// 古い測位に対して1秒ごとに5m相当の重みを加える暫定値。
export function best(a:Sample,b:Sample) {
  return (a.accuracy??500)-(b.accuracy??500)+5*(b.measuredAt-a.measuredAt);
}
export function interval(hunters:number) {
  return policy.hunterSteps[Math.max(0,Math.min(3,Math.ceil(hunters/2)-1))];
}
// 通常の抽選に追加する細かい区画は鬼への表示限定。逃走者同士は従来の抽選を維持。
export function runnerGrid(fine:number,viewerHunter:boolean,pick:number,extended:boolean) {
  const sizes=viewerHunter && fine===50?[...policy.runnerSteps,200,50]:
    viewerHunter && fine===200?[...policy.runnerSteps,200]:policy.runnerSteps;
  const size=sizes[pick%sizes.length];
  return extended?Math.min(size,200):size;
}
function mesh(s:Sample,size:number) {
  const snap=(val:number,base:number,scale:number)=>base+(Math.floor((val-base)*scale/size)+0.5)*size/scale;
  return {
    point:[snap(s.longitude,origin[0],xMetres),snap(s.latitude,origin[1],yMetres)] as [number,number],
    area:size+"mメッシュ",radius:Math.ceil(size/Math.SQRT2),
  };
}
export function pairState(side:Side,feeds:Map<string,Feed>,now:number,from:number) {
  if(side.hunter || side.members.length!==2) return "together";
  const [a,b]=side.members.map(uid=>feeds.get(uid));
  const l=a?.latest,r=b?.latest;
  if(!usable(l,now,from) || !usable(r,now,from) || now-Math.min(l.measuredAt,r.measuredAt)>policy.stale ||
    l.accuracy===undefined || r.accuracy===undefined || metres(l,r)<=policy.minimumSeparation+l.accuracy+r.accuracy) return "unknown";
  const since=Math.max(a?.separatedSince??now,b?.separatedSince??now);
  return since>=from && now-since>=policy.grace?"extended":"warning";
}
export function visible(sides:Side[],feeds:Map<string,Feed>,viewer:string,manage:boolean,
  now:number,from:number,choose:(team:number,epoch:number,extended:boolean,member:number)=>number,format:Format="mesh",draw?:(team:number,epoch:number)=>Format) {
  const index=sides.findIndex(t=>t.members.includes(viewer));
  const result:Marker[]=[];
  if (!manage && index<0) return result;
  const count=sides.filter(t=>t.hunter).reduce((n,t)=>n+t.members.length,0);
  sides.forEach((side,team)=>{
    const precise=manage || index===team || (sides[index].hunter && side.hunter);
    const seconds=precise?10:side.hunter?60:sides[index].hunter?interval(count):120;
    const extended=pairState(side,feeds,now,from)==="extended";
    const candidates:{s:Sample;member:number}[]=[];
    side.members.forEach((uid,member)=>{
      const s=feeds.get(uid)?.slots?.[seconds];
      if (usable(s,now,from)) candidates.push({s,member});
    });
    if (!side.hunter && !manage) candidates.sort((a,b)=>best(a.s,b.s)).splice(1);
    for (const {s,member} of candidates) {
      const epoch=Math.floor(s.receivedAt/policy.rotation);
      const mode=format==="mix"?(draw?.(team,epoch)??"mesh"):format;
      const geo=!precise && !side.hunter && sides[index].hunter && !extended
        ? hint(s,mode):undefined;
      const size=precise?0:side.hunter?6000:choose(team,epoch,extended,member);
      const shown=geo??(size===0?{point:[s.longitude,s.latitude] as [number,number],area:"詳細",radius:0}:
        mesh(s,size));
      result.push({...shown,label:side.name?.replace(/^TEAM /,"")??String(team+1),team,...(side.hunter || manage?{member}:{}),hunter:side.hunter,measuredAt:s.measuredAt});
    }
  });
  return result;
}
