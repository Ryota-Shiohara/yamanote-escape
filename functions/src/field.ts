import {anchors,boundary,districts,platforms} from "./fieldData";
import type {Sample} from "./visibility";

export const formats=["mesh","ward","group","station","mix"] as const;
export type Format=typeof formats[number];
// 公開する点は同じ区・複数区・駅名なら常に同一。実測点からの距離を返さない。
const zones=[
  ["千代田区","中央区"],["港区","品川区"],["渋谷区","目黒区"],
  ["新宿区","豊島区"],["文京区","台東区","北区","荒川区"],
];
const small=["中央区","目黒区","北区","荒川区"];
const x=90400,y=111000;
export function inside(s:Sample,ring:number[][]) {
  let hit=false;
  for(let i=1;i<ring.length;i++){
    const [a,b]=ring[i-1], [c,d]=ring[i];
    if((b>s.latitude)!==(d>s.latitude) && s.longitude<a+(c-a)*(s.latitude-b)/(d-b)) hit=!hit;
  }
  return hit;
}

export const margin=100;
export function outside(s:Sample,now:number) {
  if(now-s.measuredAt>90 || s.accuracy===undefined || !Number.isFinite(s.accuracy) ||
    s.accuracy<0 || s.accuracy>100 || inside(s,boundary)) return false;
  for(let i=1;i<boundary.length;i++){
    const [a,b]=boundary[i-1], [c,d]=boundary[i];
    const dx=(c-a)*x,dy=(d-b)*y,px=(s.longitude-a)*x,py=(s.latitude-b)*y;
    const t=Math.max(0,Math.min(1,(px*dx+py*dy)/(dx*dx+dy*dy || 1)));
    if(Math.hypot(px-dx*t,py-dy*t)<=margin+s.accuracy) return false;
  }
  return true;
}

export function nearestStation(s:Pick<Sample,"latitude"|"longitude">){
    let nearest="",distance=Infinity;
    for(const [name,[lon,lat]] of platforms){
      const d=Math.hypot((s.longitude-lon)*x,(s.latitude-lat)*y);
      if(d<distance){nearest=name;distance=d;}
    }
    return nearest;
}

export function hint(s:Sample,mode:Format) {
  if(mode==="mesh" || !inside(s,boundary)) return;
  if(mode==="station"){
    const nearest=nearestStation(s);
    const point=platforms.find(([name])=>name===nearest)![1];
    return {point:[point[0],point[1]] as [number,number],area:"最寄駅目安・"+nearest+"駅",radius:0,station:true};
  }
  const ward=Object.keys(districts).find(name=>districts[name].some(r=>inside(s,r)));
  if(!ward) return;
  const wards=mode==="group" || small.includes(ward)?zones.find(z=>z.includes(ward))!:[ward];
  return {point:anchors[wards[0]],area:wards.join("・"),radius:0,wards};
}
