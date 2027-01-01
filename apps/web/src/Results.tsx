import {useEffect,useState,useRef} from "react";
import type {Summary,Status} from "../../../functions/src/results";

import {clock} from "./time";
import {roster} from "./session";
import {Replay,Album} from "./ResultMedia";
import "./results.css";

type Photo={round?:string;visit?:number;team:number;at:number};
export type Report=Summary&{photos:Photo[];capturePlaces?:{team:number;x:number;y:number}[]};
type Data={event:string;mine?:number;version:number;public:number;confirmed:number;summary?:Report;reason?:string;flags?:Record<number,Status>};
type Props={admin:boolean;library?:boolean;back:()=>void;logout:()=>void};
const date=(n:number)=>new Date(n).toLocaleDateString("ja-JP",{timeZone:"Asia/Tokyo"});
export default function Results({admin,library,back,logout}:Props){
 const [data,set]=useState<Data>(),[list,show]=useState<{id:string;started:number}[]>(),[busy,load]=useState(false),[error,fail]=useState("");
 const [flags,mark]=useState<Record<number,Status>>({}),[reason,write]=useState("");
 const token=useRef(new AbortController());
 async function request(command:string,event?:string){
  token.current.abort();
  const controller=token.current=new AbortController();
  load(true);fail("");
  const call=(command:string)=>roster({action:"results",command,event,version:data?.version??0,flags,reason:command==="purge"?"履歴と写真を削除":reason},controller.signal);
  try{
   if(command==="list"){show((await call(command)).events);return}
   if(command!=="view")await call(command);
   const result=await call("view");
   set(result);mark(result.flags??{});write("");show(undefined);
  }catch{if(!controller.signal.aborted)fail("取得または操作に失敗しました。最新の状態を確認してください。")}
  finally{if(!controller.signal.aborted)load(false)}
 }
 useEffect(()=>{void request(library?"list":"view");return ()=>token.current.abort()},[]);
 const run=(cmd:string)=>void request(cmd,data?.event);
 return <main className="finish">
  <header><b>YAMANOTE <em>ESCAPE</em></b>{(admin||library||list)&&<button onClick={()=>list&&data?show(undefined):back()}>戻る</button>}<button onClick={()=>run("list")}>過去の結果</button><button onClick={logout}>ログアウト</button></header>
  {busy&&<p role="status">処理中…</p>}
  {error&&<p role="alert">{error}<button onClick={()=>run(library&&!data?"list":"view")}>再読み込み</button></p>}
  {list?<section><h1>ARCHIVE</h1>{!list.length&&"公開済みの結果はありません。"}{list.map(e=><button key={e.id} onClick={()=>request("view",e.id)}>{date(e.started)}　{e.id} →</button>)}</section>:data&&<>
   {!data.summary&&<section className="finalHero"><small>YAMANOTE ESCAPE</small><h1>GAME<br/>FINISHED.</h1><p>お疲れさまでした。結果発表をお待ちください。</p><button onClick={()=>run("view")}>公開状況を更新</button></section>}
   {admin&&<section className="desk"><h2>結果管理 ／ 第{data.version}版</h2>
    <p>{data.public===data.version&&data.version?"公開済み":data.confirmed&&data.confirmed===data.version?"確定・発表準備完了":data.version?"確認中":"未集計"}</p>
    <fieldset disabled={busy}>
    {data.summary&&<details><summary>離脱・失格の指定と訂正</summary>
     {data.summary.teams.map(t=><label key={t.i}>{t.name}<select value={flags[t.i]??""} onChange={e=>{const f={...flags};if(e.target.value)f[t.i]=e.target.value as Status;else delete f[t.i];mark(f)}}>
      <option value="">通常</option><option value="DNF">離脱</option><option value="DQ">失格</option></select></label>)}
     <input placeholder="訂正理由（参加者にも表示）" value={reason} onChange={e=>write(e.target.value)}/>
    </details>}
    <button disabled={!!data.version&&!reason.trim()} onClick={()=>run("build")}>{data.version?"再集計":"集計を開始"}</button>
    {!!data.version&&<><button disabled={data.confirmed===data.version} onClick={()=>run("confirm")}>この版を確定</button>
     <button disabled={data.confirmed!==data.version||data.public===data.version} onClick={()=>confirm("当日の参加者全員に公開しますか？")&&run("publish")}>一括公開</button>
     {data.public===data.version&&<details><summary>保存データの管理</summary><button onClick={()=>prompt("全員の軌跡・投稿写真・地点を削除します。続けるには「履歴と写真を削除」と入力してください。")==="履歴と写真を削除"&&run("purge")}>履歴と写真を削除</button></details>}</>}
    </fieldset>
   </section>}
   {data.summary&&<Story key={data.event+":"+data.version} report={data.summary} data={data} admin={admin}/>}
  </>}
 </main>
}

