import {useEffect,useRef,useState} from "react";
import {LogUpMap} from "./LogUpMap";
import {roster} from "./session";
import "./log-up.css";

export type LogUpTask = {
  action:"log_up"; command:"list"|"photo"|"submit"|"open"; round?:string;team?:string;
  photos?:string[];location?:ShotLocation|null;
};
export type ShotLocation = {latitude:number;longitude:number;accuracy:number;capturedAt:number};
type Post = {team:string;name:string;location:ShotLocation|null};
type Round = {id:string;hour:number;closesAt:number;canPost:boolean;posts:Post[]};
export type LogUpFeed = {configured:boolean;rounds:Round[];shareAfterEnd:boolean};
const send = (task:Omit<LogUpTask,"action">) =>
  roster({action:"log_up",...task},AbortSignal.timeout(15000));
const date = new Intl.DateTimeFormat("ja-JP",{timeZone:"Asia/Tokyo",month:"numeric",day:"numeric",hour:"numeric"});

function locate(): Promise<ShotLocation|null> {
  return new Promise(resolve=>{
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(({coords,timestamp})=>resolve({
      latitude:coords.latitude,longitude:coords.longitude,accuracy:coords.accuracy,capturedAt:timestamp,
    }),()=>resolve(null),{timeout:5000,maximumAge:0,enableHighAccuracy:true});
  });
}

function encode(video:HTMLVideoElement) {
  if (!video.videoWidth || !video.videoHeight) throw new Error();
  const canvas=document.createElement("canvas");
  const ratio=Math.min(1,1280/Math.max(video.videoWidth,video.videoHeight));
  canvas.width=Math.round(video.videoWidth*ratio);
  canvas.height=Math.round(video.videoHeight*ratio);
  const ctx=canvas.getContext("2d");
  if(!ctx) throw new Error();
  ctx.drawImage(video,0,0,canvas.width,canvas.height);
  for(const quality of [.82,.65,.48,.3,.16]){
    const image=canvas.toDataURL("image/jpeg",quality);
    if(image.startsWith("data:image/jpeg;base64,") && image.length<=320023) return image;
  }
  throw new Error();
}

