import {useEffect,useRef,useState} from "react";
import {active,distance,initialRule,reward,visits,type VisitRule} from "../../../functions/src/missions";
import {encode,locate as gps,type ShotLocation} from "./LiveLogUp";
import {LogUpMap} from "./LogUpMap";
import {LogUpShutter} from "./LogUpMedia";
import {roster} from "./session";
import type {Practice} from "./Tabs";
import type {Place} from "./transport";
import {clock} from "./time";
import "./missions.css";

type Visit=typeof visits[number];
type Team={name:string;mine:boolean;hunter:boolean};
type Entry={teamIndex:number;team:string;name:string;id:number;capturedAt:number;points:number;pending:boolean;position?:ShotLocation;hasPhoto?:boolean};
type Feed={revision?:number;entries:Entry[];rules:(VisitRule & {id:number})[];canShoot:boolean;own:string|null;elapsed:number;channel?:string};
export type MissionTask={action:"mission";command:"submit"|"list"|"photo"|"approve"|"cancel"|"configure"|"channel";
  visit?:number;team?:string;photo?:string;location?:ShotLocation|null;capturedAt?:number;rule?:VisitRule;channel?:string;consent?:boolean;manage?:boolean;since?:number};
type Task=Omit<MissionTask,"action">;
const send=(task:Task)=>roster({action:"mission",...task},AbortSignal.timeout(25000));
const at=(stamp:number)=>new Date(stamp).toLocaleTimeString("ja-JP",{timeZone:"Asia/Tokyo",hour12:false});
const title=(id:number)=>visits.find(v=>v.id===id)!.name;
const keyOf=(p:Entry)=>[p.id,p.team,p.capturedAt,p.pending].join("/");
const defaults=visits.map(v=>({...initialRule,id:v.id}));

export function useMissions(live:boolean,manage:boolean,practice:Practice|undefined,teams:Team[],running:boolean,done:boolean){
  const [data,set]=useState<Feed>();
  const [message,say]=useState("");
  const [error,fail]=useState("");
  const [version,reload]=useState(0);
  const [busy,lock]=useState(false);
  const seen=useRef<Set<string>|null>(null);
  useEffect(()=>{
    if(!live)return;
    let previous:Feed|undefined;
    let stopped=false;
    let timer:number;
    async function sync(){
      if(!document.hidden){
        try{
          const next:Feed=await send({command:"list",manage,since:previous?.revision});
          if(!next.entries && previous)next.entries=previous.entries;
          previous=next;
          if(stopped)return;
          const latest=next.entries.find(p=>!p.pending && seen.current && !seen.current.has(keyOf(p)));
          seen.current=new Set(next.entries.map(keyOf));
          if(latest)say(latest.name+" が "+title(latest.id)+" を達成　+"+latest.points+"pt");
          set(next);fail("");
        }catch{if(!stopped){set(undefined);fail("ミッションの同期に失敗しました。再接続中です。");}}
      }
      if(!stopped && (!done || !previous))timer=window.setTimeout(sync,10000);
    }
    void sync();
    return ()=>{stopped=true;clearTimeout(timer);};
  },[live,manage,version,done]);
  useEffect(()=>{if(message){const t=setTimeout(()=>say(""),6000);return ()=>clearTimeout(t);}},[message]);
  const index=teams.findIndex(t=>t.mine);
  const feed:Feed|undefined=live?data:practice?{
    rules:defaults,own:String(index),canShoot:running && index>=0 && !teams[index].hunter,elapsed:0,
    entries:practice.entries.flatMap(a=>{
      const v=visits.find(m=>m.kind===a.kind);
      return v?[{teamIndex:a.team,team:String(a.team),name:teams[a.team]?.name,id:v.id,capturedAt:a.elapsed,points:initialRule.points,pending:false}]:[];
    }).reverse(),
  }:undefined;
  async function run(task:Task){
    if(busy)return;
    lock(true);
    try{
      const result=await send({...task,manage});
      say(result.pending?"運営に救済を申請しました":result.sent===false?"達成しました。Discordへの通知に失敗しました":result.points?"達成！ +"+result.points+"pt":"更新しました");
    }catch(e){
      const errors:Record<string,string>={already_posted:"チームで受付済みです",mission_full:"先着枠は終了しました",mission_closed:"現在は受け付けていません",invalid_rule:"設定値を確認してください",stale_photo:"時刻・測位が古いため再撮影してください"};
      say(errors[(e as Error).message]??"送信を確認できません。履歴を確認してください");
    }finally{reload(n=>n+1);lock(false);}
  }
  const ids=feed?.rules.filter(r=>active(r,feed.elapsed)).map(r=>r.id)??[];
  return {feed,live,ids,run,manage,busy,error,practice,message};
}
type Model=ReturnType<typeof useMissions>;

