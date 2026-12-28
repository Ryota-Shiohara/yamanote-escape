import {useEffect,useRef,useState,type CSSProperties,type ReactNode} from "react";
import "./log-up.css";

export const logUpCameraDelay=500;

type PairProps={outer:ReactNode;inner:ReactNode;outerAspect?:number};

export function LogUpPair({outer,inner,outerAspect=4/5,initialInner=false}:PairProps&{initialInner?:boolean}){
  const [swapped,swap]=useState(false);
  const showInner=initialInner!==swapped;
  const [aspect,setAspect]=useState(outerAspect);
  const started=useRef(0);
  const timer=useRef<number>(undefined);
  useEffect(()=>()=>window.clearTimeout(timer.current),[]);

  function press(){
    window.clearTimeout(timer.current);
    started.current=performance.now();
    swap(true);
  }

  function release(){
    window.clearTimeout(timer.current);
    const remaining=Math.max(0,650-(performance.now()-started.current));
    if(remaining) timer.current=window.setTimeout(()=>swap(false),remaining);
    else swap(false);
  }

  function reset(){
    window.clearTimeout(timer.current);
    swap(false);
  }

  return <div className="log-photo-frame log-fitted-pair" style={{"--log-photo-aspect":aspect} as CSSProperties}>
    <div className="log-photo-main" onLoadCapture={event=>{
      if(!swapped && event.target instanceof HTMLImageElement && event.target.naturalHeight)
        setAspect(event.target.naturalWidth/event.target.naturalHeight);
    }}>{showInner?inner:outer}</div>
    <button type="button" className="log-photo-inset" aria-label="押して前後の写真を一時的に入れ替える"
      aria-pressed={swapped}
      onPointerDown={event=>{
        if(event.button!==0 || !event.isPrimary) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        press();
      }}
      onPointerUp={event=>{if(event.isPrimary && event.button===0) release();}}
      onPointerCancel={reset} onBlur={reset} onContextMenu={event=>event.preventDefault()}
      onKeyDown={event=>{
        if(event.key!==" " && event.key!=="Enter") return;
        event.preventDefault();
        if(!event.repeat) press();
      }}
      onKeyUp={event=>{
        if(event.key!==" " && event.key!=="Enter") return;
        event.preventDefault();
        release();
      }}
      onClick={event=>{if(event.detail===0){press();release();}}}>{showInner?outer:inner}</button>
  </div>;
}

export function LogUpPhotoTile({name,outer,inner,outerAspect}:PairProps&{name:string}){
  const [preview,showPreview]=useState<"outer"|"inner">();
  return <>
    <div className="log-photo-frame log-photo-tile">
      <button type="button" className="log-photo-main" aria-label={name+"の写真を拡大"}
        onClick={()=>showPreview("outer")}>{outer}</button>
      <button type="button" className="log-photo-inset" aria-label={name+"の内カメラの写真を拡大"}
        onClick={()=>showPreview("inner")}>{inner}</button>
    </div>
    {preview && <LogUpCaptureScreen title={name} review close={()=>showPreview(undefined)}>
      <LogUpPair outer={outer} inner={inner} outerAspect={outerAspect} initialInner={preview==="inner"}/>
    </LogUpCaptureScreen>}
  </>;
}

export function LogUpBlank(){
  return <div className="log-photo-frame log-photo-blank">未投稿</div>;
}

export function LogUpCountdown({seconds,late=false}:{seconds:number;late?:boolean}){
  const minutes=String(Math.floor(seconds/60)).padStart(2,"0");
  const remainder=String(seconds%60).padStart(2,"0");
  return seconds>0
    ? <span className="log-countdown" role="timer" aria-label="受付終了まで">{minutes}:{remainder}</span>
    : <span className={late?"log-late":"log-countdown"}>{late?"締切後・遅刻":"受付終了"}</span>;
}

export function LogUpCaptureScreen({review,title,seconds,late,busy=false,close,children,controls}:{
  review:boolean;title:string;seconds?:number;late?:boolean;busy?:boolean;close:()=>void;children:ReactNode;controls?:ReactNode;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const screen=dialog.current;
    if(!screen) return;
    screen.showModal();
    return ()=>screen.close();
  },[]);
  return <dialog ref={dialog} className={review?"log-camera log-camera-review":"log-camera"}
    aria-label={title} onCancel={event=>{event.preventDefault();if(!busy) close();}}>
    <div className="log-camera-header">
      <h3>{title}</h3>
      {seconds!==undefined && <LogUpCountdown seconds={seconds} late={late}/>}
      <button type="button" autoFocus disabled={busy} onClick={close}>閉じる</button>
    </div>
    <div className="log-camera-media">{children}</div>
    {controls && <div className="log-camera-controls">{controls}</div>}
  </dialog>;
}

export function LogUpShutter({shoot,disabled=false}:{shoot:()=>void;disabled?:boolean}){
  return <button type="button" className="log-shutter" aria-label="撮影" disabled={disabled} onClick={shoot}/>;
}
