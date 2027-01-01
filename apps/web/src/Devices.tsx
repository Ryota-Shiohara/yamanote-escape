import "./rooms.css";
import {QRCodeCanvas} from "qrcode.react";
import {endpoint,setupUri,traccarServer} from "./traccar";
import type {Format} from "../../../functions/src/field";
export const modeNames:Record<Format,string>={
  mesh:"メッシュ",ward:"行政区",group:"複数区",station:"最寄駅の目安",mix:"4形式から抽選",
};
import { useEffect, useRef, useState } from "react";
import { roster } from "./session";

export type Row={name:string;own:boolean;enabled:boolean;measuredAt:number|null;receivedAt:number|null;accuracy:number|null;battery:number|null};
type Props={event?:boolean;format?:Format;fine?:number;share?:boolean;id:string;round:string;joined:boolean;admin?:unknown;phase:string};
type FileData={device:string;password:string};

export function EventGps({phase,admin=false,clear=()=>{}}:{phase:string;admin?:boolean;clear?:()=>void}){
  return <Devices room={{event:true,id:"",round:"",joined:!admin,admin,phase,share:true,format:"mesh",fine:500}} clear={clear}/>;
}

function TraccarSetup({id,copy,simulation}:{simulation:boolean;id:string;copy:(value:string,label:string)=>void}) {
  const [qr,showQr]=useState(false);
  return <section>
    <h3>Traccar Client の設定</h3>
    <p>送信を停止してから設定してください。精度は中、間隔は60秒、距離は50mに変更します。</p>
    <p>リンクとQRには本人専用の認証情報が入ります。共有・撮影せず、公式アプリだけで開いてください。</p>
    <button className="primary" onClick={()=>window.location.assign(setupUri(id))}>Traccar Clientで一括設定</button>
    <p>アプリで変更を承認し、位置情報の権限を確認してください。{simulation?"テスト中だけ送信してください。":"送信は試合中に開始します。"}</p>
    <button aria-expanded={qr} onClick={()=>showQr(!qr)}>{qr?"QRコードを隠す":"別の端末で設定する（QRコード）"}</button>
    {qr && <>
      <p>自分のスマホのTraccar Client内で読み取ってください。</p>
      <QRCodeCanvas value={setupUri(id)} size={300} marginSize={4} level="M"
        style={{maxWidth:"100%",height:"auto",margin:"auto"}} title="本人専用のTraccar設定"/>
    </>}
    <details>
      <summary>手動で設定する</summary>
      <p>①をサーバーURLに設定し、送信先を確認してから②をデバイスIDに貼り付けてください。設定後はクリップボードから削除してください。</p>
      <button onClick={()=>copy(traccarServer,"サーバーURL")}>① サーバーURLをコピー</button>
      <button onClick={()=>copy(id,"デバイスID")}>② 本人専用デバイスIDをコピー</button>
    </details>
  </section>;
}

