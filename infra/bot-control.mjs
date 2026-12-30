import {setTimeout as sleep} from "node:timers/promises";
import {pathToFileURL} from "node:url";
export const image="asia-northeast1-docker.pkg.dev/yamanote-escape/discord-bot/bot@";
const endpoint="https://run.googleapis.com/v2/projects/yamanote-escape/locations/asia-northeast1/workerPools/discord-bot";
const count=w=>w.scaling?.manualInstanceCount??0;
const current=w=>w.template.containers[0].image;
function requireState(ok){if(!ok)throw new Error("対象、台数、配備状態またはダイジェストを確認してください");}

export async function operate(action,digest,api,pause=sleep){
  requireState(["deploy","start","stop","status","update"].includes(action));
  if(action==="update"){
    requireState(/^sha256:[a-f0-9]{64}$/.test(digest));
    const before=await operate("status",undefined,api,pause);
    requireState(!before.reconciling&&before.condition==="CONDITION_SUCCEEDED"&&[0,1].includes(before.instances));
    if(before.instances===1)await operate("stop",undefined,api,pause);
    try{
      await operate("deploy",digest,api,pause);
    }catch(error){
      if(before.instances===1){
        try{await operate("start",undefined,api,pause);}catch{throw new Error("配備とBotの再起動に失敗しました。Worker Poolの状態を確認してください。");}
      }
      throw error;
    }
    return before.instances===1?operate("start",undefined,api,pause):operate("status",undefined,api,pause);
  }
  let w=await api(endpoint);
  const desired=action==="start"?1:action==="stop"?0:count(w);
  if(action!=="status"){
    requireState(!w.reconciling&&w.etag&&[0,1].includes(count(w))&&
      (!w.scaling?.scalingMode||w.scaling.scalingMode==="MANUAL"));
    const body={etag:w.etag};
    let mask="scaling.scalingMode,scaling.manualInstanceCount";
    if(action==="deploy"){
      // 停止中だけ差し替える。起動中の二重接続と意図しない再起動を防ぐ。
      requireState(count(w)===0&&/^sha256:[a-f0-9]{64}$/.test(digest)&&w.template.containers.length===1);
      mask="template.containers";
      body.template={containers:[{...w.template.containers[0],image:image+digest}]};
    }else body.scaling={scalingMode:"MANUAL",manualInstanceCount:desired};
    if(action==="deploy"?current(w)!==image+digest:desired!==count(w)){
      const old=w.generation;
      await api(endpoint+"?updateMask="+mask,body);
      for(let i=0;i<100;i++){
        await pause(4000);
        w=await api(endpoint);
        if(w.generation!==old&&!w.reconciling)break;
      }
      requireState(w.generation!==old);
    }
    requireState(!w.reconciling&&w.observedGeneration===w.generation&&
      w.terminalCondition?.state==="CONDITION_SUCCEEDED"&&count(w)===desired&&
      (action!=="deploy"||current(w)===image+digest));
  }
  return {instances:count(w),reconciling:!!w.reconciling,condition:w.terminalCondition?.state??"UNKNOWN",
    generation:w.generation,revision:w.latestReadyRevision?.split("/").at(-1)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const api=async(url,body)=>{
    const response=await fetch(url,{method:body?"PATCH":"GET",redirect:"error",signal:AbortSignal.timeout(20000),
      headers:{Authorization:"Bearer "+process.env.RUN_TOKEN,"Content-Type":"application/json"},
      body:body?JSON.stringify(body):undefined});
    if(!response.ok)throw new Error("Worker Pool API エラー "+response.status);
    return response.json();
  };
  console.log(await operate(process.env.OPERATION,process.env.DIGEST,api));
}
