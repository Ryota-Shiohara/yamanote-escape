import {useEffect,useEffectEvent,useRef,useState} from "react";
import {LogUpMap} from "./LogUpMap";
import {roster} from "./session";
import {LogUpPair,LogUpShutter,LogUpViewfinder} from "./LogUpMedia";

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
        setReady(false);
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
    <header className="log-camera-header">
      <h3>{step===0?"外カメラ":step===1?"内カメラ":"投稿内容を確認"}</h3>
      <button disabled={busy} onClick={close}>キャンセル</button>
    </header>
    {step<2 ? <>
      <LogUpViewfinder previous={step===1 && <img src={photos[0]} alt="外カメラの写真"/>}>
        <video key={step} ref={video} autoPlay muted playsInline onCanPlay={()=>setReady(true)}/>
        {!ready && !error && <span className="log-viewfinder-status" role="status">カメラ起動中…</span>}
      </LogUpViewfinder>
      {step===0 && <label className="log-consent">
        <input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>
        <span>撮影地点を保存する<small>開催中は自チームと運営のみ{shareAfterEnd && "・終了後は全チームに公開"}</small></span>
      </label>}
      {step===0 && <small className="log-shoot-note">立ち止まり、周囲の写り込みに注意してください。</small>}
      <div className="log-capture-actions">
        {step>0 && <button className="log-retake" onClick={()=>{setReady(false);setPhotos([]);}}>撮り直す</button>}
        {error && !ready ? <button className="call" onClick={()=>retry(n=>n+1)}>カメラを再試行</button>
          : <LogUpShutter disabled={!ready} shoot={shoot}/>}
      </div>
    </> : <>
      <PhotoPair photos={photos}/>
      <div className="log-review-actions">
        <button disabled={busy} onClick={()=>{setReady(false);setPhotos([]);}}>撮り直す</button>
        <button className="call" disabled={busy} onClick={async()=>{
          setBusy(true);setError("");
          try {
            const capturedLocation=await position.current;
            if(mounted.current) await submit(photos.map(photo=>photo.split(",")[1]),capturedLocation);
          }
          catch (e) {setError(message(e));}
          finally {setBusy(false);}
        }}>{busy?"送信中…":"2枚を投稿"}</button>
      </div>
    </>}
    {error && <p role="alert">{error}</p>}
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
  return <LogUpPair outer={<img src={photos[0]} alt="外カメラの写真"/>}
    inner={<img src={photos[1]} alt="内カメラの写真"/>}/>;
}

function Published({post,loadPhotos,localMap}:{post:Post;loadPhotos:()=>Promise<string[]>;localMap:boolean}){
  const [photos,setPhotos]=useState<string[]>([]);
  const [mapOpen,setMapOpen]=useState(false);
  const [error,setError]=useState("");
  const [attempt,retry]=useState(0);
  const placeholder=useRef<HTMLDivElement>(null);
  const fetchPhotos=useEffectEvent(()=>loadPhotos());
  useEffect(()=>{
    const target=placeholder.current;
    if(!target) return;
    let active=true;
    function load(){
      void fetchPhotos().then(images=>{
        if(active) setPhotos(images.map(photo=>"data:image/jpeg;base64,"+photo));
      }).catch(e=>{if(active) setError(message(e));});
    }
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting)){
        observer.disconnect();
        load();
      }
    },{rootMargin:"160px"});
    observer.observe(target);
    return ()=>{active=false;observer.disconnect();};
  },[attempt]);
  return <article>
    <h4><bdi>{post.name}</bdi></h4>
    {photos.length>0 ? <PhotoPair photos={photos}/> : <div ref={placeholder} className="log-photo-frame log-photo-placeholder">
      {error ? <div><p role="alert">{error}</p><button onClick={()=>{setError("");retry(n=>n+1);}}>再試行</button></div>
        : <span role="status">写真を読み込み中…</span>}
    </div>}
    {post.location && <details onToggle={e=>setMapOpen(e.currentTarget.open)}>
      <summary>撮影地点</summary>
      {mapOpen && <LogUpMap {...post.location} local={localMap}/>}
    </details>}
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
    <header className="log-feed-heading">
      <h2>LOG UP</h2>
      {refresh && <button disabled={loading} onClick={()=>void update()}>更新</button>}
    </header>
    {openRound && running && <button className="call" disabled={loading || !feed?.configured}
      onClick={()=>void update(true)}>受付を開始（3分）</button>}
    {openRound && feed && !feed.configured && <p>写真と撮影地点の保存期間が未設定です。</p>}
    {issue && <p role="alert">{issue}</p>}
    {feed && !round && <p>受付回はまだありません。</p>}
    {!feed && !issue && <p role="status">読込中…</p>}
    {round && feed && <>
      <div className="log-round-heading">
        <select aria-label="受付回" value={round.id} onChange={e=>{select(e.target.value);setCamera(undefined);}}>
          {feed.rounds.map(row=><option key={row.id} value={row.id}>{date.format(row.hour*3600000)}回</option>)}
        </select>
        <small>締切 {new Intl.DateTimeFormat("ja-JP",{timeZone:"Asia/Tokyo",hour:"2-digit",minute:"2-digit",second:"2-digit"}).format(round.closesAt)}</small>
      </div>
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
