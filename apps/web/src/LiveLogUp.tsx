import {logUpPhotoBytes,logUpPhotoDimension} from "../../../functions/src/log-up-photo";
import {useEffect,useEffectEvent,useRef,useState} from "react";
import {LogUpMap} from "./LogUpMap";
import {roster} from "./session";
import {LogUpBlank,LogUpCaptureScreen,LogUpCountdown,LogUpPair,LogUpPhotoTile,LogUpShutter,logUpCameraDelay,logUpRearSettleTime} from "./LogUpMedia";

export type LogUpTask = {
  action:"log_up"; command:"list"|"photo"|"submit"|"open"|"rescue"; round?:string;team?:string;
  photos?:string[];location?:ShotLocation|null;
};
export type ShotLocation = {latitude:number;longitude:number;accuracy:number;capturedAt:number};
type Post = {rescued?:boolean;canRescue?:boolean;points?:number|null;team:string;name:string;location:ShotLocation|null;late?:boolean};
type Round = {required?:string[];submitted?:string[];id:string;hour:number;closesAt:number;canPost:boolean;posts:Post[]};
type LogUpTeam = {id:string;name:string};
export type LogUpFeed = {now?:number;configured:boolean;teams?:LogUpTeam[];rounds:Round[]};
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
  const {videoWidth:width,videoHeight:height}=video;
  if(!width || !height) throw new Error();
  const canvas=document.createElement("canvas");
  const ratio=Math.min(1,logUpPhotoDimension/Math.max(width,height));
  const prefix="data:image/jpeg;base64,";
  const maxLength=prefix.length+4*Math.ceil(logUpPhotoBytes/3);
  const ctx=canvas.getContext("2d");
  if(!ctx) throw new Error();
  for(const scale of [1,.82,.67,.55]){
    canvas.width=Math.max(1,Math.round(width*ratio*scale));
    canvas.height=Math.max(1,Math.round(height*ratio*scale));
    ctx.imageSmoothingQuality="high";
    ctx.drawImage(video,0,0,canvas.width,canvas.height);
    for(const quality of [.9,.83,.76,.69]){
      const image=canvas.toDataURL("image/jpeg",quality);
      if(image.startsWith(prefix) && image.length<=maxLength) return image;
    }
  }
  throw new Error();
}

// サーバーの受付期限（撮影から30秒）まで通信に5秒を残す。
const missionSendSeconds=25;

