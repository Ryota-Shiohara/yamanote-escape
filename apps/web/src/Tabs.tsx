import { useEffect, useRef, useState } from "react";
import { rail, normalize, type Place } from "./transport";
import {findRailJourney,journeyLines,journeyStations,type RailLeg} from "./railJourney";
import {nearestRail} from "./nearestRail";
import {findTimedJourney,type Timetable,type TimedLeg} from "./timedJourney";
import {loadTimetable} from "./timetableUpdate";
import {routeColor} from "./railStyle";
import type { GameEvent } from "../../../functions/src/game";
import type { Activity } from "../../../functions/src/simulation";
import { clock } from "./time";
import {LogUpBlank,LogUpCaptureScreen,LogUpPair,LogUpPhotoTile,LogUpShutter,logUpCameraDelay,logUpRearSettleTime} from "./LogUpMedia";
import "./tabs.css";

type Team = {name:string; hunter:boolean; mine:boolean; area?:string};
export type Practice = {point?:number[]; entries: Activity[]; complete:(kind:Activity["kind"])=>void};
type Props = { teams:Team[]; practice?:Practice; running:boolean; locate:(p:Place)=>void };

const icons = [
  "M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3ZM9 2v17m6-14v17",
  "M5 17V5Q5 2 12 2T19 5V17Q19 19 17 19H7Q5 19 5 17ZM5 12H19M8 15h1m6 0h1M8 19l-3 3m11-3 3 3M5 6h14",
  "M3 6h5l2-3h4l2 3h5a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  "M5 22V3m0 1c5-5 9 5 15 0v10c-6 5-10-5-15 0",
  "M3 6h3m3 0h12M3 12h3m3 0h12M3 18h3m3 0h12",
];
export function Navigation({tab,select}:{tab:number;select:(t:number)=>void}) {
  return <nav aria-label="ゲーム画面">{["マップ","交通機関","LOG UP","ミッション","ゲーム状況"].map((name,i)=>
    <button key={i} aria-pressed={i===tab} onClick={()=>select(i)}>
      <svg viewBox="0 0 24 24" width="22" height="22" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" fill="none" aria-hidden="true">
        <path d={icons[i]}/>
      </svg>{name}</button>)}</nav>;
}

const clockTime=(s:number)=>(s>=172800?"翌々日 ":s>=86400?"翌日 ":"")+String(Math.floor(s%86400/3600)).padStart(2,"0")+":"+String(Math.floor(s%3600/60)).padStart(2,"0");

function TimedLegView({leg}:{leg:TimedLeg | RailLeg}) {
  const isTimed="departure" in leg;
  const from=isTimed ? leg.from : leg.stations[0];
  const to=isTimed ? leg.to : leg.stations[leg.stations.length-1];
  const dialog=useRef<HTMLDialogElement>(null);
  const intermediate=leg.stations.slice(1,-1);
  return <li style={{borderColor:routeColor(leg.line)}}>
    <div className="timed-stop">{isTimed && <time>{clockTime(leg.departure)}</time>}<b>{from}</b></div>
    <div className="timed-ride"><span>{isTimed ? `${Math.ceil((leg.arrival-leg.departure)/60)}分` : `${leg.stations.length-1}駅`}</span><div><b>{leg.line}</b>
      {intermediate.length ? <button type="button" className="intermediate-button" aria-haspopup="dialog"
        onClick={()=>dialog.current?.showModal()}>途中駅 {intermediate.length}駅</button> : <small>途中駅なし</small>}
    </div></div>
    <div className="timed-stop">{isTimed && <time>{clockTime(leg.arrival)}</time>}<b>{to}</b></div>
    {intermediate.length>0 && <dialog ref={dialog} className="intermediate-dialog" aria-label={leg.line+"の途中駅"}>
      <div className="intermediate-dialog-head"><h3>途中駅</h3><button type="button" aria-label="途中駅を閉じる" onClick={()=>dialog.current?.close()}>×</button></div>
      <p>{leg.line}　{from} → {to}</p>
      <ol>{intermediate.map((name,i)=><li key={i}>{name}</li>)}</ol>
      <button type="button" className="intermediate-close" onClick={()=>dialog.current?.close()}>閉じる</button>
    </dialog>}
  </li>;
}

