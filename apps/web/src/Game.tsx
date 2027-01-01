import {EventGps} from "./Devices";
import {standings} from "./standings";
import {Face,useProfiles} from "./Profiles";
import {Missions,useMissions} from "./Missions";
import {LiveLogUp} from "./LiveLogUp";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { clock } from "./time";
import { Navigation, History, Transport, LogUp, type Practice } from "./Tabs";
import type { GameEvent } from "../../../functions/src/game";
import type { Place } from "./transport";
import { Field, type FieldProps } from "./Field";
import "./game.css";

const Results=lazy(()=>import('./Results'));
const Capture=lazy(()=>import("./Scan").then(m=>({default:m.Capture})));
type ScanTask={action:"scan";code:string;scannedAt:number;latitude?:number;longitude?:number};
export type GameTask = ScanTask | { action: "live" | "control"; command?: string; minutes?: number; target?: number; revision?: number };

function locateScan(task:ScanTask):Promise<ScanTask>{
  return new Promise(resolve=>{
    const timer=window.setTimeout(()=>resolve(task),4000);
    function finish(result:ScanTask){window.clearTimeout(timer);resolve(result);}
    try{
      navigator.geolocation.getCurrentPosition(({coords,timestamp})=>{
        if(Math.abs(timestamp-task.scannedAt)>5000)return finish(task);
        finish({...task,latitude:coords.latitude,longitude:coords.longitude});
      },()=>finish(task),{maximumAge:5000,timeout:3500,enableHighAccuracy:true});
    }catch{finish(task);}
  });
}
type State = {
  archive?:boolean;logVersion?:number;
  code?:string;
  markers?:FieldProps["locations"];
  history?: GameEvent[];
  phase: "waiting" | "running" | "paused" | "ended";
  revision: number; publishedRevision: number; duration: number; remaining: number;
  end: "time" | "all" | "manual" | null;
  teams: { logPoints?:number;penalty?:{mesh:number;until:number;minimum:number};name: string; hunter: boolean; mine: boolean }[];
};
const labels = {waiting:"開始待ち",running:"ゲーム進行中",paused:"一時停止中",ended:"ゲーム終了"};
const interval = 15000;
export function Game({ admin, operator, back, logout, waiting, publishedRevision }: {
  admin: boolean; operator: boolean; back: () => void; logout: () => void;
  waiting?: React.ReactNode; publishedRevision?: number;
}) {
  const [state, update] = useState<State>();
  const [issue, report] = useState("");
  const [pending, setPending] = useState(false);
  const [scanning,openScan]=useState<"show"|"read"|false>(false);
  const [message,announce]=useState("");
  const retry=useRef<ScanTask|null>(null);
  useEffect(()=>{
    if(!message || pending || retry.current)return;
    const timer=window.setTimeout(()=>announce(""),6000);
    return ()=>window.clearTimeout(timer);
  },[message,pending]);
  const [tab, select] = useState(0);
  const [minutes, duration] = useState("");
  const [elapsed, tick] = useState(0);
  const request = useRef<(task?:GameTask)=>void>(()=>{});
  function clearPins(){update(old=>old && {...old,markers:[]});}
  const refresh = useRef(back);
  refresh.current = back;
  useEffect(()=>{
    let active = true;
    let controller: AbortController | undefined;
    let writing = false;
    let received = 0;
    let timer = 0;
    let expiry = 0;
    async function sync(task?: GameTask) {
      if (writing || !active || (document.hidden && !task)) return;
      task??=retry.current??undefined;
      window.clearTimeout(timer);
      window.clearTimeout(expiry);
      controller?.abort();
      const c = controller = new AbortController();
      writing = !!task;
      if (task) setPending(true);
      if(task?.action==="scan" && !retry.current){
        announce("捕獲場所を確認中…");
        task=await locateScan(task);
        if(!active)return;
        retry.current=task;
        announce("捕獲を送信中…");
      }
      const timeout = window.setTimeout(()=>c.abort(),12000);
      let ended = false;
      try {
        const { roster } = await import("./session");
        if (!active || c !== controller) return;
        const data: State = await roster(task ?? {action:"live",command:admin?"admin":undefined}, c.signal);
        if (!active || c !== controller) return;
        if (!admin && data.publishedRevision !== publishedRevision) {
          refresh.current();
          return;
        }
        received = performance.now();
        tick(0);
        report("");
        if(task?.action==="scan"){
          retry.current=null;
          announce("捕獲が成立しました。");
        }
        if(data.phase!=="running")openScan(false);
        update(document.hidden || !navigator.onLine?{...data,markers:[]}:data);
        ended = data.phase === "ended";
        if (data.phase === "running" && data.remaining < interval-100)
          expiry = window.setTimeout(()=>sync(), data.remaining+100);
      } catch (e) {
        if (!active || c !== controller) return;
        const reason = e instanceof Error ? e.message : "";
        if(task?.action==="scan" && !["login_required","membership_required"].includes(reason)){
          if(["invalid_game","conflict","invalid"].includes(reason)){
            retry.current=null;
            announce("捕獲を登録できませんでした。チーム状況とQRを確認してください。");
          }else announce("捕獲の送信を再試行します。この画面を開いたままにしてください。");
          return;
        }
        if (["operator_required","login_required","membership_required","assignment_required"].includes(reason)) {
          update(undefined);
          refresh.current();
          return;
        }
        report(task ? "操作結果を確認できません。更新して状態を確認してください。" : "同期できません。表示は前回の情報です。");
      } finally {
        window.clearTimeout(timeout);
        if (active && c === controller) {
          writing = false;
          setPending(false);
          if (!ended) timer = window.setTimeout(()=>sync(),interval);
        }
      }
    }
    request.current = sync;
    const resume = ()=>{ if (!document.hidden) void sync(); else clearPins(); };
    window.addEventListener("offline",clearPins);
    document.addEventListener("visibilitychange",resume);
    window.addEventListener("online",resume);
    const ticker = window.setInterval(()=>{
      if (received && !document.hidden) tick(performance.now()-received);
    },1000);
    void sync();
    return ()=>{
      active=false;
      controller?.abort();
      window.clearInterval(ticker);
      window.clearTimeout(timer);
      window.clearTimeout(expiry);
      document.removeEventListener("visibilitychange",resume);
      window.removeEventListener("online",resume);
      window.removeEventListener("offline",clearPins);
    };
  },[admin,publishedRevision]);

  const warning = issue && <div className="sync-warning" role="alert">{issue}
    <button onClick={()=>request.current()}>再同期</button></div>;
  if (!admin && (state?.phase==="waiting" || (!state && issue))) return <>
    <div className="standby">{state ? "開始待ち　／　開始後に自動で切り替わります" : "進行状況を確認中…"}</div>
    {warning}{waiting}
  </>;
  if (!state) return <div className="live"><div className="standby">{warning || "進行状況を確認中…"}</div><button onClick={back}>{admin?"名簿へ戻る":"再確認"}</button></div>;
  const { phase, teams, end } = state;
  if(phase==='ended'&&state.archive)return <Suspense fallback='読み込み中…'><Results admin={admin} back={back} logout={logout}/></Suspense>;
  const runners = teams.filter(t=>!t.hunter);
  const running = phase==="running";
  const done = phase==="ended";
  const left = Math.max(0,state.remaining-(running?elapsed:0));
  const locations=running && left>0 && !issue && elapsed<30000?state.markers:undefined;
  const stale = !!issue || pending || (running && !left);
  const mine=teams.find(t=>t.mine);
  function act(command:string, question:string, target?:number) {
    if (window.confirm(question)) request.current({action:"control",command,revision:state!.revision,target,
      minutes:command==="start"?Number(minutes):undefined});
  }
  return <GameFrame phase={phase} duration={state.duration} left={left} end={end} teams={teams}
    field={{locations:locations??[]}} liveLogUp logVersion={state.logVersion} admin={admin} tab={tab} select={select} events={state.history}
    warning={<>{warning}
      {!admin && running && left>0 && mine && (mine.hunter || state.code) && <>
        <button disabled={pending || !!retry.current} onClick={()=>{
          if(mine.hunter && !window.confirm("QRを読み取ると捕獲が成立し、読取時刻とこの端末の最寄り駅・緯度経度がDiscordの参加者に公開されます。位置を取得できない場合は「場所不明」と表示します。カメラを開きますか？"))return;
          announce("");openScan(mine.hunter?"read":"show");
        }}>
          {mine.hunter?"QRを読み取って捕獲":"捕獲用QRを提示"}
        </button>
        {scanning===(mine.hunter?"read":"show") && <Suspense fallback={<span role="status">QRを準備中…</span>}>
          <Capture code={mine.hunter?null:state.code!} close={()=>openScan(false)}
            send={code=>{openScan(false);request.current({action:"scan",code,scannedAt:Date.now()});}}/>
        </Suspense>}
      </>}
      {message && <div role="status" className="visit-toast">{message}</div>}
    </>}
    tools={<><EventGps phase={phase} admin={admin} clear={()=>{clearPins();request.current();}}/>
      <button disabled={pending} onClick={()=>request.current()}>↻ 更新</button></>}
    teamAction={i=>admin && running && !teams[i].hunter && <button disabled={stale} onClick={()=>act("capture",
      teams[i].name+" の2人を鬼に変更します。"+(runners.length===1?"最後の1組のためゲームが終了します。":"")+"取り消せません。",i)}>鬼に変更</button>}
    controls={<>
      {admin && !done && <fieldset disabled={stale} className="commands">
        {phase==="waiting" ? <>
          <label>制限時間（分）<input type="number" min="1" max="1440" inputMode="numeric" placeholder="1〜1440" value={minutes} onChange={e=>duration(e.target.value)}/></label>
          <p>公開済みの編成で開始します。開始後は登録・編成・改名が締め切られ、やり直せません。</p>
          {teams.length<2 && <p>先に2組以上を編成して公開してください。</p>}
          <button disabled={teams.length<2 || !Number.isInteger(+minutes) || +minutes<1 || +minutes>1440}
            onClick={()=>act("start",teams.length+"組・"+minutes+"分で第1回を開始しますか？ 開始後は編成を変更できません。")}>ゲーム開始</button>
        </> : <div className="actions-row">
          <button onClick={()=>act(running?"pause":"resume",running?"全員の時計を停止しますか？":"ゲームを再開しますか？")}>{running?"一時停止":"再開"}</button>
          <button onClick={()=>act("finish","勝敗を確定せずに終了します。再開はできません。")}>終了する</button>
        </div>}
      </fieldset>}
    </>}>
      {admin ? <button onClick={back} disabled={pending}>← 名簿へ戻る</button> : <>
        {operator && <Link to="/admin">運営画面を開く →</Link>}
        <button onClick={logout}>ログアウト</button>
      </>}
  </GameFrame>;
}