export function LogUpCamera({close,submit,seconds,available,late=false,mission,practice=false}:{
  close:()=>void;submit:(photos:string[],position:ShotLocation|null,capturedAt:number)=>Promise<void>;
  seconds?:number;available:boolean;late?:boolean;mission?:{name:string;line:string};practice?:boolean;
}){
  const [photos,setPhotos]=useState<string[]>([]);
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [attempt,retry]=useState(0);
  const video=useRef<HTMLVideoElement>(null);
  const position=useRef<Promise<ShotLocation|null>>(Promise.resolve(null));
  const step=photos.length;
  const shotTime=useRef(0);
  const [remaining,setRemaining]=useState(missionSendSeconds);
  const sending=useRef(false);
  const secondsLeft=()=>Math.max(0,missionSendSeconds-Math.floor((Date.now()-shotTime.current)/1000));
  const mounted=useRef(false);
  useEffect(()=>{
    mounted.current=true;
    return ()=>{mounted.current=false;};
  },[]);
  useEffect(()=>{
    if(step>=2 || !available) return;
    const preview=video.current;
    if(!preview) return;
    let active=true;
    let stream:MediaStream|undefined;
    let timer:number|undefined;

    async function start(element:HTMLVideoElement){
      try {
        const devices=navigator.mediaDevices;
        if(!devices?.getUserMedia){
          setError("このブラウザではカメラを使えません。SafariまたはChromeで開いてください。");
          return;
        }
        const facingMode=step===0?"user":"environment";
        const resolution={width:{ideal:logUpPhotoDimension},height:{ideal:1440}};
        if(step===1 && devices.enumerateDevices){
          const cameras=await devices.enumerateDevices().catch(()=>[]);
          if(!active) return;
          const wide=cameras.find(camera=>camera.kind==="videoinput" && camera.deviceId
            && /ultra[\s-]?wide|超広角|超廣角|0[.,]5\s*[×x]/i.test(camera.label)
            && !/front|user|前面|内側|内蔵|インカメラ/i.test(camera.label));
          if(wide){
            // 広角を個別に公開する端末では、背面の広角レンズを直接指定する。
            stream=await devices.getUserMedia({audio:false,video:{...resolution,deviceId:{exact:wide.deviceId}}}).catch(()=>undefined);
            if(stream?.getVideoTracks()[0]?.getSettings().facingMode==="user"){
              stream.getTracks().forEach(track=>track.stop());
              stream=undefined;
            }
          }
        }
        if(!active){stream?.getTracks().forEach(track=>track.stop());return;}
        if(!stream){
          try {
            stream=await devices.getUserMedia({audio:false,video:{...resolution,facingMode:{exact:facingMode}}});
          } catch(reason) {
            if(!active) return;
            if(!(reason instanceof DOMException) || !["OverconstrainedError","NotFoundError"].includes(reason.name)) throw reason;
            stream=await devices.getUserMedia({audio:false,video:{...resolution,facingMode:{ideal:facingMode}}});
          }
        }
        if(!active){stream.getTracks().forEach(track=>track.stop());return;}
        if(step===1){
          // 複数の背面レンズを一つのデバイスとして公開する端末では、最も広い画角を選ぶ。
          const track=stream.getVideoTracks()[0];
          const zoom=(track?.getCapabilities?.() as (MediaTrackCapabilities & {zoom?:{min:number}})|undefined)?.zoom?.min;
          if(zoom!==undefined) await track.applyConstraints({advanced:[{zoom} as MediaTrackConstraintSet]}).catch(()=>{});
          if(!active) return;
        }
        element.srcObject=stream;
        await element.play();
      } catch(reason) {
        if(!active) return;
        stream?.getTracks().forEach(track=>track.stop());
        const denied=reason instanceof DOMException && reason.name==="NotAllowedError";
        setError(denied?"カメラを許可してから再試行してください。":"カメラを起動できませんでした。");
        return;
      }
      if(!active) return;
      if(step===0){setReady(true);return;}
      // 背面映像が流れ始めてから、露出・ピントが落ち着く時間を取る。
      timer=window.setTimeout(()=>{
        if(!active) return;
        try {
          const photo=encode(element);
          // 投稿と表示は既存の外カメラ・内カメラの並びに合わせる。
          setPhotos(([inner])=>[photo,inner]);
        } catch {
          stream?.getTracks().forEach(track=>track.stop());
          setError("外カメラの写真を作成できませんでした。");
        }
      },logUpRearSettleTime);
    }

    if(step===1) timer=window.setTimeout(()=>void start(preview),logUpCameraDelay);
    if(step===0) void start(preview);
    return ()=>{
      window.clearTimeout(timer);
      active=false;
      stream?.getTracks().forEach(track=>track.stop());
      preview.srcObject=null;
    };
  },[step,attempt,available]);

  function shoot(){
    if(!available || !ready || !video.current) return;
    try {
      const photo=encode(video.current);
      shotTime.current=Date.now();
      position.current=practice?Promise.resolve(null):locate();
      setReady(false);
      setError("");
      setPhotos([photo]);
    } catch {
      setError("写真を作成できませんでした。もう一度撮影してください。");
    }
  }

  function retake(){
    if(sending.current || (mission && step===2 && !secondsLeft()))return;
    setError("");
    setReady(false);
    setPhotos([]);
    setRemaining(missionSendSeconds);
    position.current=Promise.resolve(null);
    retry(value=>value+1);
  }

  async function post(){
    if(!available || busy || sending.current || step!==2) return;
    sending.current=true;
    setBusy(true);setError("");
    try {
      const capturedLocation=await position.current;
      if(mounted.current) await submit(photos.map(photo=>photo.split(",")[1]),capturedLocation,shotTime.current);
    } catch(e) {setError(message(e));}
    finally {sending.current=false;if(mounted.current) setBusy(false);}
  }

  const onDeadline=useEffectEvent(post);
  const reviewingMission=!!mission && step===2;
  useEffect(()=>{
    if(!reviewingMission)return;
    let timer:number;
    function tick(){
      const left=secondsLeft();
      setRemaining(left);
      if(left===0){void onDeadline();return;}
      timer=window.setTimeout(tick,Math.min(500,Math.max(1,shotTime.current+missionSendSeconds*1000-Date.now())));
    }
    tick();
    return ()=>window.clearTimeout(timer);
  },[reviewingMission]);
  const expired=reviewingMission && remaining===0;

  return <LogUpCaptureScreen title={mission?.name??(step===2?"投稿内容を確認":"LOG UP")} review={step===2}
    seconds={seconds} late={late} busy={busy} close={close} controls={<>
      {!practice && step===0 && <p className="visit-consent">写真と撮影地点は手動削除まで保存し、結果公開後も参加者全員に共有します。</p>}
      {mission && step===0 && <p className="visit-consent">{mission.line}を外カメラに収めてください。<br/>{practice?"内・外の順に撮影し、時間切れで自動達成します。写真はデモ中の端末内だけに残ります。":"内・外の順に撮影し、撮影から"+missionSendSeconds+"秒後に自動送信します。送信すると2枚と時刻・正確な位置を鬼を含む全員に公開します。測位不良時は運営の承認後に公開します。"}</p>}
      {mission && step===2 && <p className="visit-consent">
        {practice?"写真はこの端末のデモ内だけに記録します。":"写真2枚・撮影時刻・正確な位置を全員に公開します。"}
        <br/>{busy?"":(practice?"自動達成":"自動送信")+"まで "+remaining+" 秒"}
      </p>}
      {error && <p className="log-camera-error" role="alert">{error}</p>}
      {available && step<2 && <div className="log-capture-actions">
        {error && !ready ? <button className="call" onClick={retake}>{step===0?"再試行":"最初から撮り直す"}</button>
          : step===0 ? <LogUpShutter disabled={!ready} shoot={shoot}/> : <p role="status">外カメラで撮影中…</p>}
      </div>}
      {step===2 && <div className="log-review-actions">
        <button disabled={busy || !available || expired} onClick={retake}>撮り直す</button>
        <button className="call" disabled={busy || !available || expired} onClick={()=>void post()}>{busy?"送信中…":mission?(practice?"デモで達成":"2枚を送信"):late?"遅刻で投稿":"2枚を投稿"}</button>
      </div>}
      {!available && (seconds??0)>0 && <p>現在は投稿できません。</p>}
    </>}>
    {step===2 ? <PhotoPair photos={photos}/> : <>
      {available && <video key={step} className={step===0?"log-front-view":undefined} ref={video} autoPlay muted playsInline/>}
      {step===1 && <img className="log-captured-inset" src={photos[0]} alt="内カメラの写真"/>}
      {available && step===0 && !ready && !error && <span className="log-viewfinder-status" role="status">カメラ起動中…</span>}
    </>}
  </LogUpCaptureScreen>;
}

