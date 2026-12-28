import {useEffect,useRef,useState,type ReactNode} from "react";
import "./log-up.css";

export const logUpCameraDelay=500;

export function LogUpPair({outer,inner}:{outer:ReactNode;inner:ReactNode}){
  const [swapped,swap]=useState(false);
  return <div className="log-photo-frame">
    <div className="log-photo-main">{swapped?inner:outer}</div>
    <button type="button" className="log-photo-inset" aria-label={swapped?"外カメラの写真を拡大":"内カメラの写真を拡大"}
      onClick={()=>swap(value=>!value)}>{swapped?outer:inner}</button>
  </div>;
}

export function LogUpCountdown({seconds}:{seconds:number}){
  const minutes=String(Math.floor(seconds/60)).padStart(2,"0");
  const remainder=String(seconds%60).padStart(2,"0");
  return seconds>0
    ? <span className="log-countdown" role="timer" aria-label="受付終了まで">{minutes}:{remainder}</span>
    : <span className="log-countdown">受付終了</span>;
}

export function LogUpCaptureScreen({review,title,seconds,busy=false,close,children,controls}:{
  review:boolean;title:string;seconds?:number;busy?:boolean;close:()=>void;children:ReactNode;controls:ReactNode;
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
      {seconds!==undefined && <LogUpCountdown seconds={seconds}/>}
      <button type="button" autoFocus disabled={busy} onClick={close}>閉じる</button>
    </div>
    <div className="log-camera-media">{children}</div>
    <div className="log-camera-controls">{controls}</div>
  </dialog>;
}

export function LogUpShutter({shoot,disabled=false}:{shoot:()=>void;disabled?:boolean}){
  return <button type="button" className="log-shutter" aria-label="撮影" disabled={disabled} onClick={shoot}/>;
}