// ゲーム中の順位は当時の画面と同じく、逃走中の総得点を比較する。
function progress(r:Report,team:number,kind:string){
 const values=r.teams.map(()=>0),counts=r.teams.map(()=>0);
 const series:string[]=[];
 const cap=r.teams[team].caught;
 let prev:number|undefined;
 const total=r.teams.length;
 const maximum=kind==="missions"?Math.max(1,...r.teams.map(t=>t.count)):total;
 for(const e of r.events){
  if(kind==="rank"&&cap!==null&&e.t>=cap)break;
  if(e.team!==undefined&&e.delta){
   values[e.team]+=e.delta;
   if(e.label==="ミッション達成"||e.label==="達成取消")counts[e.team]+=Math.sign(e.delta);
  }
  const alive=r.teams.filter(t=>!t.hunter&&(t.caught===null||e.t<t.caught));
  const n=kind==="missions"?counts[team]:kind==="rank"?1+alive.filter(o=>values[o.i]>values[team]).length:kind==="hunters"?total-alive.length:alive.length;
  const x=320*e.t/Math.max(1,r.end);
  const y=kind==="rank"?6+88*(n-1)/Math.max(1,total-1):94-88*n/maximum;
  if(prev!==undefined)series.push(x+","+prev);
  series.push(x+","+y);
  prev=y;
 }
 if(kind==="rank"&&cap!==null&&prev!==undefined)series.push(320*cap/Math.max(1,r.end)+","+prev);
 return {points:series.join(" "),label:kind==="rank"?"上端が1位 ／ 捕獲まで":"0 〜 "+maximum};
}
export function Story({report:r,data,admin}:{report:Report;data:Data;admin:boolean}){
 const [tab,select]=useState(0),[team,pick]=useState(Math.max(0,data.mine??0)),[slide,present]=useState(-1);
 const sorted=r.teams.slice().sort((a,b)=>(a.rank||999)-(b.rank||999));
 const t=r.teams[team],champions=sorted.filter(o=>o.rank===1&&o.caught===null).map(o=>o.name).join(" ・ ");
 const tabs=["全体","チーム・個人","アワード","リプレイ","写真・共有"];
 const stats=[[clock(r.end),"プレイ時間"],[r.players.length,"参加者"],[r.teams.filter(o=>o.caught!==null).length,"捕獲"],[r.teams.reduce((s,o)=>s+o.count,0),"ミッション"],[r.teams.reduce((s,o)=>s+o.submitted,0),"LOG UP"],[r.teams.filter(o=>!o.hunter&&!o.status&&o.caught===null).length,"生存"]];
 const [graph,switchGraph]=useState("points");
 const scores=r.events.filter(e=>e.team===team&&e.delta&&e.t<=(t.caught??r.end));
 const high=Math.max(0,...scores.map((_,i)=>scores.slice(0,i+1).reduce((n,e)=>n+e.delta!,0)));
 let sum=0;
 const steps=["0,96",...scores.map(e=>{const x=e.t/Math.max(r.end,1)*320,prev=96-90*sum/Math.max(1,high);sum+=e.delta!;return x+","+prev+" "+x+","+(96-90*sum/Math.max(1,high))}),"320,"+(96-90*sum/Math.max(1,high))];
 const trend=progress(r,team,graph);
 const [order,reorder]=useState(()=>r.awards.map((_,i)=>i));
 const [picture,choosePicture]=useState("");
 const [notice,notify]=useState("");
 const slides=[["YAMANOTE ESCAPE","GAME FINISHED",clock(r.end)],["TODAY",r.players.length+"人の冒険",stats.slice(2).map(([n,l])=>l+" "+n).join("　")],
 ...(picture?[["MEMORIES","",""]]:[]),
 ...order.map(i=>r.awards[i]).flatMap(a=>[[a.title,"受賞発表",""],[a.title,a.winner,a.reason]]),
 ...sorted.filter(o=>o.rank).reverse().map(o=>["RANK "+o.rank,o.name,o.score+" pt"]),
 ["FINAL",champions||r.victory,r.victory]];
 const open=slide>=0;
 const move=(n:number)=>present(i=>Math.min(slides.length-1,Math.max(0,i+n)));
 useEffect(()=>{
  if(!open)return;
  const key=(e:KeyboardEvent)=>{if(e.key==="Escape")present(-1);if(e.key==="ArrowRight")move(1);if(e.key==="ArrowLeft")move(-1)};
  window.addEventListener("keydown",key);return ()=>window.removeEventListener("keydown",key);
 },[open,slides.length]);
 const base={event:data.event,version:data.version};
 async function choosePhoto(i:number){
  notify("");choosePicture("");
  if(i<0)return;
  const {round,visit,team}=r.photos[i];
  try{
   const response=await roster({...base,action:"results",command:"photo",round,visit,team},new AbortController().signal);
   choosePicture("data:image/jpeg;base64,"+response.photos[0]);
  }catch{notify("写真を取得できませんでした。")}
 }
 return <>
  {admin&&<section><button onClick={()=>present(0)}>表彰式をプレビュー</button>
   <select aria-label="発表を再開" value={slide} onChange={e=>present(+e.target.value)}><option value="-1">途中から再開</option>{slides.map(([a,b],i)=><option key={i} value={i}>{a} ／ {b}</option>)}</select>
   <details><summary>表彰順・写真を設定</summary>
    {order.map((id,k)=><p key={id}><button disabled={!k} onClick={()=>{const next=order.slice();next.splice(k,1);next.splice(k-1,0,id);reorder(next)}}>↑ 上へ</button> {r.awards[id].title} ／ {r.awards[id].winner}</p>)}
    <select aria-label='発表写真' defaultValue={-1} onChange={e=>void choosePhoto(+e.target.value)}><option value={-1}>写真なし</option>{r.photos.map((p,i)=><option key={i} value={i}>{r.teams[p.team].name} ／ {p.round?'LOG UP':'ミッション'} {i+1}</option>)}</select>{notice}
   </details></section>}
  {admin&&open&&<div className="showtime" role="dialog" aria-label="表彰式"><div key={slide}><small>{slides[slide][0]}</small>{slides[slide][0]==='MEMORIES'?<img src={picture} alt='思い出の写真' style={{maxHeight:'56vh',maxWidth:'85vw'}}/>:<h1>{slides[slide][1]}</h1>}<p>{slides[slide][2]}</p></div>
   <footer><button onClick={()=>move(-1)}>← 前</button>{slide+1} / {slides.length}<button onClick={()=>move(1)}>次 →</button>
    <button onClick={()=>void document.documentElement.requestFullscreen?.().catch(()=>{})}>全画面</button><button onClick={()=>{present(-1);if(document.fullscreenElement)void document.exitFullscreen()}}>終了</button></footer></div>}
  <nav>{tabs.map((s,i)=><button key={s} aria-pressed={tab===i} onClick={()=>{select(i);requestAnimationFrame(()=>document.querySelector('.finish nav + section')?.scrollIntoView())}}>{s}</button>)}</nav>
  {tab===0&&<>
   <section className="finalHero"><small>{date(r.started)}　/　第{Number(data.event.slice(3))}回　FINAL RESULTS</small>
   <h1>{champions?"ESCAPERS":r.victory==="鬼陣営の勝利"?"HUNTERS":"GAME"}<br/>{r.victory==="記録のみ"?"OVER.":"WIN."}</h1>
   <p>{r.victory}</p>{champions&&<h2>優勝　{champions}</h2>}</section>
   {data.reason&&<p>訂正 第{data.version}版　{data.reason}</p>}
   <section className="numbers">{stats.map(([n,l])=><div key={l}><b>{n}</b>{l}</div>)}</section>
   <section><h2>最終順位</h2>
   <p>全チーム推定移動距離　{r.teams.some(t=>t.metres!==null)?(r.teams.reduce((n,t)=>n+(t.metres??0),0)/1000).toFixed(1)+" km（記録のある区間）":"記録なし"}</p>{sorted.map(o=><button className="standing" key={o.i} onClick={()=>{pick(o.i);select(1);requestAnimationFrame(()=>document.querySelector('.finish nav + section')?.scrollIntoView())}}>
    <strong>{o.rank||"–"}</strong><span>{o.name}<small>{o.status||(o.hunter?"初期鬼":o.caught===null?r.victory==="記録のみ"?"終了時未捕獲":"逃走成功":clock(o.caught)+" で捕獲")}</small></span><b>{o.hunter?o.catches.length+" 捕獲":o.score+" pt"}　→</b></button>)}</section></>}
  {tab===1&&<section><select aria-label="チーム" value={team} onChange={e=>pick(+e.target.value)}>{r.teams.map(o=><option key={o.i} value={o.i}>{o.name}</option>)}</select>
   <h1>{t.name}</h1><p>{t.hunter?"初期鬼":t.caught!==null?"逃走 → 鬼　"+(t.by!==null?r.teams[t.by].name+" が捕獲":"捕獲者不明"):"逃走"}　{t.status|| (t.rank?t.rank+"位":"")}</p>
   <div className="numbers">{!t.hunter&&<><div><b>{clock(t.caught??r.end)}</b>逃走時間</div><div><b>{t.score} pt</b>競技得点</div></>}
    <div><b>{clock(t.hunter?r.end:r.end-(t.caught??r.end))}</b>鬼の活動時間</div><div><b>{t.catches.length} 組</b>捕獲　{t.catches.map(i=>r.teams[i].name).join("・")}</div></div>
   {!t.hunter&&<><h2>ゲームの推移</h2>
    <select aria-label="グラフ" value={graph} onChange={e=>switchGraph(e.target.value)}>
     <option value="points">累積得点</option><option value="rank">逃走中の順位</option><option value="runners">逃走チーム数</option><option value="hunters">鬼チーム数</option><option value="missions">ミッション達成数</option>
    </select>
    <small>{graph==="points"?"最高 "+high+" pt":trend.label}</small>
    <svg viewBox="0 0 320 100" role="img" aria-label="時系列の推移"><polyline points={graph==="points"?steps.join(" "):trend.points} stroke="#1555dd" strokeWidth="3" fill="none"/></svg>
    <p>最大加点　{Math.max(0,...scores.map(e=>e.delta!))} pt</p><p>チーム平均距離 {t.metres===null?'記録なし':(t.metres/1000).toFixed(2)+' km（推定）'}</p><p>ミッション {t.count}件 ／ {t.mission} pt　LOG UP {t.log} pt</p>
    <p>公開精度補正 {t.penalty.count}回 ／ {clock(t.penalty.duration)}</p><p>投稿 {t.submitted}件　対象 {t.required}回　正常 {t.normal}　遅刻 {t.late}　救済 {t.rescued}　未提出 {t.missed}</p></>}
   <p>LOG UP 提出率　{t.required?Math.round(100*(t.required-t.missed)/t.required)+"%":"対象なし"}</p>
   <h2>個人スタッツ</h2>{r.players.map((p,i)=>p.team===team&&<article key={i}><h2>{p.name}</h2>捕獲読取 {p.catches}回
    {p.coverage?<><h1>{(p.metres/1000).toFixed(2)} km</h1>推定移動距離 ／ 測位記録率 {p.coverage}%<p>逃走 {(p.escape/1000).toFixed(2)} km　鬼 {((p.metres-p.escape)/1000).toFixed(2)} km</p>
     <p>{p.stations.length}駅周辺に滞在　{p.stations.join(" ・ ")}</p></>:<p>有効な測位記録がありません。</p>}</article>)}</section>}
  {tab===2&&<section><h1>AWARDS</h1>{!r.awards.length&&"該当する賞はありません。"}{r.awards.map((a,i)=><article key={i}><small>★　{a.title}</small><h2>{a.winner}</h2>{a.reason}</article>)}</section>}
  {tab===3&&<Replay r={r} base={base}/>}
  {tab===4&&<Album r={r} base={base} team={team} pick={pick}/>}
 </>;
}
