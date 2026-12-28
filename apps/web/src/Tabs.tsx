import { useState } from "react";
import { missions, stops, routes, matches, normalize, type Place } from "./transport";
import type { GameEvent } from "../../../functions/src/game";
import type { Activity } from "../../../functions/src/simulation";
import { clock } from "./time";
import "./tabs.css";

type Team = {name:string; hunter:boolean; mine:boolean; area?:string};
export type Practice = {entries: Activity[]; complete:(kind:Activity["kind"])=>void};
type Props = { teams:Team[]; practice?:Practice; running:boolean; locate:(p:Place)=>void };

const icons = [
  "M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3ZM9 2v17m6-14v17",
  "M5 17V5Q5 2 12 2T19 5V17Q19 19 17 19H7Q5 19 5 17ZM5 12H19M8 15h1m6 0h1M8 19l-3 3m11-3 3 3M5 6h14",
  "M3 6h5l2-3h4l2 3h5a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  "M5 22V3m0 1c5-5 9 5 15 0v10c-6 5-10-5-15 0",
  "M3 6h3m3 0h12M3 12h3m3 0h12M3 18h3m3 0h12",
];
export function Navigation({hunter,tab,select}:{hunter:boolean;tab:number;select:(t:number)=>void}) {
  return <nav aria-label="ゲーム画面">{["マップ","交通機関","LOG UP",hunter?"鬼陣営":"ミッション","ゲーム状況"].map((name,i)=>
    <button key={i} aria-pressed={i===tab} onClick={()=>select(i)}>
      <svg viewBox="0 0 24 24" width="22" height="22" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" fill="none" aria-hidden="true">
        <path d={i===3 && hunter?"M3 3l5 5h8l5-5v10a9 9 0 0 1-18 0ZM7 13l3 2m7-2-3 2":icons[i]}/>
      </svg>{name}</button>)}</nav>;
}

export function Transport({locate}:Pick<Props,"locate">) {
  const [bus,toggle]=useState(false);
  const [query,search]=useState("");
  const [route,choose]=useState("");
  const rows=stops.filter(p=>(p.layer==="stops")===bus && matches(p,route) &&
    normalize(p.name+p.line).includes(normalize(query).replace(/駅$/,"")));
  return <>
    <h2>交通機関</h2>
    <div className="segment">{["駅","バス停"].map((title,i)=><button key={i} aria-pressed={bus===!!i}
      onClick={()=>{toggle(!!i);search("");}}>{title}</button>)}</div>
    {!bus && <select className="transit-search" aria-label="路線で絞り込む" value={route} onChange={e=>choose(e.target.value)}>
      <option value="">すべての路線</option>{routes.map(r=><option key={r}>{r}</option>)}
    </select>}
    <input type="search" className="transit-search" aria-label="交通機関を検索" value={query}
      placeholder={bus?"停留所名・系統で検索":"駅名・路線で検索"} onChange={e=>search(e.target.value)}/>
    <p className="notice">{bus?"参考地点のみ。":"国土数値情報（鉄道2024年）を加工。山手線上と境界付近の駅も含みます。"}きっぷの対象区間・境界内の経路・乗り場は未確認です。</p>
    <small>{rows.length}件　／　選ぶと地図に表示</small>
    {!rows.length && <p>該当する地点はありません。</p>}
    {rows.map(p=><button key={p.name} className="stop" onClick={()=>locate(p)}>
      <b>{p.name}{p.edge && <small>境界付近</small>}</b><span>{p.line}</span><span aria-hidden="true">↗</span>
    </button>)}
  </>;
}

// デモの撮影素材。端末のカメラやファイルにはアクセスしない。
function Shot({self=false,variant=0}:{self?:boolean;variant?:number}) {
  return <svg className="shot" viewBox="0 0 200 130" role="img" aria-label={self?"内カメラの見本":"外カメラの見本"}>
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
  const [step,set]=useState(0);
  const me=teams.findIndex(t=>t.mine);
  const posts=practice?.entries.filter(a=>a.kind==="photo")??[];
  const sent=posts.some(a=>a.team===me);
  const ready=practice && running && me>=0 && !sent;
  const other=teams.findIndex((_,i)=>i!==me && !posts.some(p=>p.team===i));
  return <>
    <h2>LOG UP</h2>
    <p className="notice">{practice?"デモ用の画像で練習します。カメラは起動しません。":"写真投稿は準備中です。"}</p>
    {ready && step>0 ? <div className="mock-shot">
      <h3>{step===1?"1 / 2　外カメラ":step===2?"2 / 2　内カメラ":"投稿内容を確認"}</h3>
      {step===3?<div className="pair-shots"><Shot/><Shot self/></div>:<Shot self={step===2}/>}
      <button className="call" onClick={()=>{
        if(step<3) set(step+1);
        else {practice.complete("photo");set(0);}
      }}>{step===3?"デモに投稿":step===1?"外カメラで撮影":"内カメラで撮影"}</button>
      {step>1 && <button onClick={()=>set(1)}>撮り直す</button>}
      <button onClick={()=>set(0)}>キャンセル</button>
    </div> : <>
      {practice && <p>{me<0?"チーム視点に切り替えると撮影できます。":sent?"投稿済み":!running?"進行中に撮影できます。":teams[me].hunter?"鬼は任意投稿です。":"逃走者はチームで1回投稿します。"}</p>}
      {ready && <button className="call" onClick={()=>set(1)}>撮影する</button>}
      <h3>みんなの投稿</h3>
      {!practice ? <p>投稿はまだありません。</p> : <>
        {[...posts].reverse().map(p=><article key={p.team}>
          <h4>{teams[p.team].name}　<small>経過 {clock(p.elapsed)}</small></h4>
          <div className="pair-shots"><Shot/><Shot self/></div>
        </article>)}
        {other>=0 && <article><h4>{teams[other].name}　<small>投稿例</small></h4>
          <div className="pair-shots"><Shot variant={1}/><Shot self variant={1}/></div></article>}
      </>}
    </>}
  </>;
}
export function RoleTab({teams,practice,running,locate}:Props) {
  const me=teams.findIndex(t=>t.mine);
  if(teams[me]?.hunter) return <>
    <h2>鬼陣営</h2><p>鬼は単独で行動できます。駅のホームや車内では追走せず、安全な場所で声をかけてください。</p>
    <h3>味方のチーム</h3>
    <ol className="sides">{teams.map((t,i)=>t.hunter && <li key={i}><i className="oni"/><b>{t.name}{t.mine && "（自分）"}</b><span>{t.area??"位置共有なし"}</span></li>)}</ol>
  </>;
  return <>
    <h2>ミッション</h2>
    {!practice ? <p>配信中のミッションはありません。</p> : <>
      <p className="notice">デモ用の任務です。現地への移動・得点加算はありません。</p>
      {me<0 && <p>逃走チームの視点で達成を試せます。</p>}
      {missions.map((m,i)=>{
        const kind=i===0?"park":"station";
        const done=practice.entries.some(a=>a.team===me && a.kind===kind);
        return <article key={kind}>
          <small>{done?"✓ 達成済み":"未達成"}　／　{m.name}</small>
          <h3>{m.line}</h3>
          <div className="actions-row"><button onClick={()=>locate(m)}>地図で見る ↗</button>
            {!done && <button className="call" disabled={me<0 || !running} onClick={()=>practice.complete(kind)}>達成を試す</button>}</div>
        </article>;
      })}
    </>}
  </>;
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
