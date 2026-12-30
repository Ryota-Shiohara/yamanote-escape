import test from "node:test";
import assert from "node:assert/strict";
import {operate,image} from "./bot-control.mjs";
const digest="sha256:"+"a".repeat(64);
function fixture(n=0){
  const w={generation:"1",observedGeneration:"1",etag:"fixture",scaling:{manualInstanceCount:n},
    terminalCondition:{state:"CONDITION_SUCCEEDED"},template:{containers:[{image:"old",env:[{name:"fixture"}]}]}};
  const calls=[];
  async function api(url,patch){
    if(patch){
      calls.push({url,patch});
      const generation=String(Number(w.generation)+1);
      Object.assign(w,patch,{generation,observedGeneration:generation});
    }
    return structuredClone(w);
  }
  return {calls,w,run:(op,d=digest)=>operate(op,d,api,async()=>{})};
}
test("停止中にだけイメージを更新し、環境と台数を保持",async()=>{
  const f=fixture();
  await f.run("deploy");
  assert.deepEqual(f.w.template.containers,[{image:image+digest,env:[{name:"fixture"}]}]);
  assert.equal(f.w.scaling.manualInstanceCount,0);
  assert.match(f.calls[0].url,/updateMask=template.containers$/);
  await assert.rejects(f.run("deploy","latest"));
  await assert.rejects(fixture(1).run("deploy"));
});
test("状態表示・同じ台数への変更は読取のみ。起動と停止は台数だけ変更",async()=>{
  const f=fixture();
  for(const op of ["status","stop","start","start","stop"])await f.run(op);
  assert.deepEqual(f.calls.map(c=>c.patch.scaling.manualInstanceCount),[1,0]);
  assert.ok(f.calls.every(c=>c.patch.etag==="fixture"&&!c.patch.template));
  await assert.rejects(f.run("delete"));
  f.w.reconciling=true;
  await assert.rejects(f.run("start"));
});
test("自動更新は稼働中だけ停止・再起動し、停止中は0台を維持",async()=>{
  const live=fixture(1),stopped=fixture(0);
  await live.run("update");
  assert.deepEqual(live.calls.map(c=>c.patch.scaling?.manualInstanceCount??"image"),[0,"image",1]);
  assert.equal(live.w.scaling.manualInstanceCount,1);
  await stopped.run("update");
  assert.deepEqual(stopped.calls.map(c=>c.patch.scaling?.manualInstanceCount??"image"),["image"]);
  assert.equal(stopped.w.scaling.manualInstanceCount,0);
});
test("配備失敗時は稼働していたBotの復旧を試み、失敗を返す",async()=>{
  const f=fixture(1),api=async(url,patch)=>{
    if(patch?.template)throw new Error("配備失敗");
    if(patch){f.calls.push(patch);Object.assign(f.w,patch,{generation:String(Number(f.w.generation)+1)});f.w.observedGeneration=f.w.generation;}
    return structuredClone(f.w);
  };
  await assert.rejects(operate("update",digest,api,async()=>{}),/配備失敗/);
  assert.deepEqual(f.calls.map(p=>p.scaling.manualInstanceCount),[0,1]);
  assert.equal(f.w.scaling.manualInstanceCount,1);
});
