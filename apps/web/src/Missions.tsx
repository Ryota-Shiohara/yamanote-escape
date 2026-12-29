import {useEffect,useRef,useState} from "react";
import {active,distance,initialRule,visits,type VisitRule} from "../../../functions/src/missions";
import {LogUpCamera,type ShotLocation} from "./LiveLogUp";
import {LogUpMap} from "./LogUpMap";
import {LogUpPhotoTile} from "./LogUpMedia";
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
  visit?:number;team?:string;photos?:string[];location?:ShotLocation|null;capturedAt?:number;rule?:VisitRule;channel?:string;consent?:boolean;manage?:boolean;since?:number};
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
  // 写真は共有スナップショットや端末ストレージに含めず、デモの表示中だけ保持する。
  const [localPhotos,keep]=useState<Record<number,string[]>>({});
  const hasVisits=practice?.entries.some(a=>a.kind.startsWith("visit-"));
  useEffect(()=>{if(!hasVisits || done)keep({});},[hasVisits,done]);
  function finishPractice(v:Visit,photos:string[]){
    if(!practice)return;
    practice.complete(v.kind);
    keep(old=>({...old,[v.id]:photos.map(p=>"data:image/jpeg;base64,"+p)}));
    say(v.name+" を達成　+"+initialRule.points+"pt");
  }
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
  const completed=new Map(feed?.entries.filter(p=>!p.pending).map(p=>[p.id,p]));
  const places=new Map<string,{visit:Visit;rule:VisitRule;entry?:Entry}>();
  for(const visit of visits){
    const rule=feed?.rules.find(r=>r.id===visit.id);
    if(feed && rule && active(rule,feed.elapsed))places.set(visit.name,{visit,rule,entry:completed.get(visit.id)});
  }
  const ids=Array.from(places.values()).filter(p=>!p.entry).map(p=>p.visit.id);
  return {feed,live,ids,places,completed,localPhotos,finishPractice,run,manage,busy,error,practice,message};
}
type Model=ReturnType<typeof useMissions>;

function Photo({entry,model,detail=false}:{entry:Entry;model:Model;detail?:boolean}){
  const {manage,practice,localPhotos}=model;
  const [frames,set]=useState<string[]>();
  const node=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(practice || !entry.hasPhoto)return;
    let stopped=false;
    const observer=new IntersectionObserver(records=>{
      if(!records.some(r=>r.isIntersecting))return;
      observer.disconnect();
      send({command:"photo",manage,visit:entry.id,team:entry.team}).then(r=>{
        if(!stopped)set(r.photos.map((photo:string)=>"data:image/jpeg;base64,"+photo));
      }).catch(()=>{if(!stopped)set([]);});
    });
    observer.observe(node.current!);
    return ()=>{stopped=true;observer.disconnect();};
  },[entry.id,entry.team,entry.hasPhoto,manage,practice]);
  const images=practice?localPhotos[entry.id]:entry.hasPhoto?frames:undefined;
  const name=title(entry.id);
  const [loaded,setLoaded]=useState(0);
  const waitForPair=detail && images?.length===2 && loaded!==3;
  const markLoaded=(bit:number)=>setLoaded(value=>value|bit);
  return <div ref={node} className="visit-photo" aria-busy={waitForPair}>
    {images?.length===2?<LogUpPhotoTile name={name}
      outer={<img onLoad={detail?()=>markLoaded(1):undefined} onError={()=>markLoaded(1)} src={images[0]} alt={name+"の外カメラ写真"}/>}
      inner={<img onLoad={detail?()=>markLoaded(2):undefined} onError={()=>markLoaded(2)} src={images[1]} alt={name+"の内カメラ写真"}/>}
      controls={<div className="visit-preview-info">
        <div>{entry.name}　{practice?"経過 "+clock(entry.capturedAt):at(entry.capturedAt)}</div>
        {entry.position?<ShotMap position={entry.position}/>:!practice && "位置情報なし"}
      </div>}/>:images?.length===1?<img src={images[0]} alt={name}/>:
      <div className="log-photo-placeholder">{practice || !entry.hasPhoto?"写真なし":images?"写真を取得できません":"読込中…"}</div>}
  </div>;
}

