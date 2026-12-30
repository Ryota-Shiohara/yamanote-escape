import {journeyLines,type RailLine} from "./railJourney.ts";
import type {Connection,Timetable} from "./timedJourney";

type Stop = {s:string;a?:string;d?:string};
type Train = {id:string;r:string;y?:string;tt:Stop[]};
const base="https://raw.githubusercontent.com/nagix/mini-tokyo-3d/master/data/train-timetables/";
const holidaysUrl="https://holidays-jp.github.io/api/v1/date.json";
const maxAge=7*86400000;
const cacheName="yamanote-timetable",cacheKey="rail";
const version=(data:Timetable)=>JSON.stringify([data.stations,data.sourceRoutes,journeyLines]);
const fresh=(data:Timetable)=>Number.isFinite(Date.parse(data.generatedAt)) && Date.now()-Date.parse(data.generatedAt)<=maxAge && Date.now()-Date.parse(data.generatedAt)>=-86400000;
const covers=(data:Timetable,date?:string)=>{
  if(!date || !/^\d{4}-\d\d-\d\d$/.test(date)) return true;
  const created=new Date(Date.parse(data.generatedAt)+9*3600000).toISOString().slice(0,10);
  return date>=created && Date.parse(date+"T00:00:00Z")<=Date.parse(created+"T00:00:00Z")+maxAge;
};

async function cached():Promise<Timetable|undefined>{
  try{
    const db=await openCache();
    return await new Promise((resolve,reject)=>{
      const req=db.transaction("data","readonly").objectStore("data").get(cacheKey);
      req.onsuccess=()=>{db.close();resolve(req.result as Timetable|undefined);};
      req.onerror=()=>{db.close();reject(req.error);};
    });
  }catch{return undefined;}
}
async function save(data:Timetable){
  try{
    const db=await openCache();
    await new Promise<void>((resolve,reject)=>{
      const tx=db.transaction("data","readwrite");
      tx.objectStore("data").put(data,cacheKey);
      tx.oncomplete=()=>{db.close();resolve();};
      tx.onerror=()=>{db.close();reject(tx.error);};
    });
  }catch{/* 端末に保存できなくても今回の検索には使う。 */}
}
function openCache():Promise<IDBDatabase>{
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(cacheName,1);
    req.onupgradeneeded=()=>req.result.createObjectStore("data");
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
}

const seconds=(value:string)=>{
  if(!/^\d{2}:\d{2}$/.test(value)) return NaN;
  const [h,m]=value.split(":").map(Number);
  return h<24 && m<60 ? h*3600+m*60 : NaN;
};

// 祝日一覧を確認した期間だけダイヤを作り、確認できない年は案内しない。
export function makeCalendar(holidays:Record<string,string>,now=Date.now()){
  const day=new Date(now+9*3600000).toISOString().slice(0,10);
  const today=new Date(day+"T00:00:00Z");
  const start=new Date(today.getTime()-86400000),end=new Date(today.getTime()+8*86400000);
  for(const year of new Set([start.getUTCFullYear(),end.getUTCFullYear()]))
    if(!holidays[`${year}-01-01`] || !holidays[`${year}-11-03`]) throw new Error("対象年の祝日が確認できません");
  const key=(d:Date)=>d.toISOString().slice(0,10).replaceAll("-","");
  const common={start_date:key(start),end_date:key(end)};
  const calendar=[
    {service_id:"Weekday",...common,monday:"1",tuesday:"1",wednesday:"1",thursday:"1",friday:"1"},
    {service_id:"Saturday",...common,saturday:"1"},
    {service_id:"SaturdayHoliday",...common,saturday:"1",sunday:"1"},
    {service_id:"Holiday",...common,sunday:"1"},
  ];
  const exceptions:{service_id:string;date:string;exception_type:string}[]=[];
  for(let ms=start.getTime();ms<=end.getTime();ms+=86400000){
    const date=new Date(ms),iso=date.toISOString().slice(0,10);
    if(!holidays[iso] || date.getUTCDay()===0) continue;
    const removed=date.getUTCDay()===6?["Saturday"]:["Weekday"];
    const added=date.getUTCDay()===6?["Holiday"]:["Holiday","SaturdayHoliday"];
    for(const service_id of removed)exceptions.push({service_id,date:key(date),exception_type:"2"});
    for(const service_id of added)exceptions.push({service_id,date:key(date),exception_type:"1"});
  }
  return {calendar,exceptions};
}