function LogUpCamera({close,submit,shareAfterEnd=false}:{shareAfterEnd?:boolean;close:()=>void;submit:(photos:string[],position:ShotLocation|null)=>Promise<void>}){
  const [photos,setPhotos]=useState<string[]>([]);
  const [consent,setConsent]=useState(false);
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [attempt,retry]=useState(0);
  const video=useRef<HTMLVideoElement>(null);
  const stream=useRef<MediaStream|null>(null);
  const position=useRef<Promise<ShotLocation|null>>(Promise.resolve(null));
  const step=photos.length;
  const mounted=useRef(false);
  useEffect(()=>{
    mounted.current=true;
    return ()=>{mounted.current=false;};
  },[]);
  useEffect(()=>{
    if(step>=2) return;
    let active=true;
    setReady(false);
    setError("");
    async function start(){
      try {
        if(!navigator.mediaDevices?.getUserMedia) {
          setError("このブラウザではカメラを使えません。SafariまたはChromeでアプリを直接開いてください。");
          return;
        }
        const facingMode=step===0?"environment":"user";
        const devices=navigator.mediaDevices;
        let next:MediaStream;
        try {
          next=await devices.getUserMedia({audio:false,video:{facingMode:{exact:facingMode}}});
        } catch (reason) {
          if(!active) return;
          if(!(reason instanceof DOMException) || !["OverconstrainedError","NotFoundError"].includes(reason.name)) throw reason;
          next=await devices.getUserMedia({audio:false,video:{facingMode:{ideal:facingMode}}});
        }
        if(!active || !video.current){next.getTracks().forEach(track=>track.stop());return;}
        stream.current=next;
        video.current.srcObject=next;
        await video.current.play();
      } catch (reason) {
        if(!active) return;
        const denied=reason instanceof DOMException && reason.name==="NotAllowedError";
        setError(denied
          ?"カメラを許可してから再試行してください。アプリ内ブラウザで開いている場合はSafariまたはChromeで開いてください。"
          :"カメラを起動できませんでした。他のアプリでカメラを使用中なら閉じて、再試行してください。");
      }
    }
    void start();
    return ()=>{
      active=false;
      stream.current?.getTracks().forEach(track=>track.stop());
      stream.current=null;
    };
  },[step,attempt]);
  function shoot(){
    if(!video.current) return;
    try {
      const photo=encode(video.current);
      if(step===0) position.current=consent?locate():Promise.resolve(null);
      setError("");
      setReady(false);
      setPhotos([...photos,photo]);
    } catch {setError("写真を作成できませんでした。もう一度撮影してください。");}
  }
  return <section className="log-camera">
    <h3>{step===0?"外カメラで撮影":step===1?"内カメラで撮影":"投稿内容を確認"}</h3>
    <p>安全に立ち止まれる場所で、周囲の人が写り込まないように撮影してください。</p>
    {step===0 && <label className="log-consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>
      {`撮影地点を保存する（開催中は自チームと運営${shareAfterEnd?"。終了後は全チームが閲覧できます":"が閲覧できます"}）`}
    </label>}
    {step<2 ? <>
      <video key={step} ref={video} autoPlay muted playsInline onCanPlay={()=>setReady(true)}/>
      <button className="call" disabled={!ready || !!error} onClick={shoot}>{!ready && !error?"カメラ起動中…":"撮影"}</button>
      {error && <button onClick={()=>retry(n=>n+1)}>カメラを再試行</button>}
    </> : <>
      <PhotoPair photos={photos}/>
      <button className="call" disabled={busy} onClick={async()=>{
        setBusy(true);setError("");
        try {
          const capturedLocation=await position.current;
          if(mounted.current) await submit(photos.map(photo=>photo.split(",")[1]),capturedLocation);
        }
        catch (e) {setError(message(e));}
        finally {setBusy(false);}
      }}>{busy?"送信中…":"2枚を投稿"}</button>
    </>}
    {step>0 && <button disabled={busy} onClick={()=>{setError("");setReady(false);setPhotos([]);}}>撮り直す</button>}
    {error && <p role="alert">{error}</p>}
    <button disabled={busy} onClick={close}>キャンセル</button>
  </section>;
}

function message(error:unknown) {
  switch(error instanceof Error ? error.message : ""){
    case "log_up_closed": return "受付時間外か、一時停止中です。";
    case "already_posted": return "この回はチームの投稿がすでにあります。";
    case "round_exists": return "この時間回はすでに作成されています。";
    case "photo_expired": return "写真の閲覧期限が過ぎました。";
    default: return "通信または処理に失敗しました。接続を確認してください。";
  }
}

function PhotoPair({photos}:{photos:string[]}){
  return <div className="pair-shots">{photos.map((photo,i)=><img key={i} src={photo} alt={i===0?"外カメラの写真":"内カメラの写真"}/>)}</div>;
}

function Published({post,loadPhotos,localMap}:{post:Post;loadPhotos:()=>Promise<string[]>;localMap:boolean}){
  const [photos,setPhotos]=useState<string[]>([]);
  const [mapOpen,setMapOpen]=useState(false);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  return <article>
    <h4>{post.name}</h4>
    {photos.length>0 ? <PhotoPair photos={photos}/> : <button disabled={loading} onClick={async()=>{
      setLoading(true);setError("");
      try {
        const images=await loadPhotos();
        setPhotos(images.map(photo=>"data:image/jpeg;base64,"+photo));
      } catch(e){setError(message(e));}
      finally {setLoading(false);}
    }}>{loading?"読込中…":"写真を見る"}</button>}
    {post.location && <details onToggle={e=>setMapOpen(e.currentTarget.open)}><summary>撮影地点</summary><p>
      {post.location.latitude.toFixed(5)}, {post.location.longitude.toFixed(5)}（精度 ±{Math.round(post.location.accuracy)}m）
    </p>{mapOpen && <LogUpMap {...post.location} local={localMap}/>}</details>}
    {error && <p role="alert">{error}</p>}
  </article>;
}