function Camera({visit,radius,close,submit}:{visit:Visit;radius:number;close:()=>void;submit:(task:Task)=>void}){
  const video=useRef<HTMLVideoElement>(null);
  const [error,fail]=useState("");
  const [ready,set]=useState(false);
  const shooting=useRef(false);
  const [fix,position]=useState<ShotLocation|null>();
  const [online,connect]=useState(navigator.onLine);
  useEffect(()=>{
    let stopped=false,stream:MediaStream|undefined;
    const update=()=>connect(navigator.onLine);
    window.addEventListener("offline",update);window.addEventListener("online",update);
    async function start(){
      try{
        stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:"environment"},width:{ideal:1920}}});
        if(stopped){stream.getTracks().forEach(t=>t.stop());return;}
        video.current!.srcObject=stream;
      }catch{if(!stopped)fail("カメラの使用を許可してください。");}
    }
    void start();
    const watch=navigator.geolocation?.watchPosition(({coords,timestamp})=>position({
      latitude:coords.latitude,longitude:coords.longitude,accuracy:coords.accuracy,capturedAt:Math.round(timestamp),
    }),()=>position(null),{enableHighAccuracy:true,timeout:7000,maximumAge:0});
    if(watch===undefined)position(null);
    return ()=>{stopped=true;stream?.getTracks().forEach(t=>t.stop());
      if(watch!==undefined)navigator.geolocation.clearWatch(watch);
      window.removeEventListener("offline",update);window.removeEventListener("online",update);};
  },[]);
  async function shoot(){
    if(shooting.current || !ready || !navigator.onLine || !video.current)return;
    shooting.current=true;set(false);
    try{
      const capturedAt=Date.now(),photo=encode(video.current).split(",")[1];
      const location=fix && Math.abs(capturedAt-fix.capturedAt)<9000?fix:await gps();
      if(!video.current)return;
      if(!navigator.onLine){fail("通信が切れました。再撮影してください。");shooting.current=false;set(true);return;}
      submit({command:"submit",visit:visit.id,photo,capturedAt,location,consent:true});
    }catch{fail("撮影できませんでした。");shooting.current=false;set(true);}
  }
  return <div className="visit-camera" role="dialog" aria-label="ミッション撮影">
    <b>{visit.name} ／ {visit.line}</b>
    <video muted autoPlay playsInline ref={video} onCanPlay={()=>{if(!shooting.current)set(true);}}/>
    <p>{error || (!online?"圏外では撮影できません":fix===undefined?"測位中…":fix?
      "目的地まで約"+Math.round(distance(visit.point,fix))+"m ／ 半径"+radius+"m以内":"測位できません")}</p>
    <p>撮影で写真・時刻・正確な位置を鬼を含む全員に即時公開します。範囲外・測位不良時は運営に申請し、承認後に公開します。</p>
    <LogUpShutter disabled={!online || !ready || fix===undefined} shoot={shoot}/>
    <button onClick={close}>閉じる</button>
  </div>;
}

function Photo({entry,manage}:{entry:Entry;manage:boolean}){
  const [src,set]=useState("");
  const node=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    let stopped=false;
    const observer=new IntersectionObserver(records=>{
      if(!records.some(r=>r.isIntersecting))return;
      observer.disconnect();
      send({command:"photo",manage,visit:entry.id,team:entry.team}).then(r=>{
        if(!stopped)set("data:image/jpeg;base64,"+r.image);
      }).catch(()=>{if(!stopped)set("error");});
    });
    observer.observe(node.current!);
    return ()=>{stopped=true;observer.disconnect();};
  },[entry.id,entry.team,manage]);
  return <div ref={node} className="visit-photo">{src==="error"?"写真を取得できません":src?<img src={src} alt={title(entry.id)}/>:"読込中…"}</div>;
}

function Settings({model,rule}:{model:Model;rule:VisitRule & {id:number}}){
  const fields={radius:"半径（m）",points:"得点",limit:"先着数（0で全組）",drop:"順位ごとの減点",start:"開始分（-1で手動）",until:"終了分（0で常設）"};
  return <details><summary>配信・得点設定</summary>
    <form onSubmit={e=>{
      e.preventDefault();
      const values=new FormData(e.currentTarget);
      const next=Object.fromEntries(Object.keys(fields).map(k=>[k,Number(values.get(k))])) as VisitRule;
      if(next.start!==-1)next.start*=60000;
      next.until*=60000;
      void model.run({command:"configure",visit:rule.id,rule:next});
    }}>
      {(Object.keys(fields) as (keyof VisitRule)[]).map(k=><label key={k}>{fields[k]}
        <input name={k} type="number" required min={k==="start"?-1:k==="points"||k==="radius"?1:0}
          defaultValue={(k==="start" || k==="until") && rule[k]>0?Math.floor(rule[k]/60000):rule[k]}/></label>)}
      <button disabled={model.busy}>設定を保存</button>
    </form>
    {rule.start===-1 && <button disabled={model.busy} onClick={()=>model.run({command:"configure",visit:rule.id,rule:{...rule,start:0}})}>今すぐ公開</button>}
  </details>;
}