export function MapVisit({model,name}:{model:Model;name:string}){
  const point=model.places.get(name);
  if(!point)return null;
  const {visit,rule,entry}=point;
  return <div className="map-visit">
    {entry?<Photo key={keyOf(entry)} entry={entry} model={model}/>:
      <img src={"/mission-examples/"+visit.id+".jpg"} alt={visit.line+"の構図例"}/>}
    <div>
      <div className="map-visit-status"><span>{entry?"✓ 達成済み":"未達成"}</span><b>+{entry?.points??rule.points} pt</b></div>
      <strong>{name}</strong>
      <div>{visit.line}を撮影</div>
      <small>半径 {rule.radius} m 以内 ／ 先着1チーム</small>
      {entry && <small>{entry.name}　{model.practice?"経過 "+clock(entry.capturedAt):at(entry.capturedAt)}</small>}
    </div>
  </div>;
}

function ShotMap({position}:{position:ShotLocation}){
  const [expanded,toggle]=useState(false);
  return <>
    <button aria-expanded={expanded} onClick={()=>toggle(!expanded)}>
      {expanded?"地図を閉じる":"撮影地点を見る"}　{position.latitude.toFixed(6)}, {position.longitude.toFixed(6)}
    </button>
    {expanded && <LogUpMap latitude={position.latitude} longitude={position.longitude}/>}
  </>;
}

function Settings({model,rule}:{model:Model;rule:VisitRule & {id:number}}){
  const fields={radius:"半径（m）",points:"得点",start:"開始分（-1で手動）",until:"終了分（0で常設）"};
  return <details><summary>配信・得点設定</summary>
    <form onSubmit={e=>{
      e.preventDefault();
      const values=new FormData(e.currentTarget);
      const next=Object.fromEntries(Object.keys(fields).map(k=>[k,Number(values.get(k))])) as VisitRule;
      if(next.start!==-1)next.start*=60000;
      next.until*=60000;
      void model.run({command:"configure",visit:rule.id,rule:{...initialRule,...next}});
    }}>
      {(Object.keys(fields) as (keyof typeof fields)[]).map(k=><label key={k}>{fields[k]}
        <input name={k} type="number" required min={k==="start"?-1:k==="points"||k==="radius"?1:0}
          defaultValue={(k==="start" || k==="until") && rule[k]>0?Math.floor(rule[k]/60000):rule[k]}/></label>)}
      <button disabled={model.busy}>設定を保存</button>
    </form>
    {rule.start===-1 && <button disabled={model.busy} onClick={()=>model.run({command:"configure",visit:rule.id,rule:{...rule,start:0}})}>今すぐ公開</button>}
  </details>;
}

function useNearby(enabled:boolean){
  const [fix,set]=useState<GeolocationPosition|null>();
  useEffect(()=>{
    if(!enabled){set(undefined);return;}
    if(!navigator.geolocation){set(null);return;}
    let watch:number|undefined;
    let expiry:number|undefined;
    function stop(){
      if(watch!==undefined)navigator.geolocation.clearWatch(watch);
      clearTimeout(expiry);
      watch=undefined;
    }
    function update(){
      stop();
      set(undefined);
      if(document.hidden)return;
      watch=navigator.geolocation.watchPosition(p=>{
        set(p);
        clearTimeout(expiry);
        expiry=window.setTimeout(update,30000);
      },e=>{
        set(null);
        if(e.code!==e.PERMISSION_DENIED){
          clearTimeout(expiry);
          expiry=window.setTimeout(update,15000);
        }
      },{enableHighAccuracy:true,maximumAge:3000,timeout:10000});
    }
    update();
    document.addEventListener("visibilitychange",update);
    return ()=>{stop();document.removeEventListener("visibilitychange",update);};
  },[enabled]);
  return fix;
}

function VisitHistory({model}:{model:Model}){
  const {feed,manage,busy,run,practice}=model;
  if(!feed?.entries.length)return <p className="notice">まだ達成記録はありません。</p>;
  return <div className="visit-gallery">{feed.entries.map(p=>
    <article key={keyOf(p)} className="visit-record">
      <Photo entry={p} model={model}/>
      <h3>{title(p.id)}</h3>
      <div className="visit-meta">
        <time>{practice?"経過 "+clock(p.capturedAt):at(p.capturedAt)}</time>
        <small>{p.pending?"確認待ち":"+"+p.points+" pt"}</small>
      </div>
      <p>{p.name}</p>
      {manage && <div className="actions-row">
        {p.pending && <button disabled={busy} onClick={()=>run({command:"approve",visit:p.id,team:p.team})}>承認して公開</button>}
        <button disabled={busy} onClick={()=>{if(confirm("写真と記録を削除し、得点を取り消しますか？"))void run({command:"cancel",visit:p.id,team:p.team});}}>取り消す</button>
      </div>}
    </article>
  )}</div>;
}