export function LiveLogUp({operator=false,running}:{operator?:boolean;running:boolean}){
  const [feed,setFeed]=useState<LogUpFeed>();
  const [error,setError]=useState("");
  useEffect(()=>{
    let active=true;
    send({command:"list"}).then(data=>{if(active)setFeed(data);})
      .catch(e=>{if(active)setError(message(e));});
    return ()=>{active=false;};
  },[]);
  return <LogUpPanel feed={feed} running={running} initialError={error}
    refresh={async()=>setFeed(await send({command:"list"}))}
    openRound={operator?async()=>{await send({command:"open"});}:undefined}
    loadPhotos={async(round,team)=>(await send({command:"photo",round,team})).photos}
    submit={async(round,photos,location)=>{await send({command:"submit",round,photos,location});}}/>;
}

type PanelProps = {
  feed?:LogUpFeed;
  running:boolean;
  initialError?:string;
  localMap?:boolean;
  refresh?:()=>Promise<void>;
  openRound?:()=>Promise<void>;
  loadPhotos:(round:string,team:string)=>Promise<string[]>;
  submit:(round:string,photos:string[],location:ShotLocation|null)=>Promise<void>;
};

export function LogUpPanel({feed,running,initialError="",localMap=false,refresh,openRound,loadPhotos,submit}:PanelProps){
  const [camera,setCamera]=useState<string>();
  const [error,setError]=useState<string>();
  const [loading,setLoading]=useState(false);
  const [selected,select]=useState<string>();
  async function update(open=false){
    setLoading(true);setError("");
    try {
      if(open){
        await openRound?.();
        select(undefined);
      }
      await refresh?.();
    } catch(e){setError(message(e));}
    finally {setLoading(false);}
  }
  const issue=error??initialError;
  const round=feed?.rounds.find(row=>row.id===selected) ?? feed?.rounds[0];
  return <section className="live-log-up">
    <h2>LOG UP</h2>
    {(refresh || (openRound && running)) && <div className="actions-row">
      {refresh && <button disabled={loading} onClick={()=>void update()}>更新</button>}
      {openRound && running && <button className="call" disabled={loading || !feed?.configured}
        onClick={()=>void update(true)}>受付を開始（3分）</button>}
    </div>}
    {openRound && feed && !feed.configured && <p>イベントの写真・撮影地点の保存日数を設定すると、受付を開始できます。</p>}
    {issue && <p role="alert">{issue}</p>}
    {feed && !round && <p>受付回はまだありません。</p>}
    {!feed && !issue && <p role="status">読込中…</p>}
    {round && feed && <>
      <label>受付回 <select value={round.id} onChange={e=>{select(e.target.value);setCamera(undefined);}}>
        {feed.rounds.map(row=><option key={row.id} value={row.id}>{date.format(row.hour*3600000)}回</option>)}
      </select></label>
      <p>受付締切 {new Intl.DateTimeFormat("ja-JP",{timeZone:"Asia/Tokyo",hour:"2-digit",minute:"2-digit",second:"2-digit"}).format(round.closesAt)}</p>
      {camera===round.id ? <LogUpCamera shareAfterEnd={feed.shareAfterEnd} close={()=>setCamera(undefined)} submit={async (photos,location)=>{
        await submit(round.id,photos,location);
        setCamera(undefined);
        await update();
      }}/> : round.canPost && running && <button className="call" onClick={()=>setCamera(round.id)}>撮影する</button>}
      {!round.posts.length && <p>この回の投稿はまだありません。</p>}
      {round.posts.map(post=><Published key={round.id+":"+post.team} post={post} localMap={localMap} loadPhotos={()=>loadPhotos(round.id,post.team)}/>)}
    </>}
  </section>;
}
