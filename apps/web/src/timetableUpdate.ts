import {journeyLines} from "./railJourney.ts";
import type {Timetable} from "./timedJourney";

const published="https://storage.googleapis.com/yamanote-escape-timetable/rail-timetable.json";
const maxAge=14*86400000;
const cacheName="yamanote-timetable",cacheKey="rail";
const version=(data:Timetable)=>JSON.stringify([data.stations,data.sourceRoutes,journeyLines]);
const fresh=(data:Timetable)=>Number.isFinite(Date.parse(data.generatedAt)) && Date.now()-Date.parse(data.generatedAt)<=maxAge && Date.now()-Date.parse(data.generatedAt)>=-86400000;
const covers=(data:Timetable,date?:string)=>{
  if(!date || !/^\d{4}-\d\d-\d\d$/.test(date)) return true;
  const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  // どのデータでも対象外の日付は、検索側で対象外として案内する。
  if(Date.parse(date+"T00:00:00Z")>Date.parse(today+"T00:00:00Z")+maxAge) return true;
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

// 週1回を目安に更新し、失敗時は14日間有効なキャッシュを使う。
export async function loadTimetable(date?:string):Promise<Timetable>{
  const old=await cached();
  const usable=old && old.cacheVersion===version(old) && fresh(old) && covers(old,date);
  if(usable && Date.now()-Date.parse(old.generatedAt)<7*86400000) return old;
  for(const url of [published,"/data/rail-timetable.json"]){
    if(url!==published && usable) return old;
    try{
      const response=await fetch(url,{signal:AbortSignal.timeout(20000)});
      if(!response.ok) continue;
      const data=await response.json() as Timetable;
      if(!Array.isArray(data.stations) || !Array.isArray(data.connections) || !Array.isArray(data.calendar) || !Array.isArray(data.exceptions)) continue;
      if(data.cacheVersion && data.cacheVersion!==version(data)) continue;
      if(!fresh(data) || !covers(data,date)) continue;
      if(usable && Date.parse(data.generatedAt)<=Date.parse(old.generatedAt)) return old;
      const available={...data,cacheVersion:version(data)};
      await save(available);
      return available;
    }catch{/* 通信断では次の候補を確認する。 */}
  }
  throw new Error("有効な時刻表を取得できません");
}
