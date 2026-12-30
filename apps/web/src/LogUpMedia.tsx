import {useEffect,useRef,useState,type CSSProperties,type ReactNode} from "react";
import "./log-up.css";

export const logUpCameraDelay=500;
export const logUpRearSettleTime=1500;

type PairProps={outer:ReactNode;inner:ReactNode;outerAspect?:number};

export function LogUpPair({outer,inner,outerAspect=4/5,initialInner=false}:PairProps&{initialInner?:boolean}){
  const [swapped,swap]=useState(false);
  const showInner=initialInner!==swapped;
  const [outerRatio,setOuterRatio]=useState(outerAspect);
  const [innerRatio,setInnerRatio]=useState(outerAspect);

  return <div className="log-photo-frame log-fitted-pair"
    style={{"--log-photo-aspect":showInner?innerRatio:outerRatio} as CSSProperties}
    onLoadCapture={event=>{
      const image=event.target;
      if(!(image instanceof HTMLImageElement) || !image.naturalHeight) return;
      const inset=!!image.closest(".log-photo-inset");
      const setRatio=inset===showInner?setOuterRatio:setInnerRatio;
      setRatio(image.naturalWidth/image.naturalHeight);
    }}>
    <div className="log-photo-main">{showInner?inner:outer}</div>
    <button type="button" className="log-photo-inset" aria-label="前後の写真を入れ替える"
      aria-pressed={swapped} onClick={()=>swap(value=>!value)}>{showInner?outer:inner}</button>
  </div>;
}

export function LogUpPhotoTile({name,outer,inner,outerAspect,controls}:PairProps&{name:string;controls?:ReactNode}){
  const [preview,showPreview]=useState<"outer"|"inner">();
  return <>
    <div className="log-photo-frame log-photo-tile">
      <button type="button" className="log-photo-main" aria-label={name+"の写真を拡大"}
        onClick={()=>showPreview("outer")}>{outer}</button>
      <button type="button" className="log-photo-inset" aria-label={name+"の内カメラの写真を拡大"}
        onClick={()=>showPreview("inner")}>{inner}</button>
    </div>
    {preview && <LogUpCaptureScreen title={name} review controls={controls} close={()=>showPreview(undefined)}>
      <LogUpPair outer={outer} inner={inner} outerAspect={outerAspect} initialInner={preview==="inner"}/>
    </LogUpCaptureScreen>}
  </>;
}

export function LogUpBlank({label="未投稿"}:{label?:string}){
  return <div className="log-photo-frame log-photo-blank">{label}</div>;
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
