import { useEffect, useRef, useState } from "react";
import { roster } from "./session";
import type { RoomInput } from "../../../functions/src/rooms";

export type Notices={channel:string;kinds:string[];count:number;failed:boolean;sent:number|null};
type Props={room:{id:string;round:string};delivery:Notices|null;run:(task:RoomInput)=>void;refresh:()=>void};
const kinds={start:"開始",pause:"停止・再開",capture:"捕獲・訂正",end:"終了",timeLeft:"残り10分・5分・1分",result:"終了時の陣営別組数"};

export function Announcements({room,delivery,run,refresh}:Props) {
  const [channel,change]=useState(delivery?.channel??"");
  const [selected,select]=useState(delivery?.kinds??["start","pause","capture","end"]);
  const [busy,wait]=useState(false);
  const [error,notify]=useState("");
  const pending=useRef(false);
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  async function send(retry:boolean) {
    if(pending.current) return;
    pending.current=true;wait(true);notify("");
    try {
      const result=await roster({action:"room",command:"deliver",manage:true,id:room.id,round:room.round,retry},AbortSignal.timeout(16000));
      if(result.status==="failed") notify("送信失敗。権限や通知先を確認し、必要に応じて手動で告知してください。");
      if(mounted.current && result.status!=="idle") refresh();
    } catch { notify("送信結果が不明です。Discordを確認してから再試行してください。"); }
    finally {pending.current=false;wait(false);}
  }
  useEffect(()=>{
    if(delivery?.count && !delivery.failed && !error && !document.hidden) void send(false);
  },[delivery]);
  return <details className="announcements">
    <summary>Discord通知　{delivery?"ON ・ 未送信 "+delivery.count+"件":"OFF"}</summary>
    <p>このゲームの運営画面を開いている間に送信します。自動送信を止めるときはOFFにしてください。複製・リセットで通知設定は引き継ぎません。</p>
    <p>チャンネルIDはサーバー内のテスト専用テキストチャンネルを指定してください。Botに閲覧と送信の権限が必要です。</p>
    <label>通知先ID<input inputMode="numeric" autoComplete="off" value={channel} onChange={e=>change(e.target.value.trim())}/></label>
    {Object.entries(kinds).map(([id,name])=><label key={id}>{name}<input type="checkbox" checked={selected.includes(id)}
      onChange={e=>select(e.target.checked?[...selected,id]:selected.filter(k=>k!==id))}/></label>)}
    <button disabled={busy || !selected.length || !/^[1-9]\d{16,19}$/.test(channel)}
      onClick={()=>{if(confirm("このテストからDiscordへ自動で通知します。設定変更時に未送信の通知は破棄されます。続行しますか？"))
        run({command:"notifications",channel,kinds:selected});}}>通知先を検証して有効にする</button>
    {delivery && <>
      {delivery.sent && <p>最終送信 {new Date(delivery.sent).toLocaleString("ja-JP",{timeZone:"Asia/Tokyo"})}（日本時間）</p>}
      {(delivery.failed || error) && <p role="alert">{error||"未送信の通知があります。"}</p>}
      {delivery.count>0 && <button className="outline-btn" disabled={busy} onClick={()=>send(true)}>未送信分を再試行</button>}
      <button className="text-action" disabled={busy} onClick={()=>{if(confirm("通知を停止し未送信分を破棄しますか？"))
        run({command:"notifications",channel:null});}}>通知をOFFにする</button>
    </>}
  </details>;
}