export function Missions({model,locate,running}:{model:Model;locate:(p:Place)=>void;running:boolean}){
  const {feed,busy,manage,practice,run}=model;
  const [history,show]=useState(false);
  const [mapKey,viewMap]=useState("");
  const [camera,open]=useState<Visit>();
  const [online,connect]=useState(navigator.onLine);
  useEffect(()=>{
    const update=()=>connect(navigator.onLine);
    window.addEventListener("offline",update);window.addEventListener("online",update);
    return ()=>{window.removeEventListener("offline",update);window.removeEventListener("online",update);};
  },[]);
  useEffect(()=>{if(!running || !feed?.canShoot)open(undefined);},[running,feed?.canShoot]);
  const rule=feed?.rules.find(r=>r.id===camera?.id);
  const total=feed?.entries.reduce((n,p)=>n+(p.team===feed.own?p.points:0),0);
  return <section className="visits">
    <h2>ミッション {feed?.own && <small>チーム合計 {total} pt</small>}</h2>
    {practice && <p className="notice">デモ用の模擬達成です。撮影・測位・本番への加点はありません。</p>}
    {!feed?<p>{model.error || (model.live?"読み込み中…":"配信中のミッションはありません。")}</p>:<>
      {manage && <form onSubmit={e=>{e.preventDefault();void run({command:"channel",channel:String(new FormData(e.currentTarget).get("channel")).trim()});}}>
        <label>Discord通知先（空欄で停止）<input name="channel" defaultValue={feed.channel} inputMode="numeric"/></label>
        <button disabled={busy}>通知先を保存</button>
      </form>}
      <div className="visit-switch">
        <button aria-pressed={!history} onClick={()=>show(false)}>{manage?"配信設定":"開催中"} {feed.rules.length}</button>
        <button aria-pressed={history} onClick={()=>show(true)}>達成履歴 {feed.entries.length}</button>
      </div>
      {history?<>
        {!feed.entries.length && <p>まだ達成記録はありません。</p>}
        {feed.entries.map(p=><article key={keyOf(p)}>
          <small>{p.name} ／ {practice?"経過 "+clock(p.capturedAt):at(p.capturedAt)}　{p.pending?"確認待ち":"+"+p.points+" pt"}</small>
          <h3>{title(p.id)}</h3>
          {p.hasPhoto && <Photo entry={p} manage={manage}/>}
          {p.position?<><button aria-expanded={mapKey===keyOf(p)} onClick={()=>viewMap(mapKey===keyOf(p)?"":keyOf(p))}>
            撮影地点　{p.position.latitude.toFixed(6)}, {p.position.longitude.toFixed(6)}</button>
            {mapKey===keyOf(p) && <LogUpMap latitude={p.position.latitude} longitude={p.position.longitude}/>}</>:!practice && <small>位置情報なし</small>}
          {manage && <div className="actions-row">
            {p.pending && <button disabled={busy} onClick={()=>run({command:"approve",visit:p.id,team:p.team})}>承認して公開</button>}
            <button disabled={busy} onClick={()=>{if(confirm("写真と記録を削除し、得点を取り消しますか？"))void run({command:"cancel",visit:p.id,team:p.team});}}>取り消す</button>
          </div>}
        </article>)}
      </>:<>
        {!feed.rules.length && <p>開催中のミッションはありません。</p>}
        {feed.rules.map(r=>{
          const v=visits.find(x=>x.id===r.id)!;
          const entries=feed.entries.filter(p=>p.id===v.id);
          const mine=entries.find(p=>p.team===feed.own);
          const count=entries.filter(p=>!p.pending).length;
          const points=reward(r,count);
          return <article key={v.id}>
            <div className="visit-meta"><small>#{String(v.id).padStart(2,"0")}　{count}組達成 {r.limit>0 && "／先着"+r.limit+"組"}</small>
            <b>{mine?.pending?"確認待ち":mine?"達成済み +"+mine.points+" pt":points?"+"+points+" pt":"受付終了"}</b></div>
            <h3>{v.name}</h3><p>{v.line}を撮影</p>
            <small>半径 {r.radius} m　{r.start===-1?"手動公開待ち":r.start>feed.elapsed?"開始まで "+clock(r.start-feed.elapsed):r.until?"残り "+clock(Math.max(0,r.until-feed.elapsed)):"常設"}</small>
            {manage?<Settings model={model} rule={r}/>:<div className="actions-row">
              <button onClick={()=>locate(v)}>地図で見る ↗</button>
              {running && feed.canShoot && !mine && points>0 && <button className="call" disabled={busy || (!practice && !online)}
                onClick={()=>practice?practice.complete(v.kind):open(v)}>{practice?"達成を試す":online?"撮影する":"圏外"}</button>}
            </div>}
          </article>;
        })}
      </>}
      {camera && rule && running && feed.canShoot && <Camera visit={camera} radius={rule.radius} close={()=>open(undefined)} submit={task=>{open(undefined);void run(task);}}/>}
    </>}
  </section>;
}