const areas=[
  ["池袋・駒込・早稲田",[15,19,1,2]],
  ["上野・本郷・御茶ノ水",[3,13,17,4,16]],
  ["新宿・四ツ谷",[20,21,7,5]],
  ["丸の内・皇居・永田町",[12,6,22]],
  ["六本木・広尾",[9,10]],
  ["芝・三田・高輪・大崎",[11,8,14,18]],
] as const;

function VisitDetail({visit,rule,close,locate,shoot,entry,model}:{entry?:Entry;model:Model;visit:Visit;rule:VisitRule;close:()=>void;locate:(v:Visit)=>void;shoot?:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return <dialog ref={ref} className="visit-detail" aria-label={visit.name} onCancel={close}
    onClick={e=>{if(e.target===ref.current)close();}}>
    <div>
      {entry?<Photo detail key={keyOf(entry)} entry={entry} model={model}/>:
        <img src={"/mission-examples/"+visit.id+".jpg"} alt={visit.line+"の構図例"}/>}
      <button className="visit-close" aria-label="閉じる" onClick={close}>×</button>
      <div className="visit-meta"><small>{entry?"✓ 達成済み":"半径 "+rule.radius+" m ／ 先着1チーム"}</small><b>+{entry?.points??rule.points} pt</b></div>
      <h3>{visit.name}</h3>
      {entry?<p>{entry.name}　{model.practice?"経過 "+clock(entry.capturedAt):at(entry.capturedAt)}</p>:<p>{visit.line}を撮影</p>}
      <div className="actions-row">
        <button onClick={()=>{close();locate(visit);}}>地図で見る</button>
        {!entry && shoot && <button className="call" onClick={()=>{close();shoot();}}>デモで撮影</button>}
      </div>
    </div>
  </dialog>;
}

function VisitAreas({places,locate,inspect,completed}:{completed:Map<number,Entry>;places:Visit[];inspect:(v:Visit)=>void;locate:(p:Place)=>void}){
  return <>{areas.map(([name,ids])=>{
    const group=ids.flatMap(id=>places.filter(v=>v.id===id));
    if(!group.length)return null;
    return <section className="visit-area" key={name}>
      <h3>{name}</h3>
      <ul className="visit-list">{group.map(v=><li key={v.id} data-completed={completed.has(v.id)}>
        <button className="visit-name" aria-haspopup="dialog" onClick={()=>inspect(v)}>{completed.has(v.id) && <span aria-label="達成済み">✓</span>}{v.name}</button>
        <button type="button" aria-label={v.name+"を地図で見る"} onClick={()=>locate(v)}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" fill="none">
            <path d="M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3ZM9 2v17m6-14v17"/>
          </svg>
        </button>
      </li>)}</ul>
    </section>;
  })}</>;
}

export function Missions({model,locate,running}:{model:Model;locate:(p:Place)=>void;running:boolean}){
  const {feed,busy,manage,practice,run,ids}=model;
  const [history,show]=useState(false);
  const [camera,open]=useState<Visit>();
  const [online,connect]=useState(navigator.onLine);
  const [detail,inspect]=useState<Visit>();
  useEffect(()=>{
    const update=()=>connect(navigator.onLine);
    window.addEventListener("offline",update);window.addEventListener("online",update);
    return ()=>{window.removeEventListener("offline",update);window.removeEventListener("online",update);};
  },[]);
  const canShoot=!!feed?.canShoot && running && !manage;
  const {completed,places}=model;
  const available=Array.from(places.values(),p=>p.visit);
  const eligible=available.filter(v=>ids.includes(v.id) && !feed?.entries.some(p=>p.id===v.id && p.team===feed.own));
  const tracking=canShoot && !practice && online && !history && !camera && eligible.length>0;
  const fix=useNearby(tracking);
  const rule=feed?.rules.find(r=>r.id===camera?.id);
  const cameraAllowed=canShoot && !!rule && eligible.some(v=>v.id===camera?.id);
  useEffect(()=>{if(!cameraAllowed || (!practice && !online))open(undefined);},[cameraAllowed,online,practice]);
  const point=practice?.point;
  const pos=point?{longitude:point[0],latitude:point[1],accuracy:0}:fix?.coords;
  const nearby=canShoot && pos && (practice || online)?eligible.filter(v=>{
    const r=feed!.rules.find(r=>r.id===v.id)!;
    return pos.accuracy<=r.radius && distance(v.point,pos)<=r.radius;
  }).sort((a,b)=>distance(a.point,pos)-distance(b.point,pos)):[];
  const others=available.filter(v=>!nearby.includes(v));
  const total=feed?.entries.reduce((n,p)=>n+(p.team===feed.own?p.points:0),0);
  return <section className="visits">
    <h2>ミッション {feed?.own && <small>チーム合計 {total} pt</small>}</h2>
    {!feed?<p>{model.error || (model.live?"読み込み中…":"配信中のミッションはありません。")}</p>:<>
      {manage && <form onSubmit={e=>{e.preventDefault();void run({command:"channel",channel:String(new FormData(e.currentTarget).get("channel")).trim()});}}>
        <label>Discord通知先（空欄で停止）<input name="channel" defaultValue={feed.channel} inputMode="numeric"/></label>
        <button disabled={busy}>通知先を保存</button>
      </form>}
      <div className="visit-switch">
        <button aria-pressed={!history} onClick={()=>show(false)}>{manage?"配信設定":"開催中"} {manage?feed.rules.length:available.length}</button>
        <button aria-pressed={history} onClick={()=>show(true)}>達成履歴 {feed.entries.length}</button>
      </div>
      {history?<VisitHistory model={model}/>:manage?feed.rules.map(r=>
        <article key={r.id}>
          <h3>{title(r.id)}</h3>
          <small>{r.points} pt ／ 半径 {r.radius} m ／ {feed.entries.some(p=>p.id===r.id&&!p.pending)?"達成済み":r.start===-1?"手動公開待ち":active(r,feed.elapsed)?"公開中":r.start>feed.elapsed?"公開予定":"終了"}</small>
          <Settings model={model} rule={r}/>
        </article>):<>
        {practice && canShoot && <p className="notice">地点名を押すと、現地に行かずに撮影を試せます。</p>}
        {nearby.map(v=><article className="visit-ready" key={v.id}>
          <figure><img src={"/mission-examples/"+v.id+".jpg"} alt={v.line+"の構図例"}/></figure>
          <div><small>撮影できます　+{feed.rules.find(r=>r.id===v.id)!.points} pt</small>
            <h3>{v.name}</h3><p>{v.line}を撮影</p>
            <button disabled={busy} onClick={()=>open(v)}>
              <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" stroke="currentColor" strokeWidth="2" fill="none"><path d="M3 6h5l2-3h4l2 3h5v15H3Z"/><circle cx="12" cy="13" r="4"/></svg>
              撮影する
            </button>
          </div>
        </article>)}
        {!available.length?<p>開催中のミッションはありません。</p>:<div className="visit-note">
          <small>各地点 先着1チーム</small>
          {canShoot && !practice && <small role="status">{!online?"圏外・撮影不可":tracking && fix===undefined?"測位中…":fix===null?"測位できません":""}</small>}
        </div>}
        <VisitAreas completed={completed} places={others} locate={locate} inspect={inspect}/>
        {detail && available.includes(detail) && <VisitDetail model={model} entry={completed.get(detail.id)} visit={detail} rule={feed.rules.find(r=>r.id===detail.id)!}
          close={()=>inspect(undefined)} locate={locate} shoot={practice && canShoot?()=>open(detail):undefined}/>}
        {tracking && eligible.some(v=>others.includes(v)) && <details><summary>現地で撮影ボタンが出ない場合</summary>
          <p>位置がずれている場合は地点を選び、撮影して運営の確認を依頼できます。</p>
          <select aria-label="救済申請する地点" value="" onChange={e=>open(eligible.find(v=>v.id===Number(e.target.value)))}>
            <option value="">地点を選択</option>
            {eligible.filter(v=>others.includes(v)).map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
          </select></details>}
      </>}
      {camera && (online || practice) && cameraAllowed && <LogUpCamera mission={camera} practice={!!practice} available={!busy} close={()=>open(undefined)}
        submit={async(photos,location,capturedAt)=>{
          open(undefined);
          if(practice){model.finishPractice(camera,photos);return;}
          if(!navigator.onLine)return;
          await run({command:"submit",visit:camera.id,photos,location,capturedAt,consent:true});
        }}/>}
    </>}
  </section>;
}
