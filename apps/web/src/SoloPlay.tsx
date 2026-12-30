import {useDemoGps} from "./DemoGps";
import {useEffect,useRef,useState} from "react";
import {QRCodeCanvas} from "qrcode.react";
import read from "jsqr";
import {Solo,starts,kinds,faults,type Point} from "../../../functions/src/solo";
import {demoPoint,teamName,speeds,type Snapshot} from "../../../functions/src/simulation";
import {SoloLogUp} from "./SoloLogUp";
import {GameFrame} from "./Game";
import {modeNames} from "./Devices";
import {loop,rail} from "./transport";
import {clock} from "./time";
import {roster} from "./session";
import "./rooms.css";
import "./solo.css";

const tabs=["進行","位置","捕獲","通知","編成"];
const notificationOptions=Object.entries(kinds);
export default function SoloPlay({exit,initial}:{exit:()=>void;initial?:Snapshot}){
  const [s]=useState(()=>{
    const sim=new Solo();
    if(initial){
      sim.count=initial.starts.length;sim.minutes=initial.minutes;sim.first=initial.hunter;
      sim.reset();
      sim.game=initial.game?structuredClone(initial.game):undefined;
      sim.activity=structuredClone(initial.activity??[]);
      sim.auto=initial.auto;sim.speed=initial.speed;
      initial.positions.forEach((position,i)=>{
        const n=Math.floor(position);
        const point=demoPoint(initial,i)??loop[n].map((v,k)=>v+(loop[n+1][k]-v)*(position-n)) as Point;
        sim.devices[i].forEach(d=>d.point=[...point]);
      });
      sim.sample();
    }
    return sim;
  });
  const [,render]=useState(0);
  const [view,setView]=useState(s.first);
  const [viewer,setViewer]=useState(0);
  const [target,setTarget]=useState((s.first+1)%s.count);
  const [member,pick]=useState(0);
  const [tab,select]=useState(0);
  const [panel,show]=useState(0);
  const [whole,asTeam]=useState(true);
  const gps=useDemoGps();
  useEffect(()=>{if(gps.real)place(false);},[gps.real]);
  const [placing,place]=useState(false);
  const [flip,converted]=useState("");
  const [reason,write]=useState("");
  const [channel,setChannel]=useState("");
  const [destination,setDestination]=useState("");
  const [noticeStatus,setNoticeStatus]=useState("");
  const [checking,setChecking]=useState(false);
  const pendingNotices=useRef(Promise.resolve());
  useEffect(()=>{
    if(!destination){s.onNotice=undefined;return;}
    let active=true;
    s.onNotice=text=>{
      const bytes=crypto.getRandomValues(new Uint8Array(12));
      const nonce=Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
      pendingNotices.current=pendingNotices.current.then(async()=>{
        if(!active)return;
        try{
          await roster({action:"demo",command:"notify",channel:destination,text,nonce},AbortSignal.timeout(16000));
          if(active)setNoticeStatus("Discordへ送信しました。");
        }catch{
          if(active){active=false;setNoticeStatus("送信できませんでした。Discordの投稿を確認してください。自動再送はしません。");setDestination("");}
        }
      });
    };
    return ()=>{active=false;s.onNotice=undefined;};
  },[s,destination]);
  async function enableNotice(){
    setChecking(true);setNoticeStatus("");
    try{
      await roster({action:"demo",command:"verify",channel},AbortSignal.timeout(16000));
      setDestination(channel);setNoticeStatus("Discordへの通知を開始しました。これ以降の操作を送信します。");
    }catch{setNoticeStatus("チャンネルを確認できません。ID、所属サーバーとBotの権限を確認してください。");}
    finally{setChecking(false);}
  }
  const [draft,setDraft]=useState({count:s.count,minutes:s.minutes,first:s.first,sizes:[...s.sizes]});
  const dialog=useRef<HTMLDialogElement>(null);
  const qr=useRef<HTMLCanvasElement>(null);
  const refresh=()=>render(i=>i+1);
  useEffect(()=>{
    const timer=setInterval(()=>{if(s.speed && !document.hidden){s.step(s.speed);refresh();}},1000);
    return ()=>clearInterval(timer);
  },[s]);
  const teams=s.teams;
  const g=s.game;
  const team=teams[target];
  const pair=s.devices[target];
  const device=pair[member];
  const {markers,warnings}=s.project(view,viewer);
  const phase=!g?"waiting":g.end?"ended":s.running?"running":"paused";
  const close=()=>dialog.current?.close();
  function open(i:number){
    place(false);show(i);
    if(i===2){
      const t=view>=0 && !teams[view].hunter?view:teams.findIndex(t=>!t.hunter);
      if(t>=0){setTarget(t);pick(0);}
    }
    dialog.current?.showModal();
  }
  function switchView(n:number){setViewer(n>=10?1:0);setView(n%10);place(false);select(0);}
  function move(point:Point,both=true){
    s.auto=false;
    if(both) pair.forEach(d=>d.point=[...point]);
    else device.point=point;
    s.sample(target);if(placing && view!==target) switchView(-1);place(false);refresh();
  }
  function setup(start:boolean){
    s.count=draft.count;s.first=draft.first;s.sizes=[...draft.sizes];s.minutes=draft.minutes;
    s.reset();if(start)s.start();
    setTarget((s.first+1)%s.count);pick(0);write("");switchView(s.first);close();refresh();
  }
  function celebrate(i:number){
    close();switchView(i);converted(teamName(i));refresh();
  }
  function scan(){
    const canvas=qr.current;
    if(!canvas) return;
    const {width,height}=canvas;
    const pixels=canvas.getContext("2d")!.getImageData(0,0,width,height);
    const code=read(pixels.data,width,height)?.data;
    if(code && s.scan(view,code)) celebrate(target);
    else {if(!code)s.note("読み取り失敗");refresh();}
  }
  function reconnect(){
    const before=s.game?.caught.length??0;
    s.reconnect();
    const added=s.game?.caught.slice(before)??[];
    if(added.length)celebrate(added[0]);else refresh();
  }
  const targetChooser=<label>操作チーム<select value={target} onChange={e=>{setTarget(+e.target.value);pick(0);}}>
    {teams.map((t,i)=><option key={i} value={i}>{t.name}・{t.hunter?"鬼":"逃走"}</option>)}
  </select></label>;
  const memberChooser=<label>仮想端末<select value={member} onChange={e=>pick(+e.target.value)}>
    {pair.map((_,i)=><option key={i} value={i}>{team.name} の {i+1}人目</option>)}
  </select></label>;
  const mockActions=<div className="solo-strip">
    <select aria-label="視点" value={view+viewer*10} onChange={e=>switchView(+e.target.value)}>
      <option value={-1}>運営視点</option>
      {teams.map((t,i)=>t.members.map((uid,j)=><option value={i+j*10} key={uid}>{t.name}・{t.hunter?"鬼":"逃走"} {j+1}人目</option>))}
    </select>
    <button onClick={()=>open(1)}>位置</button>
    <button onClick={()=>open(2)}>{s.queue.length?"保留 "+s.queue.length:view>=0&&!teams[view].hunter?"QR提示":"捕獲"}</button>
  </div>;
  const teamsWithView=teams.map((t,i)=>({...t,mine:view===i,area:markers.find(m=>m.team===i)?.area}));
  const practice:import("./Tabs").Practice={point:s.devices[view]?.[viewer]?.point,entries:s.activity,complete:kind=>{
    if(s.running && g && view>=0 && !s.activity.some(a=>a.kind===kind && (kind.startsWith("visit-") || a.team===view)))
      s.activity.push({kind,team:view,elapsed:g.duration-g.remaining});
    refresh();
  }};
  return <>
    <GameFrame demo phase={phase} end={g?.end??null} duration={s.minutes*60000} left={g?.remaining??s.minutes*60000}
      teams={teamsWithView}
      tab={tab} select={n=>{place(false);select(n);}} events={g?.history}
      tools={<>{gps.button}<button className="demo-trigger" onClick={()=>open(0)}><b>ひとり</b>操作 ×{s.speed}</button></>}
      warning={<>{mockActions}
        {placing && <div className="sync-warning placement">{team.name} の{whole?"チーム":(member+1)+"人目"}の移動先をタップ<button onClick={()=>place(false)}>取消</button></div>}
        {warnings.length>0 && <div className="sync-warning" role="alert">{warnings.join(" ／ ")}</div>}
        {!g && <div className="standby">{!s.ready?"未参加あり・編成を確認":s.scheduled?"開始まで "+(s.scheduled-s.now)+"秒":"受付中"}<button disabled={!s.ready} onClick={()=>{s.start();refresh();}}>開始</button></div>}
      </>}
      field={gps.real?{locations:gps.locations}:{solo:true,locations:markers,placePoint:placing?p=>move(p,whole):undefined}}
      soloLogUp={<SoloLogUp key={s.generation} active={tab===2} view={view}
        simulation={s} refresh={refresh}/>}
      practice={practice}>
      {!gps.real && markers.map(m=><p key={m.team+"-"+m.member}>{teamName(m.team)}　{m.area}　{s.now-m.measuredAt}秒前</p>)}
      <button onClick={()=>open(0)}>シミュレーション操作</button>
      <button onClick={exit}>デモ一覧に戻る</button>
    </GameFrame>
    {flip && <div className="converted" role="alert"><small>{flip} が捕獲されました</small><strong>鬼に転換</strong>
      <button onClick={()=>converted("")}>確認する</button></div>}
    <dialog ref={dialog} className="demo-sheet solo-sheet" aria-label="ひとりで試す">
      <div className="demo-bar"><strong>ひとりで試す　{clock(g?.remaining??s.minutes*60000)}</strong><button onClick={close}>閉じる</button></div>
      <div className="solo-tabs">{tabs.map((name,i)=><button key={i} aria-pressed={panel===i} onClick={()=>show(i)}>{name}</button>)}</div>
      <div className="console-demo" key={panel}>
        {panel===0 && <>
          <p>上部の視点を切り替えて、同じ試合を鬼・逃走者・運営から確認できます。時刻はこの画面だけで進みます。</p>
          <div className="demo-row">
            {!g?.end && <button disabled={!s.ready} className="primary" onClick={()=>{if(!g)s.start();else s.control(s.running?"pause":"resume");refresh();}}>{!g?"開始":s.running?"一時停止":"再開"}</button>}
            <select aria-label="時間倍率" value={s.speed} onChange={e=>{s.speed=+e.target.value;refresh();}}>
              <option value={0}>時計固定</option>{speeds.map(n=><option key={n} value={n}>×{n}</option>)}
            </select>
            <button onClick={()=>{s.auto=!s.auto;refresh();}}>自動移動 {s.auto?"ON":"OFF"}</button>
          </div>
          <div className="demo-row">{[15,120,600].map(sec=><button key={sec} onClick={()=>{s.step(sec);refresh();}}>＋{sec<60?sec+"秒":sec/60+"分"}</button>)}</div>
          {s.running && <label>停止中も終了予定を維持<input type="checkbox" checked={s.fixed} onChange={()=>{s.fixed=!s.fixed;refresh();}}/></label>}
          {!g && <button disabled={!s.ready} onClick={()=>{s.scheduled=s.now+60;refresh();}}>1分後の開始を予約</button>}
          {g && !g.end && <button onClick={()=>{s.control("finish");close();refresh();}}>終了して結果を表示</button>}
          <button onClick={()=>{s.reset();s.start();switchView(s.first);close();refresh();}}>同じ編成で最初から</button>
          <button className="to-list" onClick={exit}>デモ一覧に戻る</button>
        </>}
        {panel===1 && <>
          {targetChooser}{memberChooser}
          <label>地図での配置<select value={whole?"team":"member"} onChange={e=>asTeam(e.target.value==="team")}>
            <option value="team">チーム全員</option><option value="member">選択端末のみ</option>
          </select></label>
          <div className="demo-row">
            <button className="primary" disabled={gps.real || !s.running} onClick={()=>{select(0);place(true);close();}}>地図で配置</button>
            <select value="" aria-label="チームの移動先" onChange={e=>move([...rail[+e.target.value].point] as Point)}><option value="" disabled>駅へ移動</option>
              {rail.map(({name},i)=><option key={i} value={i}>{name}</option>)}</select>
          </div>
          <small>地図で配置後、他チームの位置は運営視点で確認できます。</small>
          <label>鬼への公開形式<select value={s.format} onChange={e=>{s.format=e.target.value as typeof s.format;refresh();}}>
            {Object.entries(modeNames).map(([key,name])=><option key={key} value={key}>{name}</option>)}
          </select></label>
          <label>メッシュの最小幅<select value={s.fine} onChange={e=>{s.fine=+e.target.value;refresh();}}>
            {[500,200,50].map(n=><option key={n} value={n}>{n}m</option>)}</select></label>
          <label>公開間隔<select value={s.update} onChange={e=>{s.update=+e.target.value;refresh();}}>
            <option value={0}>陣営・人数に連動</option>{[10,15,30,45,60,120,300].map(n=><option key={n} value={n}>{n}秒</option>)}</select></label>
          <label>端末状態<select value={device.fault} onChange={e=>{
            device.fault=e.target.value as typeof device.fault;
            if(device.fault==="revoked")device.feed={};
            s.sample();refresh();
          }}>{Object.entries(faults).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
          <small>{device.feed.latest?"最終測位 "+(s.now-device.feed.latest.measuredAt)+"秒前 ／ 精度 "+device.feed.latest.accuracy+"m":"測位なし"}　手動配置は即時反映</small>
          <div className="demo-row">
            <button disabled={pair.length<2} onClick={()=>move([pair[1-member].point[0]+.006,pair[1-member].point[1]],false)}>ペア離脱</button>
            <button disabled={pair.length<2} onClick={()=>move([...pair[1-member].point],false)}>合流</button>
            <button onClick={()=>move([139.692,35.69],false)}>範囲外</button>
          </div>
          <div className="demo-row"><button onClick={()=>move([...starts[target]])}>初期位置</button>
            <button onClick={()=>{s.step(120);refresh();}}>＋2分</button><button onClick={()=>{s.step(600);refresh();}}>＋10分</button></div>
          <small>区・駅の表示は鬼視点で確認できます。ペア離脱は逃走側の両端末で120秒継続すると補正します。</small>
          {!gps.real && markers.map(m=><p key={m.team+"-"+m.member}>{teamName(m.team)}　{m.area}　{s.now-m.measuredAt}秒前</p>)}
        </>}
        {panel===2 && <>
          {targetChooser}
          {!team.hunter && s.running && <>
            <QRCodeCanvas value={s.codes[target]} ref={qr} size={164} marginSize={4}/>
            <small>この画面の練習用QRを読み取ります。実際のカメラや他の端末は不要です。</small>
            {teams[view]?.hunter?<button className="primary" onClick={scan}>このQRを読み取る</button>:
              <button onClick={()=>switchView(teams.findIndex(t=>t.hunter))}>鬼視点に切り替える</button>}
            <button onClick={()=>{if(s.capture(target))celebrate(target);}}>運営が代理捕獲</button>
          </>}
          {g?.caught.includes(target) && (!g.end||g.end==="all") && <>
            <label>訂正理由<input value={reason} maxLength={200} onChange={e=>write(e.target.value)}/></label>
            <button disabled={!reason.trim()} onClick={()=>{s.correct(target,reason);write("");refresh();}}>捕獲を訂正</button>
          </>}
          <button onClick={()=>{if(s.offline)reconnect();else{s.offline=true;refresh();}}}>{s.offline?"通信復帰・再送（"+s.queue.length+"件）":"QR送信を圏外にする"}</button>
          <p role="status">{s.log[0]}</p>
        </>}
        {panel===3 && <>
          <p>送信先は参加者が閲覧できるチャンネルです。投稿は「ひとりシミュレーション」と表示されます。写真や位置、訂正理由は送信しません。</p>
          <label>Discord通知先チャンネルID<input inputMode="numeric" value={channel} disabled={!!destination||checking} onChange={e=>setChannel(e.target.value)}/></label>
          {destination?<button onClick={()=>{setDestination("");setNoticeStatus("Discordへの通知を停止しました。");}}>Discord通知を停止</button>:
            <button disabled={checking||!/^\d{17,20}$/.test(channel)} onClick={()=>void enableNotice()}>{checking?"確認中…":"Discord通知を開始"}</button>}
          <p role="status">{noticeStatus||"初期状態は送信OFFです。"}</p>
          {targetChooser}{memberChooser}
          <label>部屋・ロール同期<input type="checkbox" checked={s.sync} onChange={()=>{s.sync=!s.sync;refresh();}}/></label>
          <p>利用可能な部屋　{s.sync?team.name+(team.hunter?" ／ 鬼共通":""):"同期なし"}</p>
          <button disabled={!s.sync||!s.running} onClick={()=>{s.note(team.name+"-"+(member+1)+" がVCに入室","vc");refresh();}}>VC入室を試す</button>
          <div className="solo-kinds">{notificationOptions.map(([key,name])=><label key={key}>{name}<input type="checkbox" checked={s.enabled.has(key)} onChange={()=>{
            if(s.enabled.has(key))s.enabled.delete(key);else s.enabled.add(key);refresh();
          }}/></label>)}</div>
          {s.log.map((line,i)=><p key={i}>{line}</p>)}
        </>}
        {panel===4 && <>
          {!g && <>
            <strong>現在の受付　{s.devices.flat().filter(d=>d.joined).length} / {s.devices.flat().length}人</strong>
            {targetChooser}{memberChooser}
            <button onClick={()=>{
              device.joined=!device.joined;
              if(!device.joined){s.scheduled=undefined;device.fault="revoked";}
              refresh();
            }}>{device.joined?"参加を取り消す":"参加する"}</button>
            <button disabled={!device.joined} onClick={()=>{device.fault=device.fault==="revoked"?"ok":"revoked";refresh();}}>
              {device.fault==="revoked"?"位置共有に同意・仮想端末を有効化":"位置共有の同意を撤回"}
            </button>
            <small>全員が参加したら「進行」から開始できます。未同意の端末は測位しません。</small>
          </>}
          <p>各組に架空の参加者を割り当てます。新しく開始すると現在の練習は消えます。</p>
          <label>チーム数<select value={draft.count} onChange={e=>setDraft({...draft,count:+e.target.value,first:0})}>{[2,3,4,5,6,7].map(n=><option key={n} value={n}>{n}組</option>)}</select></label>
          <label>制限時間<select value={draft.minutes} onChange={e=>setDraft({...draft,minutes:+e.target.value})}>{Array.from(new Set([1,5,15,30,60,180,360,s.minutes])).map(n=><option key={n} value={n}>{n}分</option>)}</select></label>
          {draft.sizes.slice(0,draft.count).map((n,i)=><div className="demo-row" key={i}>
            <button aria-pressed={draft.first===i} onClick={()=>setDraft({...draft,first:i})}>{teamName(i)} {draft.first===i?"鬼":"逃走"}</button>
            <select aria-label={teamName(i)+" 人数"} value={n} onChange={e=>setDraft({...draft,sizes:draft.sizes.map((a,j)=>i===j?+e.target.value:a)})}><option value={1}>1人</option><option value={2}>2人</option></select>
          </div>)}
          <small>チーム名を押して初期鬼を選択</small>
          <div className="demo-row"><button onClick={()=>setup(false)}>開始前に戻す</button><button className="primary" onClick={()=>setup(true)}>この編成で開始</button></div>
        </>}
      </div>
    </dialog>
  </>;
}
