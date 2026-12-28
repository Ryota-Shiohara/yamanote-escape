import {useState,type ReactNode} from "react";
import "./log-up.css";

export function LogUpPair({outer,inner}:{outer:ReactNode;inner:ReactNode}){
  const [swapped,swap]=useState(false);
  return <div className="log-photo-frame">
    <div className="log-photo-main">{swapped?inner:outer}</div>
    <button type="button" className="log-photo-inset" aria-label={swapped?"外カメラの写真を拡大":"内カメラの写真を拡大"}
      onClick={()=>swap(value=>!value)}>{swapped?outer:inner}</button>
  </div>;
}

export function LogUpViewfinder({children,previous}:{children:ReactNode;previous?:ReactNode}){
  return <div className="log-photo-frame log-viewfinder">
    <div className="log-photo-main">{children}</div>
    {previous && <div className="log-photo-inset">{previous}</div>}
  </div>;
}

export function LogUpShutter({shoot,disabled=false}:{shoot:()=>void;disabled?:boolean}){
  return <button type="button" className="log-shutter" aria-label="撮影" disabled={disabled} onClick={shoot}/>;
}
