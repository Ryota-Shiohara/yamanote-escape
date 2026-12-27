import read from "jsqr";
import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";

export function Capture({code,send,close}:{code:string|null;send:(value:string)=>void;close:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const camera=useRef<HTMLVideoElement>(null);
  const [error,show]=useState("");
  useEffect(()=>{
    dialog.current?.showModal();
    if (code) return;
    let cancelled=false, timer=0, stream:MediaStream|undefined;
    function stop() { stream?.getTracks().forEach(track=>track.stop()); }
    async function scan() {
      if (cancelled) return;
      stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"environment"},audio:false});
      if (cancelled) return stop();
      const video=camera.current!;
      video.srcObject=stream;
      await video.play();
      const canvas=document.createElement("canvas");
      const ctx=canvas.getContext("2d",{willReadFrequently:true})!;
      function frame() {
        if (cancelled) return;
        if (video.readyState>=2 && video.videoWidth) {
          const size=Math.min(video.videoWidth,video.videoHeight);
          canvas.width=canvas.height=Math.min(640,size);
          ctx.drawImage(video,(video.videoWidth-size)/2,(video.videoHeight-size)/2,size,size,0,0,canvas.width,canvas.height);
          const image=ctx.getImageData(0,0,canvas.width,canvas.height);
          const qr=read(image.data,image.width,image.height,{inversionAttempts:"dontInvert"});
          if (qr) {
            if (/^YE1:[a-f0-9]{32}$/.test(qr.data)) {
              stop();
              send(qr.data.slice(4));
              return;
            }
            show("捕獲用のQRを読み取ってください。");
          }
        }
        timer=window.setTimeout(frame,200);
      }
      frame();
    }
    scan().catch(()=>{stop();if(!cancelled)show("カメラを起動できません。権限を確認するか、運営に登録を依頼してください。");});
    function hide(){ if(document.hidden) close(); }
    document.addEventListener("visibilitychange",hide);
    return ()=>{cancelled=true;stop();window.clearTimeout(timer);document.removeEventListener("visibilitychange",hide);};
  },[code]);
  return <dialog className="catch-dialog" ref={dialog} onCancel={close} aria-label="捕獲">
    <h2>{code?"捕獲用QRを提示":"逃走者のQRを読み取る"}</h2>
    <p>安全な場所で立ち止まって操作してください。</p>
    {code?<QRCodeSVG value={"YE1:"+code} size={240} marginSize={4}/>:<video ref={camera} playsInline muted/>}
    <p>{code?"鬼にだけ見せてください。画像の共有は禁止です。":"読み取るとすぐにペアを捕獲します。映像は送信しません。"}</p>
    {error && <p role="alert">{error}</p>}
    <button onClick={close}>閉じる</button>
  </dialog>;
}
