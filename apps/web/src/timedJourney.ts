export type Connection = [number,number,number,number,string,number,string,number,number];
type Calendar = {service_id:string;start_date:string;end_date:string;[day:string]:string};
type Exception = {service_id:string;date:string;exception_type:string};
export type Timetable = {generatedAt:string;stations:string[];calendar:Calendar[];exceptions:Exception[];connections:Connection[];
  stopIds?:Record<string,string>;sourceRoutes?:Record<string,string>;retrieved?:boolean;cacheVersion?:string};
export type TimedLeg = {line:string;from:string;to:string;departure:number;arrival:number;stations:string[]};

// JSTの日付をUTCとして扱い、端末のタイムゾーンに依存させない。
const dateKey=(date:Date)=>date.toISOString().slice(0,10).replaceAll("-","");
const weekdays=["sunday","monday","tuesday","wednesday","thursday","friday","saturday"];
function servicesOn(data:Timetable,date:Date){
  const day=dateKey(date),dayName=weekdays[date.getUTCDay()];
  const active=new Set(data.calendar.filter(c=>c.start_date<=day && day<=c.end_date && c[dayName]==="1").map(c=>c.service_id));
  for(const e of data.exceptions) if(e.date===day){if(e.exception_type==="1")active.add(e.service_id);else if(e.exception_type==="2")active.delete(e.service_id);}
  return active;
}
type Step={connection:Connection;departure:number;arrival:number;previous?:Step};
type Arrival={time:number;step?:Step;first?:boolean};

export function findTimedJourney(data:Timetable,from:string,to:string,date:string,time:string,now=Date.now()):TimedLeg[] | null {
  const start=data.stations.indexOf(from),end=data.stations.indexOf(to);
  if(start<0 || end<0 || !/^\d{4}-\d\d-\d\d$/.test(date) || !/^\d\d:\d\d$/.test(time)) return null;
  const midnight=new Date(date+"T00:00:00Z"),[hour,minute]=time.split(":").map(Number);
  if(!Number.isFinite(midnight.getTime()) || midnight.toISOString().slice(0,10)!==date || hour>23 || minute>59) return null;
  const generated=Date.parse(data.generatedAt);
  // 更新されなくなった時刻表を、開催日の時刻として案内し続けない。
  if(!Number.isFinite(generated) || now-generated>14*86400000 || now-generated < -86400000) return null;
  const generatedDay=new Date(generated+9*3600000).toISOString().slice(0,10);
  if(date<generatedDay || midnight.getTime()>new Date(generatedDay+"T00:00:00Z").getTime()+14*86400000) return null;
  if(start===end) return [];
  const requested=hour*3600+minute*60;
  const connections:{c:Connection;offset:number;key:string}[]=[];
  for(const offset of [-86400,0,86400]){
    const serviceDate=new Date(midnight.getTime()+offset*1000),active=servicesOn(data,serviceDate);
    for(const c of data.connections) if(active.has(c[6]) && c[0]+offset>=requested){
      connections.push({c,offset,key:dateKey(serviceDate)+":"+c[5]});
    }
  }
  connections.sort((a,b)=>(a.c[0]+a.offset)-(b.c[0]+b.offset));
  const arrivals=new Map<number,Arrival>([[start,{time:requested,first:true}]]);
  const trains=new Map<string,{station:number;sequence:number;step:Step}>();
  for(const {c,offset,key} of connections){
    const [departure,arrival,origin,destination]=c;
    const dep=departure+offset,arr=arrival+offset;
    if(arr<dep) continue;
    const previous=trains.get(key),at=arrivals.get(origin);
    const continuation=previous?.station===origin && previous.sequence===c[7] && previous.step.arrival<=dep ? previous.step : undefined;
    const canBoard=at && at.time+(at.first?0:300)<=dep;
    if(!continuation && !canBoard) continue;
    const step:Step={connection:c,departure:dep,arrival:arr,previous:continuation??at?.step};
    trains.set(key,{station:destination,sequence:c[8],step});
    const best=arrivals.get(destination);
    if(!best || arr<best.time) arrivals.set(destination,{time:arr,step});
  }
  let step=arrivals.get(end)?.step;
  if(!step) return null;
  const path:Step[]=[];
  while(step){path.push(step);step=step.previous;}
  path.reverse();
  const legs:TimedLeg[]=[];
  let tripKey="";
  for(const item of path){
    const c=item.connection,key=c[5]+":"+(item.departure-c[0]);
    let leg=legs.at(-1);
    if(!leg || key!==tripKey){
      leg={line:c[4],from:data.stations[c[2]],to:data.stations[c[3]],departure:item.departure,arrival:item.arrival,
        stations:[data.stations[c[2]],data.stations[c[3]]]};
      legs.push(leg);tripKey=key;
    }else {leg.to=data.stations[c[3]];leg.arrival=item.arrival;leg.stations.push(leg.to);}
  }
  return legs;
}