export function Transport({locate,destination,practice}:Pick<Props,"locate"|"practice"> & {destination?:Place}) {
  const [from,setFrom]=useState("");
  const [to,setTo]=useState("");
  const [journey,setJourney]=useState<{from:string;to:string;legs:RailLeg[]|null}>();
  const [timed,setTimed]=useState<{from:string;to:string;legs:TimedLeg[]|null;sourceAt:string}>();
  const [useTime,setUseTime]=useState(true);
  const [departure,setDeparture]=useState(()=>new Date(Date.now()+9*3600000).toISOString().slice(0,16));
  const [timeStatus,setTimeStatus]=useState("");
  const request=useRef(0);
  const resultRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(journey || timed) resultRef.current?.scrollIntoView({behavior:"smooth",block:"start"});},[journey,timed]);
  const [section,setSection]=useState<"search"|"stations">("search");
  const [query,search]=useState("");
  const [route,choose]=useState("");
  const [locationStatus,setLocationStatus]=useState("");
  const fromEdited=useRef(false);
  useEffect(()=>{
    if(!destination) return;
    let active=true;
    setSection("search");
    fromEdited.current=false;
    request.current++;setTo(destination.name);setFrom("");setJourney(undefined);setTimed(undefined);setTimeStatus("");
    const apply=(point?:readonly number[])=>{
      if(!active || fromEdited.current) return;
      const station=point && nearestRail(point,rail);
      if(station){setFrom(station);setLocationStatus("現在地から直線距離で最も近い駅を設定しました。");}
      else setLocationStatus("現在地を取得できません。出発駅を選択してください。");
    };
    if(practice){apply(practice.point);}
    else if(!navigator.geolocation){apply();}
    else {
      setLocationStatus("現在地から最寄り駅を確認しています…");
      try{navigator.geolocation.getCurrentPosition(p=>apply([p.coords.longitude,p.coords.latitude]),()=>apply(),{timeout:6000,maximumAge:30000,enableHighAccuracy:false});}
      catch{apply();}
    }
    return ()=>{active=false;};
  },[destination]);
  const options=[...journeyStations,...[from,to].filter((name,i,extra)=>name && !journeyStations.includes(name) && extra.indexOf(name)===i)];
  const availableRoutes=[...new Set(journeyLines.map(line=>line.name))];
  const rows=rail.flatMap(place=>{
    const lines=[...new Set(journeyLines.filter(line=>line.stations.includes(place.name)).map(line=>line.name))];
    if(!lines.length || (route && !lines.includes(route)) || !normalize(place.name+lines.join(" ")).includes(normalize(query).replace(/駅$/,""))) return [];
    return [{place,lines}];
  });
  function clearResult(){request.current++;setJourney(undefined);setTimed(undefined);setTimeStatus("");}
  async function searchJourney(){
    clearResult();
    if(!useTime){setJourney({from,to,legs:findRailJourney(from,to)});return;}
    const id=request.current;
    setTimeStatus("時刻表を読み込んでいます…");
    try{
      const [date,time]=departure.split("T");
      const data:Timetable=await loadTimetable(date);
      const legs=findTimedJourney(data,from,to,date,time);
      if(id!==request.current)return;
      setTimed({from,to,legs,sourceAt:data.generatedAt});setTimeStatus("");
    }catch{if(id===request.current)setTimeStatus("時刻表を読み込めません。通信状態を確認してください。");}
  }
  return <>
    <h2>交通機関</h2>
    <div className="segment" aria-label="交通機関の表示切り替え">
      <button type="button" aria-pressed={section==="search"} onClick={()=>setSection("search")}>検索</button>
      <button type="button" aria-pressed={section==="stations"} onClick={()=>setSection("stations")}>利用可能駅</button>
    </div>
    <section className="journey-search" aria-labelledby="journey-title" hidden={section!=="search"}>
      <h3 id="journey-title">鉄道の経路検索</h3>
      <form onSubmit={e=>{e.preventDefault();void searchJourney();}}>
        <label className="station-field">出発駅<input className="transit-search" list="journey-stations" value={from} required placeholder="駅名を入力" onChange={e=>{fromEdited.current=true;setLocationStatus("");setFrom(e.target.value);clearResult();}}/></label>
        {locationStatus && <p className="notice" role="status">{locationStatus}</p>}
        <label className="station-field">到着駅<input className="transit-search" list="journey-stations" value={to} required placeholder="駅名を入力" onChange={e=>{setTo(e.target.value);clearResult();}}/></label>
        <datalist id="journey-stations">{options.map(name=><option key={name} value={name}>{!journeyStations.includes(name)?"経路未対応":""}</option>)}</datalist>
        <label className="time-choice"><input type="checkbox" checked={useTime} onChange={e=>{setUseTime(e.target.checked);clearResult();}}/>出発日時（日本時間）</label>
        {useTime && <input aria-label="出発日時（日本時間）" className="transit-search departure-input" type="datetime-local" value={departure} required onChange={e=>{setDeparture(e.target.value);clearResult();}}/>}
        <button className="call" type="submit">経路を検索</button>
      </form>
      {timeStatus && <p className="notice" role="status">{timeStatus}</p>}
      {timed && <div ref={resultRef} className="journey-result" role="status"><h4>時刻検索結果</h4>
        {timed.from===timed.to ? <p>出発駅と到着駅が同じです。</p> : !timed.legs ? <p>時刻付きの経路を確認できません。対象外の駅・日時、または時刻表が古い可能性があります。</p> : <>
          <p><b>{timed.from} → {timed.to}</b></p>
          <ol className="timed-legs">{timed.legs.map((leg,i)=><TimedLegView key={i} leg={leg}/>)}</ol>
          <p className="notice">参考情報です。運行状況や乗換時間は実際と異なる場合があります。時刻データ：Mini Tokyo 3D・TokyoGTFS（MITライセンス）、取得・作成日 {new Date(timed.sourceAt).toLocaleDateString("ja-JP",{timeZone:"Asia/Tokyo"})}。</p>
        </>}
      </div>}
      {journey && <div ref={resultRef} className="journey-result" role="status">
        <h4>検索結果</h4>
        {journey.from===journey.to ? <p>出発駅と到着駅が同じです。</p> : !journey.legs ? <p>利用できる経路を確認できません。</p> : <>
          <p><b>{journey.from} → {journey.to}</b>　{journey.legs.reduce((n,leg)=>n+leg.stations.length-1,0)}駅</p>
          <ol className="timed-legs">{journey.legs.map((leg,i)=><TimedLegView key={i} leg={leg}/>)}</ol>
          <p className="notice">運行状況や実際の乗り場は確認できません。境界付近の改札・乗換通路の扱いは運営に確認してください。</p>
        </>}
      </div>}
    </section>
    <section hidden={section!=="stations"} aria-labelledby="available-stations-title">
    <h3 id="available-stations-title">利用可能駅</h3>
    <select className="transit-search" aria-label="路線で絞り込む" value={route} onChange={e=>choose(e.target.value)}>
      <option value="">すべての路線</option>{availableRoutes.map(r=><option key={r}>{r}</option>)}
    </select>
    <input type="search" className="transit-search" aria-label="交通機関を検索" value={query}
      placeholder="駅名・路線で検索" onChange={e=>search(e.target.value)}/>
    <p className="notice">経路検索で扱う駅と路線を表示します。駅の掲載は全ての接続路線・区間が利用できることを意味しません。境界付近の改札・乗換通路は運営に確認してください。</p>
    <small>{rows.length}件　／　選ぶと地図に表示</small>
    {!rows.length && <p>該当する地点はありません。</p>}
    {rows.map(({place,lines})=><button key={place.name} className="stop" onClick={()=>locate(place)}>
      <b>{place.name}{place.edge && <small>境界付近</small>}</b><span>{lines.join(" ／ ")}</span><span aria-hidden="true">↗</span>
    </button>)}
    </section>
  </>;
}