function download({device,password}:FileData) {
  // 端末設定は本人の操作時のみ生成し、URL・永続ストレージに入れない。
  const file=new Blob([JSON.stringify({
    _type:"configuration",mode:3,monitoring:0,
    url:endpoint,
    auth:true,usePassword:true,username:device,password,deviceId:device,tid:device.slice(0,2).toUpperCase(),
    extendedData:false,cmd:false,allowRemoteLocation:false,remoteConfiguration:false,
  })],{type:"application/octet-stream"});
  const a=document.createElement("a");
  a.href=URL.createObjectURL(file);
  a.download="yamanote-test.otrc";
  document.body.appendChild(a);
  a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),15000);
}
function time(seconds:number) {
  return new Date(seconds*1000).toLocaleTimeString("ja-JP",{timeZone:"Asia/Tokyo"});
}
export function Devices({room,clear,demo}:{room:Props;clear:()=>void;demo?:{real:boolean;status:string;reading?:{rows:Row[];now:number};toggle:(v:boolean)=>void}}) {
  const [app,selectApp]=useState(demo || room.event?"traccar":"owntracks");
  const traccar=app==="traccar";
  async function copy(value:string,label:string) {
    try {
      await navigator.clipboard.writeText(value);
      notify(label+"をコピーしました。");
    } catch {notify("コピーできません。ブラウザのクリップボード権限を確認してください。");}
  }
  const [snapshot,show]=useState<Row[]>([]);
  const [checkedAt,tick]=useState(0);
  const [busy,lock]=useState(false);
  const [message,notify]=useState("");
  const [agree,check]=useState(false);
  const [file,save]=useState<FileData>();
  const pending=useRef<AbortController|null>(null);
  const dialog=useRef<HTMLDialogElement>(null);
  async function request(command:"health"|"issue"|"withdraw") {
    if(pending.current) return;
    const c=new AbortController();
    pending.current=c;lock(true);notify("");
    const timer=setTimeout(()=>c.abort(),18000);
    try {
      const task=room.event?{action:"gps" as const,manage:!!room.admin,logUpConsent:agree,archiveConsent:agree}:{action:"room" as const,id:room.id,round:room.round,manage:!!room.admin,demoGps:!!demo};
      if (command!=="health") {
        save(undefined);
        const result=await roster({...task,command,consent:agree,share:room.share,format:room.format,fine:room.fine},c.signal);
        clear();
        if (command==="issue" && dialog.current?.open) save(result);
        check(false);
        notify(command==="issue"?"発行しました。閉じる前に設定してください。":"同意を撤回し、端末の認証情報と最新位置を削除しました。");
      }
      const data=await roster({...task,command:"health"},c.signal);
      if(demo?.real && command==="health")clear();
      show(data.rows);tick(data.now/1000);
    } catch {show([]);notify("結果を確認できません。更新し、撤回できない場合は位置送信を停止して運営に連絡してください。");}
    finally {clearTimeout(timer);pending.current=null;lock(false);}
  }
  useEffect(()=>()=>pending.current?.abort(),[]);
  const rows=demo?.reading?.rows??snapshot;
  const now=demo?.reading?.now??checkedAt;
  const enabled=rows.some(r=>r.own && r.enabled);
  return <>
    <button className="gps-btn" onClick={()=>{dialog.current?.showModal();void request("health");}}>{demo?.real?"実GPS":"GPS"}</button>
    <dialog className="device-sheet" ref={dialog} onClose={()=>{save(undefined);check(false);notify("");show([]);}}>
      <div><h2>GPS 接続確認</h2><button onClick={()=>dialog.current?.close()}>閉じる</button></div>
      {demo && <>
        <label>地図の表示
          <select value={demo.real?"real":"virtual"} onChange={e=>demo.toggle(e.target.value==="real")}>
            <option value="virtual">仮想GPS</option>
            <option value="real">実GPS（本人のみ）</option>
          </select>
        </label>
        <p>{demo.real?"実GPS・"+demo.status+"（15秒ごとに確認）。3分を超えた位置は非表示です。":"仮想GPSでチームを表示しています。"} 表示の切替だけでは送信は止まりません。</p>
      </>}
      <p>日本時間・確認時点の状態です。測位から3分を超えると遅延と表示します。</p>
      {rows.map((r,i)=><article key={i}>
        <b>{r.name}{r.own?"（自分）":""}</b>
        <p>{!r.enabled?"未設定・失効":!r.measuredAt?"登録済み・未受信":now-r.measuredAt>180?"測位遅延":"受信あり"}</p>
        {r.measuredAt && r.receivedAt && <small>測位 {time(r.measuredAt)} ／ 受信 {time(r.receivedAt)}<br/>
          精度 {r.accuracy==null?"不明":r.accuracy+"m"} ／ 電池 {r.battery==null?"不明":r.battery+"%"}</small>}
      </article>)}
      <button disabled={busy} onClick={()=>request("health")}>接続状況を更新</button>
      {message && <p role="status">{message}</p>}
      {file && traccar && <>
        <TraccarSetup simulation={!!demo} id={file.device+"."+file.password} copy={copy}/>
        <button onClick={()=>{save(undefined);notify(demo?"送信を開始し、接続状況を更新してください。":"試合中に送信を開始し、接続状況を更新してください。");}}>設定を完了</button>
      </>}
      {file && !traccar && <button className="primary" onClick={()=>{download(file);save(undefined);notify("取込後はファイルを削除してください。");}}>本人専用設定を保存（.otrc）</button>}
      {room.joined && <>
        {enabled && <button disabled={busy} onClick={()=>{if(confirm("位置送信の同意を撤回し、最新位置を削除しますか？"))void request("withdraw");}}>撤回・最新位置を削除</button>}
        {room.phase!=="ended" && <>
          <h3>{room.event?"第1回の端末設定":"このテストの端末設定"}</h3>
          {room.event && <p>位置共有は任意です。同意して端末を登録すると、試合中に参加者の位置アイコンを閲覧できます。試合中の詳細な軌跡を手動削除まで保存し、結果公開後に当日の参加者全員と共有します。撤回は今後の送信を停止します。保存済み履歴の削除は運営へ。</p>}
          {demo ? <p>発行から2時間、画面を閉じても最新位置・精度・電池・測位時刻・受信時刻を保存します。運営本人だけが確認でき、共有デモには保存しません。終了時は送信を止め、撤回して削除してください。期限後は順次削除します。</p> :
          <p>進行中の最新位置・精度・電池・測位時刻・受信時刻を保存します。運営は接続状態を確認できます。{room.share?"運営と自チーム、鬼同士には詳細位置を、それ以外には通常は概略範囲を地図で共有します。更新間隔ごとに直近の測位点を保存します。ペアが離れ続けると位置の公開精度が上がります。":"位置の地図共有はありません。"}端末設定と最新位置は発行から30日で失効し、順次削除します。撤回時は即時削除します。</p>}
          {room.event && <p><strong>LOG UPの締切時に未提出の場合、全チームに詳細位置を一時公開します。</strong>初期設定は10分間です。遅刻投稿後も続き、運営の救済で解除されます。低得点時はメッシュが細かくなります。開催ごとの条件は運営の案内を確認してください。</p>}
          {room.share && <p>鬼に公開する逃走者の通常の位置は「{modeNames[room.format??"mesh"]}」です。メッシュは一辺{room.fine??500}m〜2kmです。区や駅を判定できない場合もメッシュで示します。逃走ペアの離脱が続くと、他の逃走者にも一辺200m、鬼には最小{Math.min(200,room.fine??500)}mの区画で表示することがあります。</p>}
          <label>送信アプリ
            <select value={app} disabled={busy || !!file} onChange={e=>{selectApp(e.target.value);check(false);}}>
              <option value="owntracks">OwnTracks</option>
              <option value="traccar">Traccar Client</option>
            </select>
          </label>
          {traccar ? <p>Android・iPhoneのフォーム送信版向けです。精度「中」、間隔60秒、距離50mを目安に試してください。終了・撤回時は送信を停止し、別の送信先に変える前にデバイスIDを消去または変更してください。</p>
          : <p>設定は手動送信用です。自分の端末だけに取り込み、設定ファイルは共有せず削除してください。終了・撤回後はOwnTracksもQuietに戻してください。</p>}
          <label><input type="checkbox" checked={agree} onChange={e=>check(e.target.checked)}/> {room.share?"位置情報の保存・地図共有に同意する":"位置情報の取扱いに同意する"}</label>
          <button disabled={busy || !agree || !!file} className="primary" onClick={()=>{
            if(!enabled || confirm("現在の端末設定と最新位置を消去して再発行しますか？"))void request("issue");
          }}>{enabled?"本人用設定を再発行":"本人用設定を発行"}</button>
        </>}
      </>}
    </dialog>
  </>;
}