// 路線名、駅、連続区間はローカルのゲーム設定で制限する。
function converter(seed:Timetable,now:number,lines:RailLine[]){
  if(!seed.stopIds || !seed.sourceRoutes) throw new Error("駅対応データがありません");
  const indices=new Map(seed.stations.map((name,i)=>[name,i]));
  const edges=new Map<string,Set<string>>();
  for(const line of lines){
    const stations=line.circular?[...line.stations,line.stations[0]]:line.stations;
    const set=edges.get(line.name)??new Set<string>();
    for(let i=1;i<stations.length;i++){set.add(JSON.stringify([stations[i-1],stations[i]]));set.add(JSON.stringify([stations[i],stations[i-1]]));}
    edges.set(line.name,set);
  }
  const connections:Connection[]=[];
  let tripNumber=0;
  function add(line:string,routeId:string,trains:Train[]){
    const allowed=edges.get(line);
    if(!Array.isArray(trains) || !allowed) throw new Error("路線の時刻データがありません");
    for(const train of trains){
      if(train.r!==routeId || !Array.isArray(train.tt) || /express|liner|s-train/i.test(train.y??"")) continue;
      const service=train.id.split(".").reverse().find(x=>["Weekday","Saturday","SaturdayHoliday","Holiday"].includes(x));
      if(!service) continue;
      const trip=tripNumber++;
      let previous:{name?:string;departure:number;sequence:number}|undefined;
      let previousDeparture=0;
      for(let i=0;i<train.tt.length;i++){
        const stop=train.tt[i];
        if(!stop.a && !stop.d){previous=undefined;continue;}
        let arr=seconds(stop.a??stop.d!),dep=seconds(stop.d??stop.a!);
        if(!Number.isFinite(arr) || !Number.isFinite(dep)){previous=undefined;continue;}
        if(arr<10800 || arr<previousDeparture)arr+=86400;
        if(dep<arr)dep+=86400;
        previousDeparture=dep;
        const name=seed.stopIds![stop.s];
        if(previous?.name && name && allowed.has(JSON.stringify([previous.name,name])))
          connections.push([previous.departure,arr,indices.get(previous.name)!,indices.get(name)!,line,trip,service,previous.sequence,i]);
        previous={name,departure:dep,sequence:i};
      }
    }
  }
  function finish():Timetable {
    const actual=new Set(connections.map(c=>JSON.stringify([c[4],seed.stations[c[2]],seed.stations[c[3]]])));
    for(const [line,items] of edges) for(const edge of items){
      const [a,b]=JSON.parse(edge) as string[];
      if(!actual.has(JSON.stringify([line,a,b])))throw new Error("対象駅間の時刻データが不足しています");
    }
    connections.sort((a,b)=>a[0]-b[0]);
    return {...seed,generatedAt:new Date(now).toISOString(),retrieved:true,cacheVersion:version(seed),connections};
  }
  return {add,finish};
}

export function convertTimetables(seed:Timetable,feeds:Record<string,Train[]>,now=Date.now(),lines:RailLine[]=journeyLines):Timetable {
  const build=converter(seed,now,lines);
  for(const [line,routeId] of Object.entries(seed.sourceRoutes!)) build.add(line,routeId,feeds[routeId]);
  return build.finish();
}

export async function loadTimetable(date?:string):Promise<Timetable>{
  const old=await cached();
  let seed:Timetable;
  try{
    const response=await fetch("/data/rail-timetable.json");
    if(!response.ok) throw new Error("時刻表を読み込めません");
    seed=await response.json() as Timetable;
  }catch(error){
    if(old && old.cacheVersion===version(old) && fresh(old)) return old;
    throw error;
  }
  const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  if(date && Date.parse(date+"T00:00:00Z")>Date.parse(today+"T00:00:00Z")+maxAge) return seed;
  if(old && old.cacheVersion===version(seed) && fresh(old) && covers(old,date) && (!fresh(seed) || Date.parse(old.generatedAt)>=Date.parse(seed.generatedAt))) return old;
  if(fresh(seed) && covers(seed,date)){
    const available={...seed,cacheVersion:version(seed)};
    await save(available);
    return available;
  }
  if(!seed.sourceRoutes) throw new Error("更新に必要な路線データがありません");
  const holidayResponse=await fetch(holidaysUrl,{signal:AbortSignal.timeout(20000)});
  if(!holidayResponse.ok) throw new Error("祝日データの更新に失敗しました");
  const holidayText=await holidayResponse.text();
  if(holidayText.length>1_000_000) throw new Error("祝日データが大きすぎます");
  const calendar=makeCalendar(JSON.parse(holidayText) as Record<string,string>);
  const entries=Object.entries(seed.sourceRoutes);
  const build=converter(seed,Date.now(),journeyLines);
  // 必要な全路線をまとめて更新し、取得に失敗した場合は古い時刻を使わない。
  for(let i=0;i<entries.length;i+=4){
    await Promise.all(entries.slice(i,i+4).map(async ([line,route])=>{
      const filename=route.replaceAll("-","").replace(".","-").toLowerCase()+".json";
      const res=await fetch(base+filename,{signal:AbortSignal.timeout(20000)});
      if(!res.ok) throw new Error("時刻表の更新に失敗しました");
      const text=await res.text();
      if(text.length>12_000_000) throw new Error("時刻データが大きすぎます");
      build.add(line,route,JSON.parse(text) as Train[]);
    }));
  }
  const updated={...build.finish(),...calendar};
  await save(updated);
  return updated;
}