function message(error:unknown) {
  switch(error instanceof Error ? error.message : ""){
    case "log_up_closed": return "この回には投稿できません。最新の受付回と試合の進行状況を確認してください。";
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

function PhotoLocation({location,localMap}:{location:ShotLocation;localMap:boolean}){
  const [open,setOpen]=useState(false);
  return <details className="log-photo-location" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>撮影地点</summary>
    {open && <LogUpMap {...location} local={localMap}/>}
  </details>;
}

function Published({post,loadPhotos,localMap}:{post:Post;loadPhotos:()=>Promise<string[]>;localMap:boolean}){
  const [photos,setPhotos]=useState<string[]>([]);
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
    <h4><bdi>{post.name}</bdi>{post.late && <span className="log-late">{post.rescued?"救済":"遅刻"}</span>}{post.points===null?" 判定待ち":post.points!==undefined?" +"+post.points+"pt":""}</h4>
    {photos.length>0 ? <LogUpPhotoTile name={post.name} outer={<img src={photos[0]} alt="外カメラの写真"/>}
      inner={<img src={photos[1]} alt="内カメラの写真"/>}
      controls={post.location && <PhotoLocation location={post.location} localMap={localMap}/>}/> : <div ref={placeholder} className="log-photo-frame log-photo-placeholder">
      {error ? <div><p role="alert">{error}</p><button onClick={()=>{setError("");retry(n=>n+1);}}>再試行</button></div>
        : <span role="status">写真を読み込み中…</span>}
    </div>}
  </article>;
}

export function LiveLogUp({operator=false,running,version}:{version?:number;operator?:boolean;running:boolean}){
  const [feed,setFeed]=useState<LogUpFeed>();
  const [error,setError]=useState("");
  useEffect(()=>{
    let active=true;
    send({command:"list"}).then(data=>{if(active){setFeed(data);setError("");}})
      .catch(e=>{if(active)setError(message(e));});
    return ()=>{active=false;};
  },[version,running]);
  return <LogUpPanel feed={feed} running={running} initialError={error}
    refresh={async()=>setFeed(await send({command:"list"}))}
    rescue={operator?async(round,team)=>{await send({command:"rescue",round,team});}:undefined}
    openRound={operator?async()=>{await send({command:"open"});}:undefined}
    loadPhotos={async(round,team)=>(await send({command:"photo",round,team})).photos}
    submit={async(round,photos,location)=>{await send({command:"submit",round,photos,location});}}/>;
}

type PanelProps = {
  feed?:LogUpFeed;
  running:boolean;
  simulatedNow?:number;
  initialError?:string;
  localMap?:boolean;
  refresh?:()=>Promise<void>;
  rescue?:(round:string,team:string)=>Promise<void>;
  openRound?:()=>Promise<void>;
  loadPhotos:(round:string,team:string)=>Promise<string[]>;
  submit:(round:string,photos:string[],location:ShotLocation|null)=>Promise<void>;
};

export function LogUpPanel({feed,running,simulatedNow,initialError="",localMap=false,refresh,openRound,rescue,loadPhotos,submit}:PanelProps){
  const [camera,setCamera]=useState<string>();
  const [error,setError]=useState<string>();
  const [loading,setLoading]=useState(false);
  async function update(open=false){
    setLoading(true);setError("");
    try {
      if(open) await openRound?.();
      await refresh?.();
    } catch(e){setError(message(e));}
    finally {setLoading(false);}
  }
  const issue=error??initialError;
  const rounds=feed?.rounds??[];
  const latest=rounds[0];
  const closesAt=latest?.closesAt;
  const anchor=useRef({feed,at:performance.now()});
  if(feed!==anchor.current.feed)anchor.current={feed,at:performance.now()};
  const serverNow=()=>feed?.now===undefined?Date.now():feed.now+performance.now()-anchor.current.at;
  const [,tick]=useState<number>();
  useEffect(()=>{
    if(simulatedNow!==undefined || closesAt===undefined || closesAt<=serverNow()) return;
    const timer=window.setInterval(()=>{
      const remaining=Math.max(0,Math.ceil((closesAt-serverNow())/1000));
      tick(remaining);
      if(remaining===0) window.clearInterval(timer);
    },250);
    return ()=>window.clearInterval(timer);
  },[closesAt,simulatedNow,feed]);
  const now=simulatedNow??serverNow();
  const teams=feed?.teams??[...new Map(rounds.flatMap(round=>round.posts.map(post=>[
    post.team,{id:post.team,name:post.name},
  ] as const))).values()];
  return <section className="live-log-up">
    <header className="log-feed-heading">
      <h2>LOG UP</h2>
      {refresh && <button disabled={loading} onClick={()=>void update()}>更新</button>}
    </header>
    {openRound && running && <button className="call" disabled={loading || !feed?.configured}
      onClick={()=>void update(true)}>受付を開始（3分）</button>}
    {openRound && feed && !feed.configured && <p>写真と撮影地点の保存期間が未設定です。</p>}
    {issue && <p role="alert">{issue}</p>}
    {feed && !latest && <p>受付回はまだありません。</p>}
    {!feed && !issue && <p role="status">読込中…</p>}
    {rounds.map(round=>{
      const seconds=Math.max(0,Math.ceil((round.closesAt-now)/1000));
      const available=round.canPost && running && (seconds>0 || round.id===latest.id);
      const late=available && seconds===0;
      const posts=new Map(round.posts.map(post=>[post.team,post]));
      return <section key={round.id} className="log-round" aria-label={date.format(round.hour*3600000)+"回"}>
        <div className="log-round-heading">
          <h3>{date.format(round.hour*3600000)}回</h3>
          {(round.id===latest.id || seconds>0) && <LogUpCountdown seconds={seconds} late={late}/>}
        </div>
        {camera===round.id ? <LogUpCamera seconds={seconds} available={available} late={late} close={()=>setCamera(undefined)} submit={async (photos,location)=>{
          try {
            await submit(round.id,photos,location);
          } catch(e) {
            if(e instanceof Error && e.message==="log_up_closed") await update();
            throw e;
          }
          setCamera(undefined);
          await update();
        }}/> : available && <button className="call" onClick={()=>setCamera(round.id)}>{late?"遅刻で撮影する":"撮影する"}</button>}
        <div className="log-team-grid" data-many={teams.length>4}>{teams.map(team=>{
          const post=posts.get(team.id);
          return post ? <div key={team.id}><Published post={post} localMap={localMap} loadPhotos={()=>loadPhotos(round.id,team.id)}/>
            {running && rescue && post.canRescue && <button disabled={loading} onClick={async()=>{
              if(!window.confirm(team.name+" の遅刻を救済しますか？"))return;
              setLoading(true);
              try{await rescue(round.id,team.id);await update();}catch(e){setError(message(e));setLoading(false);}
            }}>遅刻を救済</button>}</div>
            : <article key={team.id}><h4><bdi>{team.name}</bdi></h4><LogUpBlank label={round.submitted?.includes(team.id)?"提出済み":round.required?round.required.includes(team.id)?"未提出":"任意":undefined}/></article>;
        })}</div>
      </section>;
    })}
  </section>;
}
