import {standings} from "./standings";
import {initialRule,visits} from "../../../functions/src/missions";
import {ProfileEditor,useProfiles} from "./Profiles";
import { Announcements, type Notices } from "./Announcements";
import { useEffect, useMemo, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { roster, demoCacheKey } from "./session";
import { GameFrame } from "./Game";
import { Devices,modeNames } from "./Devices";
import { Capture } from "./Scan";
import type { RoomInput } from "../../../functions/src/rooms";
import type { GameEvent } from "../../../functions/src/game";
import {Field,type Pin} from "./Field";
import type { Marker } from "../../../functions/src/visibility";
import { stations } from "../../../functions/src/simulation";
import "./rooms.css";

export type RoomTask=RoomInput & {action:"room"};
type Team={name:string;members:string[];hunter:boolean;id:string};
type Summary={title:string;id:string;created:number};
type Room={
  activity?:import("../../../functions/src/simulation").Activity[];
  format?:keyof typeof modeNames;warnings?:string[];fine?:number;share?:boolean;separated?:string[];markers?:Marker[];now:number;gps:boolean;id:string;title:string;minutes:number;joined:boolean;closed?:boolean;scheduled:number|null;
  operator:boolean;revision:number;round:string;phase:"waiting"|"running"|"paused"|"ended";
  teams:{name:string;hunter:boolean;mine:boolean}[];pins:(Pin & {area:string})[];code:string|null;
  admin?:{syncRooms:boolean;voice:boolean;delivery:Notices|null;teams:Team[];people:{id:string;name:string}[];caught:number[];corrections:{target:number;reason:string;at:number}[]};
  remaining:number;duration:number;fixed:boolean;end:"manual"|"all"|"time"|null;history:GameEvent[];
};
const errors:Record<string,string>={
  conflict:"進行が更新されました。最新の状態を確認してください。",
  room_denied:"招待が無効か、この操作の権限がありません。",
  invalid_game:"現在の状態では実行できません。時刻・編成・QR・全員のGPS設定（実GPS時）・Discord通知先を確認してください。",
  invalid_teams:"各チームは1〜2人で、初期鬼は1組です。",
  membership_required:"第1回のDiscordサーバーへの所属を確認してください。",
  login_required:"再ログインしてください。",
};
const stamp=(value:number)=>new Date(value).toLocaleString("ja-JP",{timeZone:"Asia/Tokyo"});
type Run=(task:RoomInput)=>void;
export default function Rooms({invite,back}:{invite?:string;back:()=>void}) {
  const [room,set]=useState<Room>();
  const [list,show]=useState<Summary[]>([]);
  const [issue,warn]=useState("");
  const [busy,lock]=useState(false);
  const [tab,select]=useState(0);
  const [scan,open]=useState(false);
  const [converted,celebrate]=useState(false);
  const [time,tick]=useState(0);
  const since=useRef(performance.now());
  const pending=useRef<AbortController|null>(null);
  const [queued,queue]=useState<string[]>([]);
  const [storage,bind]=useState("");
  const [failed,fail]=useState(false);
  const [title,name]=useState("リハーサル");
  const [locationMode,mode]=useState("mock");
  const [format,setFormat]=useState<keyof typeof modeNames>("mesh");
  const [fine,setFine]=useState(500);
  const gps=locationMode!=="mock";
  const share=locationMode==="share";
  const [minutes,duration]=useState("30");
  const live=room?.share && !issue && time<30000 && room.phase==="running" && time<room.remaining;
  const positions=useMemo(()=>live && room?.markers ? room.markers.filter(m=>room.now-m.measuredAt*1000<600000):[],[live,room]);
  const separation=live && <>
    {!!room?.warnings?.length && <div className="sync-warning" role="alert">
      {room.warnings.join("・")} が範囲外の可能性があります。安全な場所で現在地と経路を確認してください。
    </div>}
    {!!room?.separated?.length && <div className="sync-warning" role="alert">
    {room.separated.join("・")} のペアが離れています。安全に合流してください。
  </div>}</>;
  const mine=room?.teams?.find(t=>t.mine);
  const active=room?.phase==="running";
  const admin=room?.admin;
  const monitor=useProfiles(!!admin && !!live,{room:room?.id,round:room?.round},"");
  const player=room?.joined && !admin;
  const key=player && room.round;
  useEffect(()=>{
    bind("");queue([]);fail(false);
    if (!key) return;
    let cancelled=false;
    void demoCacheKey().then(uid=>{
      if(cancelled) return;
      const k=uid+"-scan-"+key;
      bind(k);
      const stored=JSON.parse(sessionStorage.getItem(k)??"[]");
      if(Array.isArray(stored)) queue(stored.filter(c=>typeof c==="string" && /^[a-f0-9]{32}$/.test(c)).slice(0,14));
    }).catch(()=>fail(true));
    return ()=>{cancelled=true;};
  },[key]);
  function persist(values:string[]) {
    queue(values);
    try {
      if (!storage) throw new Error();
      if(values.length) sessionStorage.setItem(storage,JSON.stringify(values));
      else sessionStorage.removeItem(storage);
    } catch { fail(true); }
  }
  async function run(task:RoomInput,background=false) {
    if (pending.current) {
      if (background || busy) return;
      pending.current.abort();
    }
    const controller=new AbortController();
    pending.current=controller;
    if (!background) lock(true);
    const timeout=window.setTimeout(()=>controller.abort(),18000);
    const scanning=task.command==="scan";
    try {
      let next=await roster({action:"room",id:room?.id,manage:!!admin || !room && !invite,
        revision:room?.revision,...task},controller.signal);
      if(pending.current!==controller) return;
      if(task.command==="deleteTest" && next.deleted) {
        set(undefined);show([]);
        next=await roster({action:"room",command:"list",manage:true},controller.signal);
        if(pending.current!==controller) return;
      }
      if(next.items) {show(next.items);set(undefined);}
      else {
        if (!admin && mine && !mine.hunter && next.round===room?.round && next.teams?.some((t:Team & {mine:boolean})=>t.mine && t.hunter)) {
          celebrate(true);navigator.vibrate?.([150,70,150]);
        }
        if(next.id!==room?.id || next.round!==room?.round) select(0);
        if(next.code!==room?.code || next.phase!=="running" || next.round!==room?.round) open(false);
        since.current=performance.now();tick(0);set(next);
      }
      if(scanning) persist(queued.filter(v=>v!==task.code));
      if (!background || scanning || issue.startsWith("通信")) warn("");
    } catch(e) {
      if(pending.current!==controller) return;
      const message=e instanceof Error ? errors[e.message] : undefined;
      if(scanning && message) persist(queued.filter(v=>v!==task.code));
      if(message && e instanceof Error && ["login_required","membership_required","room_denied"].includes(e.message)) {
        set(undefined);show([]);open(false);
      }
      warn(scanning && message?"捕獲を確認できません。ゲーム状況を確認し、必要なら運営に連絡してください。":
        message || "通信できません。表示は前回の状態です。再確認してください。");
    } finally {
      clearTimeout(timeout);
      if(pending.current===controller){pending.current=null;lock(false);}
    }
  }
  const enter=()=>run(invite?{command:"read",id:invite}:{command:"list"});
  const refresh=()=>run({command:"read"});
  const clearPositions=()=>{
    pending.current?.abort();pending.current=null;lock(false);
    set(prev=>prev && {...prev,markers:[]});
  };
  useEffect(()=>{
    if(!room?.share) return;
    const hide=()=>{if(document.hidden) clearPositions();};
    document.addEventListener("visibilitychange",hide);
    return ()=>document.removeEventListener("visibilitychange",hide);
  },[room?.share]);
  useEffect(()=>{
    void enter();
    return ()=>{pending.current?.abort();pending.current=null;};
  },[]);
  useEffect(()=>{
    if(!room) return;
    function sync(){
      if(document.hidden || !navigator.onLine) return;
      if(queued.length && storage.endsWith("-"+room!.round) && !admin)
        void run({command:"scan",code:queued[0]},true);
      else void run({command:"read"},true);
    }
    const poll=setInterval(sync,queued.length?5000:15000);
    window.addEventListener("online",sync);
    document.addEventListener("visibilitychange",sync);
    return ()=>{clearInterval(poll);window.removeEventListener("online",sync);document.removeEventListener("visibilitychange",sync);};
  },[room,queued,storage]);
  useEffect(()=>{
    const t=setInterval(()=>tick(performance.now()-since.current),500);
    return ()=>clearInterval(t);
  },[]);
  const leave=()=>{if(queued.length && !confirm("未送信の捕獲があります。画面を離れますか？"))return;back();};
  const alert=issue && <div className="sync-warning" role="alert">{issue}<button disabled={busy} onClick={room?refresh:enter}>再確認</button></div>;
  const flip=converted && <div className="converted" role="alert"><small>捕獲されました</small><strong>鬼に転換</strong>
    <p>チーム全員が鬼になりました。</p><button onClick={()=>celebrate(false)}>確認する</button></div>;
  if (room && player && room.phase!=="waiting") {
    const left=Math.max(0,room.remaining-(active || room.fixed?time:0));
    return <>
      <GameFrame demo profileScope={{room:room.id,round:room.round}}
        practice={{entries:room.activity??[],complete:kind=>run({command:"practiceVisit",round:room.round,target:kind})}}
        phase={room.phase} duration={room.duration} left={left} end={room.end}
        teams={room.teams.map((t,i)=>({...t,area:room.pins[i]?.area}))} events={room.history}
        field={{pins:room.gps?undefined:room.pins,locations:room.share?(positions??[]):undefined}} tab={tab} select={select}
        tools={<button onClick={refresh} disabled={busy}>テスト・更新</button>}
        warning={<>{alert}{separation}{queued.length>0 && <div className="sync-warning">捕獲 {queued.length} 件を再送待ち。タブを閉じないでください。</div>}
          {failed && <div className="sync-warning">端末に保存できません。閉じる前に運営に連絡してください。</div>}
          <div className="test-actions">
            <button onClick={leave}>退出</button>
            {room.gps && <Devices key={room.round} room={room} clear={clearPositions}/>}
            {room.operator && <button disabled={busy || !!queued.length} onClick={()=>run({command:"read",manage:true})}>運営</button>}
            {active && mine && <button className="qr-btn" disabled={busy || !left} onClick={()=>open(true)}>{mine.hunter?"捕獲する":"QRを提示"}</button>}
          </div></>}
      >
        {room.share && <LocationList room={room} positions={positions} elapsed={time}/>}
        {!room.gps && mine && active && <label className="test-move">架空の現在地
          <select disabled={busy} value={room.pins.find(p=>p.selected)?.position} onChange={e=>run({command:"move",target:+e.target.value})}>
            {stations.map((s,i)=><option key={s} value={i}>{s}</option>)}</select></label>}
      </GameFrame>
      {scan && mine && active && <Capture code={room.code} close={()=>open(false)} send={code=>{
        open(false);
        const next=[...new Set([...queued,code])];
        if(next.length>14) {warn("再送待ちが多すぎます。運営に連絡してください。");return;}
        persist(next);
        if(navigator.onLine) void run({command:"scan",code});
      }}/>}
      {flip}
    </>;
  }
  return <div className="entry test-room">
    <div className="entry-bar"><b className="wordmark">YAMANOTE <span>ESCAPE</span></b>
      <button className="text-action" onClick={leave}>戻る</button></div>
    <main className="entry-body">
      <div className="entry-label">第1回　／　テスト専用・{(room?room.share:share)?"実GPS共有":(room?room.gps:gps)?"実GPS接続確認":"架空位置"}</div>
      <div className="entry-heading"><h1>{room?.title??"複数人テスト"}</h1>
        {room && <button disabled={busy} className="text-action" onClick={refresh}>更新</button>}</div>
      {alert}
      <fieldset disabled={busy}>
      {!room && !invite && <>
        <form onSubmit={e=>{e.preventDefault();void run({command:"create",title,gps,share,...(share?{fine,format}:{}),minutes:Number(minutes)});}}>
          <label>ゲーム名<input required maxLength={48} value={title} onChange={e=>name(e.target.value)}/></label>
          <label>制限時間（分）<input required type="number" min={1} max={1440} value={minutes} onChange={e=>duration(e.target.value)}/></label>
          <label>位置モード<select value={locationMode} onChange={e=>mode(e.target.value)}>
            <option value="mock">架空位置</option><option value="gps">実GPS接続確認</option><option value="share">実GPS共有（試験）</option></select></label>
          {share && <label>鬼に公開する逃走者の位置
            <select value={format} onChange={e=>setFormat(e.target.value as keyof typeof modeNames)}>
              {Object.entries(modeNames).map(([id,name])=><option key={id} value={id}>{name}</option>)}
            </select>
          </label>}
          {share && <label>メッシュの幅（10分ごとに抽選）
            <select value={fine} onChange={e=>setFine(Number(e.target.value))}>
              <option value={500}>標準 ・ 2km、1km、500m</option>
              <option value={200}>標準 ＋ 200m</option>
              <option value={50}>標準 ＋ 200m、50m</option>
            </select>
          </label>}
          {share && <p>区や駅が判定できない場合もメッシュを使います。逃走ペアが離れ続けた場合は、標準でも200m以下になります。</p>}
          {gps && <p>全員の個別同意・設定発行が必要です。受信関数の準備後のみ利用してください。</p>}
          <button>テストゲームを作成</button>
        </form>
        <h2>作成済み</h2>
        {list.map(r=><button className="outline-btn" key={r.id} onClick={()=>run({command:"read",id:r.id,manage:true})}>
          {r.title}　<small>{stamp(r.created)}</small></button>)}
      </>}
      {room && <>
        <p>{room.minutes} 分　／　{room.scheduled?"開始予定 "+stamp(room.scheduled)+"（日本時間）":
          room.phase==="ended"?"終了":active?"進行中":room.phase==="paused"?"停止中":"参加受付"}</p>
        {!room.joined && !room.closed && !room.scheduled && (!admin || room.phase==="waiting") && <>
          <p>参加するとDiscordの表示名がこのテストの運営と参加者に共有されます。{room.gps?"位置情報は参加後に別途同意が必要です。":"実際の位置は使いません。"}</p>
          <button onClick={()=>run({command:"join"})}>テストに参加する</button></>}
        {room.joined && room.phase==="waiting" && <ProfileEditor key={room.round+room.teams.findIndex(t=>t.mine)} room={room.id} round={room.round}/>}
        {room.gps && (admin || room.joined) && <>
          <p>GPSから同意・端末設定・受信状況の確認・撤回ができます。</p>
          <Devices key={room.round} room={room} clear={clearPositions}/>
        </>}
        {room.closed && <p>参加受付を終了しました。</p>}
        {room.joined && !admin && <p>参加済みです。開始までこの画面でお待ちください。</p>}
        {room.joined && room.phase==="waiting" && !room.scheduled &&
          <button className="text-action" onClick={()=>{
            if(confirm("このテストへの参加を取り消し、自分の登録と端末設定を削除しますか？"))
              run({command:"cancelJoin",round:room.round});
          }}>自分の参加を取り消す</button>}
        {admin && separation}
        {room.share && admin && active && <div className="live test-monitor">
          <Field visible locations={positions??[]} cards={standings(room.teams,monitor,(room.activity??[])
            .filter(a=>visits.some(v=>v.kind===a.kind))
            .map(a=>({teamIndex:a.team,pending:false,points:initialRule.points})))}/>
          <LocationList room={room} positions={positions} elapsed={time}/>
        </div>}
        {room.operator && !admin && <button onClick={()=>run({command:"read",manage:true})}>運営画面へ</button>}
        {admin && <>
          {room.joined && <button className="outline-btn" onClick={()=>run({command:"read",manage:false})}>参加者画面へ</button>}
          <Announcements key={room.round} room={room} delivery={admin.delivery} run={run} refresh={refresh}/>
          <details className="announcements">
            <summary>Discordの部屋同期　{admin.syncRooms?"許可":"OFF"} ・ 入室通知　{admin.voice?"許可":"OFF"}</summary>
            <p>運営端末で同期ツールの起動が必要です。停止後も作成済みの部屋とロールは残ります。</p>
            <button className="outline-btn" onClick={()=>{
              if(admin.syncRooms || confirm("チーム別と鬼共通の部屋の作成・ロール変更を許可しますか？"))
                run({command:"discordRooms",round:room.round,syncRooms:!admin.syncRooms,voice:false});
            }}>{admin.syncRooms?"同期と入室通知を停止":"部屋同期を許可"}</button>
            {admin.syncRooms && <button className="outline-btn" onClick={()=>{
              if(admin.voice || confirm("対象VCのチャットに入室者名が残ります。参加者に説明しましたか？"))
                run({command:"discordRooms",round:room.round,syncRooms:true,voice:!admin.voice});
            }}>{admin.voice?"入室通知を停止":"VC入室通知を許可"}</button>}
          </details>
          <Control key={room.id+room.round} room={room} run={run}/>
          <button className="text-action" onClick={()=>run({command:"list"})}>← 一覧に戻る</button>
        </>}
      </>}
      </fieldset>
      {busy && <p role="status">通信中…</p>}
    </main>{flip}
  </div>;
}

function Control({room,run}:{room:Room;run:Run}) {
  const admin=room.admin!;
  const link=location.origin+"/#test="+room.id;
  const [assigned,assign]=useState<Record<string,number>>({});
  const [fixed,fix]=useState(false);
  const [start,when]=useState("");
  const [copied,copy]=useState("");
  const groups=new Map<number,string[]>();
  const open=room.phase==="waiting" && !room.scheduled;
  const teams=admin.people.map((p,i)=>{
    const old=admin.teams.find(t=>t.members.includes(p.id));
    const n=assigned[p.id]??(old?Number(old.id):i+1);
    groups.set(n,[...groups.get(n)??[],p.id]);
    return <label key={p.id}><bdi>{p.name}</bdi>
      <select value={n} onChange={e=>assign({...assigned,[p.id]:Number(e.target.value)})}>
        {Array.from({length:14},(_,j)=><option key={j} value={j+1}>TEAM {j+1}{!j?"（鬼）":""}</option>)}
      </select></label>;
  });
  const plan=[...groups].sort(([a],[b])=>a-b).map(([n,members])=>({id:String(n),members,hunter:n===1,name:"TEAM "+n}));
  const ok=groups.has(1) && groups.size>=2 && plan.every(t=>t.members.length<=2);
  return <>
    {open && <>
      <details><summary>招待QR・URLを表示</summary><QRCodeSVG value={link} marginSize={4} size={220}/>
        <input readOnly value={link} aria-label="招待URL" onFocus={e=>e.target.select()}/>
        <button className="outline-btn" onClick={()=>navigator.clipboard.writeText(link).then(()=>copy("コピーしました"),()=>copy("URLを選択してコピーしてください"))}>招待URLをコピー</button>
        <p role="status">{copied}</p></details>
      <h2>チーム編成　{teams.length}人</h2>
      <p>TEAM 1 が鬼。各組1〜2人、合計2組以上で開始できます。</p>
      {teams}
      <button disabled={!ok} onClick={()=>run({command:"publishTeams",teams:plan})}>編成を公開して画像設定を受け付ける</button>
      <label>予約開始（日本時間・任意）<input type="datetime-local" value={start} onChange={e=>when(e.target.value)}/></label>
      <button disabled={!ok} onClick={()=>{if(confirm("この編成で参加受付を締め切りますか？"))
        run(start?{command:"schedule",teams:plan,scheduled:Date.parse(start+":00+09:00")}:{command:"start",teams:plan});}}>
        {start?"開始を予約":"今すぐ開始"}</button>
    </>}
    {room.phase!=="waiting" && <>
      <h2>ゲーム進行</h2>
      {room.phase==="running" && <>
        <label><input type="checkbox" checked={fixed} onChange={e=>fix(e.target.checked)}/>停止中も終了予定時刻を維持する</label>
        <button onClick={()=>run({command:"pause",fixed})}>一時停止</button></>}
      {room.phase==="paused" && <button onClick={()=>run({command:"resume"})}>再開</button>}
      {room.teams.map((t,i)=><div key={i} className="test-line"><b>{t.name}・{t.hunter?"鬼":"逃走"}</b>
        {!t.hunter && room.phase==="running" && <button className="text-action" onClick={()=>{if(confirm(t.name+" を捕獲しますか？"))run({command:"capture",target:i});}}>代理捕獲</button>}
        {admin.caught.includes(i) && (!room.end || room.end==="all") && <button className="text-action" onClick={()=>{
          const reason=prompt("訂正理由（200字以内）。全組捕獲の訂正後は一時停止します。");
          if(reason?.trim())run({command:"correct",target:i,reason});
        }}>捕獲を訂正</button>}</div>)}
      {admin.corrections.map((c,i)=><p key={i}>訂正　{stamp(c.at)}　{room.teams[c.target].name}　{c.reason}</p>)}
      {room.phase!=="ended" && <button className="outline-btn" onClick={()=>{if(confirm("テストを終了しますか？"))run({command:"finish"});}}>終了する</button>}
    </>}
    <button className="outline-btn" onClick={()=>{const title=prompt("複製先のゲーム名",room.title+" 複製");if(title)run({command:"copy",title});}}>編成と設定を複製</button>
    {(open || room.phase==="ended") && <details>
      <summary>テストを削除</summary>
      <p>この招待URLは失効し、参加者・端末設定・位置情報・履歴を削除します。Discordの部屋や投稿は残ります。</p>
      {admin.syncRooms || admin.delivery
        ? <p>先にDiscord通知と部屋同期をOFFにしてください。</p>
        : <button className="text-action" onClick={()=>{
          if(prompt("「"+room.title+"」を削除します。元に戻せません。ゲーム名を入力してください。")===room.title)
            run({command:"deleteTest",round:room.round,title:room.title});
        }}>ゲーム名を確認して削除</button>}
    </details>}
    {!open && <button className="text-action" onClick={()=>{if(confirm("参加者と編成を残し、このテストの進行履歴・訂正を消去して受付に戻しますか？"))run({command:"reset"});}}>リセット</button>}
  </>;
}

function LocationList({room,positions,elapsed}:{room:Room;positions?:Marker[];elapsed:number}) {
  return <div className="location-list">
    <h2>最終測位</h2>
    {!positions?.length && <p>共有できる位置はありません。</p>}
    {positions?.map(m=>{
      const seconds=Math.max(0,Math.floor((room.now+elapsed)/1000)-m.measuredAt);
      return <p key={m.team+"-"+m.member}>
        <b>{room.teams[m.team].name}{m.member!==undefined?"・"+(m.member+1):""}</b>
        <span>{m.area}</span><small>{seconds>=180?"遅延 ":""}{seconds}秒前</small>
      </p>;
    })}
  </div>;
}
