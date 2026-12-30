import {useDemoGps} from "./DemoGps";
import { useEffect, useRef, useState } from "react";
import {rail} from "./transport";
import { clock } from "./time";
import { GameFrame } from "./Game";
import { demoCacheKey, roster } from "./session";
import {
  cell, complete, demoPoint, hunter, parseSnapshot, prepare, preview, scenarios, simulate, skip, speeds, teamName,
  type Saved, type Scenario, type Setup, type Snapshot,
} from "../../../functions/src/simulation";
import "./demo.css";
import SoloPlay from "./SoloPlay";

export type DemoTask = {
  action: "demo"; command: "list" | "create" | "save" | "remove" | "notify" | "verify"; scannedAt?:number;
  channel?:string; text?:string; nonce?:string;
  id?: string; revision?: number; snapshot?: Snapshot;
};
const send = (input: Omit<DemoTask,"action">) =>
  roster({...input,action:"demo"},AbortSignal.timeout(16000));
const date = (ms:number) => new Date(ms).toLocaleString("ja-JP",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"});
const copy = (s:Snapshot) => ({...s,name:s.name.slice(0,42)+"（複製）"});
function message(e:unknown) {
  switch (e instanceof Error && e.message) {
    case "conflict": return "別の運営が更新または削除しました。";
    case "library_full": return "共有枠は30件です。不要なデモを削除してください。";
    case "invalid_demo": return "データを確認してください。";
    case "login_required": case "operator_required": case "membership_required": return "運営権限を確認できません。";
    default: return "通信に失敗しました。";
  }
}
function options() {
  return rail.map(({name},i)=><option key={i} value={i}>{name}</option>);
}
function teamOptions(n:number) {
  return Array.from({length:n},(_,i)=><option key={i} value={i}>{teamName(i)}</option>);
}
const defaults: Setup = {name:"第1回 リハーサル",minutes:360,scenario:"start",hunter:0,starts:[0,6,11,14,18,26]};
function Create({create,busy}:{create:(s:Snapshot)=>void;busy:boolean}) {
  const [setup,set] = useState(defaults);
  const patch = (fields:Partial<Setup>)=>set({...setup,...fields});
  const n = setup.starts.length;
  const choices=setup.starts;
  const setChoices=(starts:number[])=>patch({starts});
  function randomize() {
    const available = rail.map((_,i)=>i);
    patch({starts:Array.from({length:n},()=>available.splice(Math.floor(Math.random()*available.length),1)[0]),
      hunter:Math.floor(Math.random()*n)});
  }
  return <form onSubmit={e=>{ e.preventDefault(); create(prepare({...setup,name:setup.name.trim(),
    starts:choices.map(v=>v<30?v:0),startCells:choices.map(v=>v<30?null:cell(rail[v].point))})); }}>
    <fieldset disabled={busy}>
      <label>デモ名<input required maxLength={48} value={setup.name} onChange={e=>patch({name:e.target.value})}/></label>
      <label>シナリオ<select value={setup.scenario} onChange={e=>patch({scenario:e.target.value as Scenario})}>
        {Object.entries(scenarios).map(([key,value])=><option value={key} key={key}>{value}</option>)}
      </select></label>
      <div className="demo-row">
        <label>チーム数<select value={n} onChange={e=>{
          const count = +e.target.value;
          const starts=Array.from({length:count},(_,i)=>Math.floor(i*30/count));
          patch({hunter:0,starts});
        }}>{[2,3,4,5,6,7].map(v=><option value={v} key={v}>{v} 組</option>)}</select></label>
        <label>時間（分）<input type="number" inputMode="numeric" min={1} max={1440} required
          value={setup.minutes||""} onChange={e=>patch({minutes:+e.target.value})}/></label>
      </div>
      <label>初期鬼<select value={setup.hunter} onChange={e=>patch({hunter:+e.target.value})}>{teamOptions(n)}</select></label>
      <button type="button" className="outline-btn" onClick={randomize}>初期鬼と出発駅をランダムに配置</button>
      <details><summary>出発駅を個別に設定</summary>
        {choices.map((v,i)=><label key={i}>{teamName(i)}
          <select value={v} onChange={e=>setChoices(choices.map((a,j)=>i===j?+e.target.value:a))}>{options()}</select>
        </label>)}
      </details>
      <button disabled={!setup.name.trim()}>共有してデモを開く</button>
    </fieldset>
  </form>;
}

export default function Demo({back}:{back:()=>void}) {
  const [solo,practice]=useState<Snapshot|true>();
  const [items,setItems] = useState<Saved[]>([]);
  const [creating,form] = useState(false);
  const [current,open] = useState<Saved>();
  const [busy,lock] = useState(true);
  const [error,report] = useState("");
  const [backup,setBackup] = useState<Saved>();
  const cache = useRef("");
  async function run(task:()=>Promise<void>) {
    lock(true);
    report("");
    try { await task(); } catch(e) { report(message(e)); }
    finally { lock(false); }
  }
  function refresh() {
    void run(async()=>{
      const data = await send({command:"list"});
      cache.current = await demoCacheKey();
      setItems(data.items);
      setBackup(undefined);
      try {
        const saved = JSON.parse(sessionStorage.getItem(cache.current) ?? "null");
        if (saved) setBackup({...saved,snapshot:parseSnapshot(saved.snapshot)});
      } catch { /* ストレージが無効でも共有一覧は使える */ }
    });
  }
  useEffect(()=>{refresh();},[]);
  function start(item:Saved) {
    form(false);
    report("");
    open(item);
  }
  function create(snapshot: Snapshot) {
    void run(async()=>start((await send({command:"create",snapshot})).item));
  }
  if (solo) return <SoloPlay initial={solo===true?undefined:solo} exit={()=>practice(undefined)}/>;
  if (current) return <Play initial={current} cache={cache.current} leave={()=>{open(undefined);refresh();}}/>;
  return <div className="entry demo-home"><main className="entry-body">
    <button className="text-action" disabled={busy} onClick={()=>creating?form(false):back()}>← {creating?"一覧":"運営名簿"}に戻る</button>
    <div className="entry-label">DEMO　／　運営限定</div>
    <div className="entry-heading"><h1>{creating?"デモを作成":"デモプレイ"}</h1>
      {!creating && <button className="text-action" disabled={busy} onClick={refresh}>一覧を更新</button>}</div>
    {!creating && <section className="solo-entry">
      <button onClick={()=>practice(true)}>ひとりで試す →</button>
      <p>架空の4チームで即スタート。視点・位置公開・QR捕獲・通信断を試せます。Discordへの通知は任意で有効にできます。</p>
    </section>}
    <p>保存したデモは運営全員が再開できます。本番の試合・位置情報・Discord通知には影響しません。</p>
    {error && <p role="alert">{error}</p>}
    {busy && <p role="status">通信中…</p>}
    {creating ? <Create busy={busy} create={create}/> : <>
      {backup && <div className="recovery">このタブに未保存の変更があります。<br/>{backup.snapshot.name}
        <button className="text-action" disabled={busy} onClick={()=>start(backup)}>復元する</button>
        <button className="text-action" onClick={()=>{if(window.confirm("端末内の変更を破棄しますか？")){
          sessionStorage.removeItem(cache.current); setBackup(undefined);
        }}}>破棄する</button></div>}
      <button disabled={busy || !!backup || !cache.current} onClick={()=>form(true)}>＋ 新しいデモを作成</button>
      <h2>共有デモ　{items.length} / 30</h2>
      {!busy && !items.length && !error && <p>保存されたデモはありません。</p>}
      {items.map(item=>{
        const s = item.snapshot;
        return <article key={item.id}><strong>{s.name}</strong>
          <p>{s.starts.length}組　{!s.game?"開始前":s.game.end?"終了":"残り "+clock(s.game.remaining)}　保存 {date(item.updated)}</p>
          <button className="text-action" onClick={()=>practice(s)}>この状態からひとりで試す →</button>
          <div className="demo-row">
            <button disabled={busy || !!backup} onClick={()=>start(item)}>開く</button>
            <button className="outline-btn" disabled={busy || !!backup} onClick={()=>create(copy(s))}>複製</button>
            <button className="text-action" disabled={busy} onClick={()=>{
              if(window.confirm(s.name+" を運営全員の一覧から削除しますか？")) void run(async()=>{
                await send({command:"remove",id:item.id,revision:item.revision});
                setItems(items.filter(row=>row.id!==item.id));
              });
            }}>削除</button>
          </div>
        </article>;
      })}
    </>}
  </main></div>;
}

function sessionStorageSafe(key:string) {
  try { return sessionStorage.getItem(key); } catch { return null; }
}

function Play({initial,cache,leave}:{initial:Saved;cache:string;leave:()=>void}) {
  const [s,display] = useState(initial.snapshot);
  const [view,setView] = useState(()=>initial.snapshot.starts.findIndex((_,i)=>!hunter(initial.snapshot,i)));
  const sheet = useRef<HTMLDialogElement>(null);
  const gps=useDemoGps();
  useEffect(()=>{if(gps.real)place(false);},[gps.real]);
  const [placing,place] = useState(false);
  const [target,choose] = useState(view<0?0:view);
  const [tab,select] = useState(0);
  const [status,notify] = useState(()=>sessionStorageSafe(cache)?"端末から復元・未保存":"共有保存 "+date(initial.updated));
  const [busy,lock] = useState(false);
  const [conflict,block] = useState(false);
  const [failed,warn] = useState(false);
  const record = useRef(initial);
  const [restored] = useState(()=>!!sessionStorageSafe(cache));
  const dirty = useRef(restored);
  const saving = useRef(false);
  const queued = useRef(false);
  const blocked = useRef(false);
  const last = useRef(performance.now());
  const saveRef = useRef(()=>{});
  function backup() {
    try { sessionStorage.setItem(cache,JSON.stringify(record.current)); }
    catch { notify("端末保存不可。共有保存してください"); }
  }
  function change(snapshot:Snapshot,important=false) {
    if (snapshot===record.current.snapshot) return;
    record.current = {...record.current,snapshot};
    dirty.current = true;
    display(snapshot);
    backup();
    if (important) void save();
  }
  async function save(asCopy=false,exit=false) {
    if (saving.current) { queued.current=true; return; }
    if (blocked.current && !asCopy) return;
    saving.current=true;
    lock(true);
    const {id,revision,snapshot} = record.current;
    try {
      const {item}: {item:Saved} = await send(asCopy ? {command:"create",snapshot:copy(snapshot)} :
        {command:"save",id,revision,snapshot});
      dirty.current = record.current.snapshot!==snapshot;
      const latest = {...record.current.snapshot,name:item.snapshot.name};
      record.current = {...item,snapshot:latest};
      display(latest);
      blocked.current=false;
      block(false);
      warn(false);
      notify("共有保存 "+date(item.updated));
      if (dirty.current) backup();
      else { try { sessionStorage.removeItem(cache); } catch { /* 共有保存済み */ } }
      if (exit && !dirty.current) leave();
    } catch(e) {
      backup();
      if(e instanceof Error && e.message==="conflict") { blocked.current=true; block(true); }
      warn(true);
      notify(message(e)+" 共有保存できませんでした。");
    } finally {
      saving.current=false;
      lock(false);
      if (queued.current) { queued.current=false; if (!exit && dirty.current) void save(); }
    }
  }
  saveRef.current=()=>{ if (dirty.current) void save(); };
  useEffect(()=>{
    const tick = window.setInterval(()=>{
      const now = performance.now();
      const s = record.current.snapshot;
      const next = skip(s,(now-last.current)*s.speed);
      last.current=now;
      change(next,!!next.game?.end);
    },1000);
    const periodic = window.setInterval(()=>saveRef.current(),300000);
    const before = (e:BeforeUnloadEvent)=>{ if(dirty.current){e.preventDefault();e.returnValue=true;} };
    window.addEventListener("beforeunload",before);
    return ()=>{window.clearInterval(tick);window.clearInterval(periodic);window.removeEventListener("beforeunload",before);};
  },[]);
  const g = s.game;
  const running = !!g && g.runningSince!==null;
  const done = !!g?.end;
  const sides = s.positions.map((_,i)=>({...preview(s,view,i),name:teamName(i),hunter:hunter(s,i),selected:i===(view<0?target:view)}));

  const [invalid,outOfBounds]=useState(false);
  function move(point:number[]) {
    if (done || busy) return;
    const id=cell(point);
    if(id===null){outOfBounds(true);return;}
    place(false);
    const cells=s.cells?[...s.cells]:s.starts.map(()=>null);
    cells[target]=id;
    change({...s,cells,auto:false,positions:s.positions.map((p,i)=>i===target?s.starts[i]:p)});
    if(view!==target && view!==-1) setView(-1);
  }
  function command(cmd:string) {
    last.current=performance.now();
    change(simulate(s,cmd,target),true);
  }
  function switchTab(index:number) {
    place(false);
    select(index);
  }
  function close() { sheet.current?.close(); }
  function exit() {
    if (running) change(simulate(s,"pause"));
    if (!dirty.current && !failed) leave();
    else if (!blocked.current) void save(false,true);
    else leave();
  }
  const tools = <button className="demo-trigger" aria-haspopup="dialog"
    onClick={()=>{place(false); sheet.current?.showModal();}}>
    <b>DEMO</b>操作 ×{s.speed}
  </button>;
  const warning = failed ? <div role="alert" className="sync-warning">{status}
    <button onClick={()=>sheet.current?.showModal()}>保存設定</button></div> :
    !g && !placing ? <div className="standby">開始待ち　<button disabled={busy} onClick={()=>command("start")}>デモを開始</button></div> :
    placing && !done && <div className="sync-warning placement">{invalid?"地図の範囲外です。山手線付近を選択":teamName(target)+" の移動先をタップ"}
      <button onClick={()=>place(false)}>取消</button></div>;
  return <>
    <GameFrame demo phase={!g?"waiting":done?"ended":running?"running":"paused"}
      end={g?.end ?? null} duration={s.minutes*60000} left={g?.remaining ?? s.minutes*60000}
      teams={sides.map((side,i)=>({...side,mine:i===view}))} tools={<>{gps.button}{tools}</>}
      tab={tab} select={switchTab} warning={warning}
      events={g?.history}
      practice={{point:view>=0?demoPoint(s,view):undefined,entries:s.activity??[],complete:kind=>change(complete(s,view,kind),true)}}
      field={gps.real?{locations:gps.locations}:{pins:sides,placePoint:placing?move:undefined}}>
      <button disabled={busy} onClick={exit}>デモ一覧に戻る</button>
    </GameFrame>
    <dialog className="demo-sheet" ref={sheet} aria-labelledby="demo-title"
      onClick={e=>{if(e.target===e.currentTarget) close();}}>
      <div>
        <div className="demo-bar"><b>DEMO</b><strong id="demo-title">{s.name}</strong>
          <button onClick={close}>閉じる</button></div>
        <div className="sync-demo"><span role="status" className={failed?"failure":""}>{busy?"保存中…":status}</span>
          <button disabled={busy} onClick={()=>save(conflict)}>{conflict?"複製して保存":"共有保存"}</button></div>
        <fieldset className="console-demo" disabled={busy}>
          <label>表示する視点
            <select value={view} onChange={e=>{
              const i=+e.target.value;
              setView(i);
              if(i>=0) choose(i);
            }}>
              <option value={-1}>運営視点</option>{teamOptions(sides.length)}
            </select>
          </label>
          {!done && <>
            <div className="demo-row">
              <button className="primary" onClick={()=>command(!g?"start":running?"pause":"resume")}>{!g?"開始":running?"一時停止":"再開"}</button>
              <select aria-label="時間倍率" value={s.speed} onChange={e=>change({...s,speed:+e.target.value})}>
                {speeds.map(v=><option value={v} key={v}>×{v}</option>)}</select>
              <button disabled={!running} onClick={()=>change(skip(s,600000),true)}>＋10分</button>
              <button disabled={!running} onClick={()=>change(skip(s,3600000),true)}>＋1時間</button>
            </div>
            <label>操作チーム<select value={target} onChange={e=>choose(+e.target.value)}>{teamOptions(sides.length)}</select></label>
            <div className="demo-row">
              <select aria-label="移動先" value="" onChange={e=>move(rail[+e.target.value].point)}><option value="" disabled>駅へ移動</option>{options()}</select>
              <button disabled={gps.real} onClick={()=>{select(0);outOfBounds(false);place(true);close();}}>地図で移動</button>
              <button disabled={!running || sides[target].hunter} onClick={()=>command("capture")}>捕獲</button>
            </div>
            <button aria-pressed={s.auto} onClick={()=>change({...s,auto:!s.auto})}>自動移動 {s.auto?"ON":"OFF"}</button>
            <small>手動で移動すると全チームの自動移動が止まります。</small>
          </>}
          <div className="demo-row">
            <button onClick={()=>{if(window.confirm("初期配置・シナリオに戻して共有保存しますか？")){
              last.current=performance.now(); change(prepare(s),true); switchTab(0); close();
            }}}>初期状態に戻す</button>
            {!done && g && <button onClick={()=>{if(window.confirm("このデモを終了しますか？")) {command("finish");close();}}}>デモを終了</button>}
          </div>
          <button className="to-list" onClick={exit}>デモ一覧に戻る</button>
          {failed && <button onClick={leave}>端末に残して一覧へ</button>}
        </fieldset>
      </div>
    </dialog>
  </>;
}
