import test from "node:test";
import assert from "node:assert/strict";
import {roomStore,Forbidden} from "../lib/rooms.js";
import {InvalidGame} from "../lib/game.js";

test("実GPSデモは運営本人専用で、再発行・撤回・遅延時に位置を残さない",async()=>{
  const docs=new Map();
  const run=roomStore({collection:name=>({doc:id=>({
    get:async()=>({data:()=>docs.get(id)}),
    set:async data=>{assert.equal(name,"owntracksTrials");docs.set(id,data);},
    delete:async()=>docs.delete(id),
  })})});
  const user={uid:"demo-a",operator:true};
  const health={demoGps:true,command:"health",share:true};
  const issue={demoGps:true,command:"issue",consent:true};
  await assert.rejects(run({...user,operator:false},issue),Forbidden);
  await assert.rejects(run(user,{...issue,consent:false}),InvalidGame);
  const {device}=await run(user,issue);
  const data=docs.get(device);
  assert.equal(data.end-data.start,7200);
  const now=Math.floor(Date.now()/1000);
  data.latest={longitude:0.01,latitude:0.02,measuredAt:now,receivedAt:now,accuracy:12,battery:77};
  const result=await run(user,health);
  assert.deepEqual(result.point,[0.01,0.02]);
  assert.equal(result.rows[0].battery,77);
  assert.equal((await run(user,{...health,share:false})).point,null);
  assert.equal((await run({...user,uid:"demo-b"},{...health,id:device})).point,null);
  data.latest.measuredAt-=181;
  assert.equal((await run(user,health)).point,null);
  await run(user,issue);
  assert.notEqual(data.hash,docs.get(device).hash);
  assert.equal(docs.get(device).latest,undefined);
  await run(user,{demoGps:true,command:"withdraw"});
  assert.equal(docs.size,0);
});
