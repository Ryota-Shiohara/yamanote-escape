import {journeyLines,type RailLine} from "./railJourney.ts";
import type {Connection,Timetable} from "./timedJourney";

type Stop = {s:string;a?:string;d?:string};
type Train = {id:string;r:string;y?:string;tt:Stop[]};
const version=(data:Timetable)=>JSON.stringify([data.stations,data.sourceRoutes,journeyLines]);

const seconds=(value:string)=>{
  if(!/^\d{2}:\d{2}$/.test(value)) return NaN;
  const [h,m]=value.split(":").map(Number);
  return h<24 && m<60 ? h*3600+m*60 : NaN;
};

// 祝日一覧を確認した期間だけダイヤを作り、確認できない年は案内しない。
export function makeCalendar(holidays:Record<string,string>,now=Date.now()){
  const day=new Date(now+9*3600000).toISOString().slice(0,10);
  const today=new Date(day+"T00:00:00Z");
  const start=new Date(today.getTime()-86400000),end=new Date(today.getTime()+15*86400000);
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
