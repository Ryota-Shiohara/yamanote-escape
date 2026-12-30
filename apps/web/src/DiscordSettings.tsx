import {useRef,useState} from "react";
import {createPortal} from "react-dom";
import {DiscordTargets,type TargetData} from "./DiscordTargets";
import "./discord-settings.css";

const pages=["機能設定","通知設定","自動管理の対象"];
const notifications=[
  ["start","ゲーム開始","ゲームが始まったことを知らせます。"],
  ["pause","一時停止・再開","ゲームを止めたときと再開したときに知らせます。"],
  ["capture","捕獲・訂正","捕獲による鬼への転換と訂正を知らせます。"],
  ["timeLeft","残り時間","残り10分・5分・1分を目安に知らせます。"],
  ["end","ゲーム終了","時間切れや全組捕獲など、終了の理由を知らせます。"],
  ["result","結果発表","終了時の逃走者と鬼の組数を「結果発表」に投稿します。"],
  ["logup","LOG UP 受付開始","撮影の受付開始を「LOG UP」に投稿します。"],
  ["voice","ボイスチャンネル入室","入室した人の名前を、対応するテキストチャンネルに表示します。"],
];
type Mode="off"|"gps"|"pair"|"both";
type Settings=TargetData & {detectionMode:Mode;revision:number;enabled:string[];active:boolean;checked:number;error:boolean};
export type BotTask={action:"discord";command:"list"|"save";revision?:number;enabled?:string[];manual?:string[];detectionMode?:Mode};

export function DiscordSettings(){
  const dialog=useRef<HTMLDialogElement>(null);
  const [data,set]=useState<Settings>();
  const [original,remember]=useState<Settings>();
  const [page,select]=useState(0);
  const [busy,wait]=useState(false);
  const [message,tell]=useState("");
  const dirty=data!==original;
  const discard=()=>!dirty||window.confirm("保存していない設定を破棄しますか？");
  function close(){
    if(discard())dialog.current?.close();
  }
  async function load(save=false){
    if(!save&&dialog.current?.open&&!discard())return;
    const modal=dialog.current!;
    if(!modal.open){
      select(0);set(undefined);remember(undefined);
      modal.showModal();
    }
    wait(true);tell("");
    try{
      const {roster}=await import("./session");
      const next:Settings=await roster(save&&data?{action:"discord",command:"save",revision:data.revision,
        enabled:data.enabled,manual:data.manual,detectionMode:data.detectionMode}:{action:"discord",command:"list"},AbortSignal.timeout(15000));
      set(next);remember(next);
      if(save)tell("設定を保存しました。");
    }catch{
      tell(save?"保存できませんでした。再読込して設定を確認してください。":"読み込めませんでした。再読込してください。");
    }finally{wait(false);}
  }
  function option(key:string,title:string,detail:string,checked:boolean,change:(on:boolean)=>void,blocked?:string){
    return <label className="ds-row" key={key}>
      <span><strong>{title}</strong><small id={"desc-"+key}>{blocked??detail}</small></span>
      <input type="checkbox" aria-label={title} aria-describedby={"desc-"+key} disabled={!!blocked}
        checked={!blocked&&checked} onChange={e=>{tell("");change(e.target.checked);}}/>
    </label>;
  }
  function flag(key:string,title:string,detail:string){
    if(!data)return null;
    return option(key,title,detail,data.enabled.includes(key),on=>set({...data,
      enabled:on?[...data.enabled,key]:data.enabled.filter(k=>k!==key)}));
  }
  function detection(key:"gps"|"pair",title:string,detail:string){
    if(!data)return null;
    const other=key==="gps"?"pair":"gps";
    const also=data.detectionMode===other||data.detectionMode==="both";
    return option(key,title,detail,data.detectionMode===key||data.detectionMode==="both",on=>{
      const detectionMode=on?(also?"both":key):(also?other:"off");
      set({...data,detectionMode});
    });
  }
  const online=data?.active&&!data.error&&Date.now()-data.checked<=180000;
  return <>
    <button className="outline-btn" aria-haspopup="dialog" onClick={()=>void load()}>Discord 連携設定</button>
    {createPortal(<dialog className="ds-modal" ref={dialog} aria-labelledby="ds-title"
      onCancel={e=>{e.preventDefault();if(!busy)close();}}>
      <div className="ds-top">
        <div>
          <h2 id="ds-title">Discord 連携設定</h2>
          {data&&<p className={online?"ds-online":"ds-offline"}>{!data.active?"自動運用停止中":data.error?"同期・通知エラー":online?"セットアップ済み":"接続を確認してください"}
            {data.checked>0&&"　最終確認 "+new Date(data.checked).toLocaleTimeString("ja-JP",{hour:"2-digit",minute:"2-digit"})}</p>}
        </div>
        <button aria-label="閉じる" className="ds-close" disabled={busy} onClick={close}>
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5L19 19M19 5L5 19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
        </button>
      </div>
      <div className="ds-nav" role="group" aria-label="設定の種類">
        {pages.map((label,i)=><button key={label} aria-pressed={i===page} onClick={()=>select(i)}>{label}</button>)}
      </div>
      <div className="ds-body" key={page}>
        {data&&<fieldset disabled={busy} aria-label={pages[page]}>
          {!data.active&&<p className="ds-warning">Discord で /setup apply を実行すると自動運用を開始できます。</p>}
          {data.error&&<p className="ds-warning">Discord の /bot status でエラーを確認してください。</p>}
          {page===0&&<>
            <h3>サーバー管理</h3>
            {flag("sync","ロール・部屋の自動同期","編成公開や捕獲に合わせて、選択したロールと部屋を更新します。")}
            {flag("emergency","緊急連絡コマンド","運営が /emergency でサーバー全員に緊急連絡を投稿できます。")}
            <h3>位置情報の異常検知</h3>
            {detection("gps","GPS 更新停止","測位の更新が3分を超えて止まったときに知らせます。")}
            {detection("pair","ペア離脱","逃走ペアが離れた状態が2分続くと知らせ、鬼側の地図の精度を上げます。")}
            <p className="ds-note">通知先は本人のDMと運営専用の「異常通知」です。両方を外すと検知だけが止まり、位置の受信と地図表示は続きます。</p>
            {data.detectionMode!==original?.detectionMode&&<p className="ds-warning">保存すると異常の判定時間がリセットされます。</p>}
          </>}
          {page===1&&<>
            <h3>ゲーム速報</h3>
            {notifications.slice(0,5).map(([key,title,detail])=>flag(key,title,detail))}
            <h3>その他の通知</h3>
            {notifications.slice(5).map(([key,title,detail])=>flag(key,title,detail))}
            <p className="ds-note">通知を切ってもゲームは進行します。ミッション達成の通知先はミッション設定で変更できます。</p>
          </>}
          {page===2&&<DiscordTargets data={data} sync={data.enabled.includes("sync")} row={(keys,title,detail,blocked)=>
            option("resource-"+keys[0],title,detail,!keys.some(k=>data.manual.includes(k)),on=>{
              const manual=data.manual.filter(k=>!keys.includes(k));
              set({...data,manual:on?manual:[...manual,...keys]});
            },blocked)}/>}
        </fieldset>}
      </div>
      <div className="ds-bottom">
        <p role="status">{busy?"通信中…":message|| (dirty?"未保存の変更があります":"")}</p>
        <div><button className="ds-reload" disabled={busy} onClick={()=>void load()}>再読込</button>
        <button className="ds-save" disabled={busy||!data||!dirty} onClick={()=>void load(true)}>設定を保存</button></div>
      </div>
    </dialog>,document.body)}
  </>;
}