// デモの撮影素材。端末のカメラやファイルにはアクセスしない。
function Shot({self=false,variant=0,className}:{self?:boolean;variant?:number;className?:string}) {
  return <svg className={className} viewBox="0 0 200 130" role="img" aria-label={self?"内カメラの見本":"外カメラの見本"}>
    <rect width="200" height="130" fill={variant%2?"#d7ebe6":"#dae7fa"}/>
    <circle cx={variant%2?40:150} cy="32" r="17" fill="#fff"/>
    {[0,1,2,3,4,5,6,7].map(i=><rect key={i} x={i*26} y={32+(i*43+variant*11)%62} width="23" height="110" fill="#96adc7"/>)}
    {self ? <g fill="#173451"><circle cx="72" cy="62" r="24"/><circle cx="72" cy="138" r="47"/>
      <circle cx="134" cy="55" r="24"/><circle cx="134" cy="134" r="50"/></g> :
      <><path d="M0 102H200V130H0Z" fill="#597590"/><path d="M50 130V46H150V130" stroke="#263b54" strokeWidth="6" fill="none"/>
      <rect x="36" y="32" width="128" height="44" fill="#fff"/><path d="M36 65H164" stroke="#134bde" strokeWidth="9"/>
      <text x="100" y="53" textAnchor="middle" fontSize="13" fontWeight="bold" fill="#101935">{variant%2?"上 野":"東 京"}</text></>}
  </svg>;
}
export function LogUp({teams,practice,running}:Omit<Props,"locate">) {
  const [step,set]=useState<"capture"|"switching"|"review">();
  const me=teams.findIndex(t=>t.mine);
  const posts=practice?.entries.filter(a=>a.kind==="photo")??[];
  const sent=posts.some(a=>a.team===me);
  const ready=practice && running && me>=0 && !sent;
  useEffect(()=>{
    if(step!=="switching") return;
    const timer=window.setTimeout(()=>set("review"),logUpCameraDelay+logUpRearSettleTime);
    return ()=>window.clearTimeout(timer);
  },[step]);
  return <section className="live-log-up">
    <h2>LOG UP</h2>
    {ready && step ? <LogUpCaptureScreen title={step==="review"?"投稿内容を確認":"LOG UP"}
      review={step==="review"} close={()=>set(undefined)} controls={step==="review"
        ? <div className="log-review-actions">
          <button onClick={()=>set("capture")}>撮り直す</button>
          <button className="call" onClick={()=>{practice.complete("photo");set(undefined);}}>2枚を投稿</button>
        </div>
        : <div className="log-capture-actions">{step==="switching" ? <p role="status">外カメラで撮影中…</p>
          : <LogUpShutter shoot={()=>set("switching")}/>}</div>}>
      {step==="review" ? <LogUpPair outerAspect={200/130} outer={<Shot variant={me}/>} inner={<Shot self variant={me}/>}/> : <Shot self variant={me} className="log-front-view"/>}
    </LogUpCaptureScreen> : <>
      {ready && <button className="call" onClick={()=>set("capture")}>撮影する</button>}
      {practice ? <div className="log-team-grid">{teams.map((team,i)=><article key={i}>
        <h4><bdi>{team.name}</bdi></h4>
        {posts.some(post=>post.team===i) ? <LogUpPhotoTile name={team.name} outerAspect={200/130}
          outer={<Shot variant={i}/>} inner={<Shot self variant={i}/>}/> : <LogUpBlank/>}
      </article>)}</div> : <p>写真投稿は準備中です。</p>}
    </>}
  </section>;
}
const kinds = {start:"ゲーム開始",pause:"一時停止",resume:"ゲーム再開",capture:"鬼に転換",correct:"捕獲を訂正",finish:"運営による終了",time:"時間終了",all:"全組捕獲"};
export function History({events,teams}:{events?:GameEvent[];teams:Team[]}) {
  return <><h2>進行履歴</h2><small>経過時間順・新しい順に最大40件</small>
    {!events?.length && <p>記録はまだありません。</p>}
    <ol className="history">{events?.slice().reverse().map((e,i)=><li key={i}>
      <time>{clock(e.elapsed)}</time><b>{e.target!==undefined && teams[e.target]?.name+"　"}{kinds[e.kind]}</b>
    </li>)}</ol>
  </>;
}
