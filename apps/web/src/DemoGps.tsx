import {useEffect,useState} from "react";
import type {Marker} from "../../../functions/src/visibility";
import {Devices,type Row} from "./Devices";
import {roster} from "./session";

// 実測値は表示中だけ保持し、仮想時計や共有スナップショットには入れない。
export function useDemoGps() {
  const [real,setReal]=useState(false);
  const [locations,draw]=useState<Marker[]>([]);
  const [status,setStatus]=useState("受信確認中");
  const [reading,report]=useState<{rows:Row[];now:number}>();
  const [revision,refresh]=useState(0);
  function clear(){
    report(undefined);draw([]);setStatus("受信確認中");refresh(n=>n+1);
  }
  useEffect(()=>{
    if(!real)return;
    const controller=new AbortController();
    let timer:number;
    async function poll(){
      try {
        const data=await roster({action:"room",command:"health",demoGps:true,share:true},
          AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]));
        if(controller.signal.aborted)return;
        report({rows:data.rows,now:data.now/1000});
        const row=data.rows[0];
        draw(data.point?[{team:-1,label:"自分",hunter:false,area:"詳細",radius:0,
          measuredAt:row.measuredAt,point:data.point}]:[]);
        setStatus(data.point?"受信あり":!row.enabled?"未設定・失効":row.measuredAt?"測位遅延":"未受信");
      } catch {
        if(controller.signal.aborted)return;
        report(undefined);draw([]);setStatus("通信エラー");
      }
      timer=window.setTimeout(poll,15000);
    }
    void poll();
    return ()=>{controller.abort();clearTimeout(timer);};
  },[real,revision]);
  const button=<Devices room={{id:"",round:"",joined:true,phase:"demo"}} clear={clear}
    demo={{real,status,reading,toggle:value=>{clear();setReal(value);}}}/>;
  return {real,locations,button};
}