// 本番とデモで同じ画面を使う。通信・保存・進行操作は呼び出し側で分離する。
type FrameProps = Pick<State,"phase"|"duration"|"end"> & {
  teams: (State["teams"][number] & { area?: string })[];
  left: number; tab: number; select: (tab:number)=>void;
  profileScope?:{room:string;round:string};
  admin?: boolean; demo?: boolean; liveLogUp?:boolean;logVersion?:number;
  tools: React.ReactNode; field?: FieldProps; events?:GameEvent[]; practice?:Practice; warning?: React.ReactNode;
  soloLogUp?:React.ReactNode; controls?: React.ReactNode; children?: React.ReactNode;
  teamAction?: (index:number)=>React.ReactNode;
};
export function GameFrame({profileScope,phase, duration, end, teams, left, tab, select, admin, demo,
  tools, field, events, practice, warning, controls, children, teamAction,liveLogUp,logVersion,soloLogUp}: FrameProps) {
  const mine = teams.find(t=>t.mine);
  const runners = teams.filter(t=>!t.hunter);
  const done = phase==="ended";
  const running = phase==="running";
  const missions=useMissions(!!liveLogUp,!!admin,practice,teams,running,done);
  const profiles=useProfiles((!!liveLogUp || !!profileScope) && phase!=="waiting",profileScope,
    liveLogUp?teams.map(t=>Number(t.hunter)).join(""):"");
  const cards=standings(teams,profiles,missions.feed?.entries??[]);
  const list = <ol className="sides">{teams.map((t,i)=><li key={i}>
    <Face team={cards[i]}/><b><bdi>{t.name}</bdi>{t.mine && "（自分）"}</b>
    <span>{t.hunter?"鬼":"逃走"}</span>
    {t.penalty && <small>{t.penalty.mesh?t.penalty.mesh+"mメッシュ":"詳細位置を公開中"}</small>}
    {t.area && <small>{t.area}</small>}
    {teamAction?.(i)}
  </li>)}</ol>;
  const [focus,focusOn]=useState<Place>();
  const [destination,setDestination]=useState<Place>();
  const locate=(place:Place)=>{focusOn({...place});select(0);};
  const directions=(place:Place)=>{setDestination({...place});select(1);};
  const panel = admin || done || tab===4;
  const viewer = teams.findIndex(t=>t.mine);
  return <div className="live">
    <div className="live-head">
      <div className="live-top">
        <div className="identity">
          <strong>{admin?"運営　／　ゲーム進行":<bdi>{mine?.name ?? "運営視点"}</bdi>}</strong>
          {!admin && mine && <b className={mine.hunter?"role dark":"role"}>{mine.hunter?"鬼":"逃走者"}</b>}
        </div>
        {tools}
      </div>
      {running && mine?.penalty && <small role="status">全チームに{mine.penalty.mesh?mine.penalty.mesh+"mメッシュ":"詳細位置"}を公開中
        {!!mine.penalty.until && " ／ 未提出 "+new Date(mine.penalty.until).toLocaleTimeString("ja-JP",{timeZone:"Asia/Tokyo"})+"まで（救済で解除）"}
        {!!mine.penalty.minimum && " ／ 低得点 "+mine.penalty.minimum+"ptで解除"}
      </small>}
      <div className="live-summary">
        <div>
          <small>{done?"プレイ時間":phase==="waiting"?"第1回":"残り時間"}</small>
          <div className="digits">{phase==="waiting"?"開始待ち":clock(done?duration-left:left)}</div>
        </div>
        <div className="game-progress">
          <small role="status">{running && !left?"終了確認中":labels[phase]}</small>
          <div className="counts">
            <span>逃走 <b>{runners.length}</b> 組</span>
            <span>鬼 <b>{teams.length-runners.length}</b> 組</span>
          </div>
        </div>
      </div>
    </div>
    {duration>0 && <div className="gauge"><div style={{width:100*left/duration+"%"}}/></div>}
    {warning}
    {missions.message && <div className="visit-toast" role="status">{missions.message}</div>}
    {!admin && !done && <Field {...field} cards={cards} missionModel={missions} focus={focus} visible={tab===0} directions={directions}/>}
    {!done && soloLogUp && <div className="live-panel feature" hidden={tab!==2}>{soloLogUp}</div>}
    {!panel && tab!==0 && !(tab===2 && soloLogUp) && <div key={tab} className="live-panel feature">
      {tab===1 && <Transport locate={locate} destination={destination} practice={practice}/>}
      {tab===2 && (liveLogUp?<LiveLogUp version={logVersion} running={running}/>:<LogUp key={viewer} teams={teams} practice={profileScope?undefined:practice} running={running}/>)}
      {tab===3 && <Missions key={viewer} model={missions} running={running} locate={locate}/>}
    </div>}
    {panel && <div className="live-panel">
      {done && <Outcome demo={demo} end={end} runners={runners}/>}
      {admin && liveLogUp && running && <div className="test-monitor"><Field visible cards={cards} locations={field?.locations}/></div>}
      {controls}
      {liveLogUp && (admin || done) && <LiveLogUp version={logVersion} operator={admin} running={running}/>}
      {admin && liveLogUp && !done && <details><summary>ミッション管理</summary><Missions model={missions} running={running} locate={locate}/></details>}
      <h2>チーム状況</h2>{list}
      {mine?.hunter && <><h2>鬼陣営</h2><p>駅のホームや車内では追走せず、安全な場所で声をかけてください。</p>
        <ol className="sides">{teams.map((t,i)=>t.hunter && <li key={i}><i className="oni"/><b>{t.name}{t.mine && "（自分）"}</b><span>{t.area??field?.locations?.find(m=>m.team===i)?.area??"位置共有なし"}</span></li>)}</ol></>}
      {missions.feed && <><h2>{liveLogUp?"総合得点":"ミッション得点"}</h2><ol className="sides">{teams.map((t,i)=><li key={i}><b>{t.name}</b><span>{cards[i].initialHunter?"対象外":(cards[i].captured?"捕獲時 ":cards[i].rank?cards[i].rank+"位　":"")+cards[i].points+" pt"}</span></li>)}</ol></>}
      <History events={events} teams={teams}/>
      {children}
    </div>}
    {!admin && !done && <Navigation tab={tab} select={select}/>}
  </div>;
}

export function Outcome({ end, runners, demo = false }: {
  end: State["end"]; runners: { name: string }[]; demo?: boolean;
}) {
  return <div className="outcome"><small>{demo?"デモ":"第1回"}　／　リザルト</small>
        <h2>{end==="all"?"鬼陣営の勝利":end==="manual"?"運営による終了":runners.length===1?
          runners[0].name+" が優勝":runners.length+" 組が逃げ切り"}</h2>
        {end==="time" && runners.length>1 && <p>ポイント集計後に順位が決まります。</p>}
        {end==="manual" && <p>勝敗は確定していません。</p>}
      </div>;
}
