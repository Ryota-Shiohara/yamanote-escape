import assert from "node:assert/strict";
import {initializeApp} from "firebase-admin/app";
import {getFirestore} from "firebase-admin/firestore";
import {autoOpen,logUpStore} from "../lib/log-up.js";
import {rules,settle,status} from "../lib/log-up-state.js";
import {liveMarkers} from "../lib/live-gps.js";

assert.match(process.env.FIRESTORE_EMULATOR_HOST??"",/^127\.0\.0\.1:\d+$/);
const db=getFirestore(initializeApp({projectId:"demo-yamanote-escape"}));
const start=Date.UTC(2026,0,1,2);
let now=start;
const clock=()=>now;
const event=db.doc("events/log-test");
const setup=event.collection("setup"),ref=setup.doc("teams");
const published=["h","a","b","c"].map((id,i)=>({id,name:id,hunter:i===0,members:[id,id+"2"]}));
const plan={published,game:{duration:7200000,remaining:7200000,runningSince:start,caught:[]},
  autoAt:start+1000,activeFrom:start,log:{rounds:{},rules:rules(),missions:{}}};
const call=logUpStore(event,clock);
const list=async()=> (await call("a",false,{command:"list"})).rounds;
const tick=()=>autoOpen(event,clock);
const read=async()=>{
  const p=(await ref.get()).data();
  settle(p,now);
  return p;
};
try{
  await ref.set(plan);
  await setup.doc("logUp").set({photoDays:1,locationDays:1});
  await tick();
  assert.equal((await list()).length,0);
  now+=30000;
  await Promise.all([tick(),tick()]);
  const other=db.doc("events/log-other");
  await other.collection("setup").doc("teams").set(plan);
  await other.collection("setup").doc("logUp").set({photoDays:1,locationDays:1});
  const manual=logUpStore(other,clock);
  await manual("staff",true,{command:"open"});
  await autoOpen(other,clock);
  assert.equal((await other.collection("logUpRounds").get()).size,1);
  const [round]=await list();
  assert.equal((await list()).length,1);
  assert.equal(round.closesAt,now+180000);
  await assert.rejects(call("h",true,{command:"open"}),/round_exists/);
  const photo=Buffer.from([255,216,255,192,0,11,8,0,1,0,1,1,1,1,0,255,218,0,2,255,217]).toString("base64");
  const submit=uid=>call(uid,false,{command:"submit",round:round.id,photos:[photo,photo],points:999});
  now=round.closesAt-1;
  await assert.rejects(call("a",false,{command:"submit",round:round.id,photos:[photo,"invalid"]}),/invalid_log_up/);
  assert.deepEqual((await read()).log.rounds[round.id].posts,{});
  const race=await Promise.allSettled([submit("a"),submit("a2")]);
  assert.equal(race.filter(r=>r.status==="fulfilled").length,1);
  assert.equal(status(await read(),1,now).logPoints,0);
  now++;
  await submit("b");
  await assert.rejects(submit("b"),/already_posted/);
  const p=await read();
  assert.equal(status(p,1,now).logPoints,50);
  assert.equal(status(p,2,now).logPoints,20);
  assert.equal(status(p,3,now).penalty.mesh,0);
  assert.deepEqual((await list())[0].required,["a","b","c"]);
  const t=now/1000;
  await setup.doc("liveGps").set({devices:{a:"a",b:"b",h:"h"},seed:"fixture"});
  for(const uid of ["a","b","h"]){
    const sample={latitude:35.68321,longitude:139.76543,receivedAt:t,measuredAt:t};
    await event.collection("owntracksTrials").doc(uid).set({owner:uid,round:event.id,liveEvent:true,
      active:true,consent:true,logUpConsent:true,share:true,format:"mesh",fine:500,end:t+3600,slots:{10:sample,15:sample,30:sample,45:sample,60:sample,120:sample}});
  }
  const markers=async(uid,admin=false)=>db.runTransaction(async tx=>{
    const snapshot=(await tx.get(ref)).data();
    settle(snapshot,now);
    return liveMarkers(tx,event,snapshot,uid,admin,now);
  });
  const target=async(uid,admin)=> (await markers(uid,admin)).find(m=>m.team===2);
  assert.deepEqual(await markers("unknown"),[]);
  for(const uid of ["h","a"])assert.equal((await target(uid)).radius,0);
  const device=event.collection("owntracksTrials").doc("b");
  await device.update({logUpConsent:false});
  assert.ok((await target("a")).radius>0);
  assert.equal((await target("b")).radius,0);
  await device.update({logUpConsent:true});
  const rescue={command:"rescue",team:"b",round:round.id};
  await assert.rejects(call("a",false,rescue),/operator_required/);
  await Promise.all([call("staff",true,rescue),call("staff",true,rescue)]);
  assert.equal(status(await read(),2,now).logPoints,50);
  for(const uid of ["h","a"])assert.ok((await target(uid)).radius>0);
  assert.equal((await target("staff",true)).radius,0);
  assert.equal((await target("b")).radius,0);
  now+=600000;
  assert.equal(status(await read(),3,now).penalty,undefined);
  assert.equal((await manual("a",false,{command:"list"})).rounds[0].posts.length,0);
  now=start+3600000+610000;
  await tick();
  assert.equal((await list()).length,1);
  now=start+7200000;
  await tick();
  assert.equal((await list()).length,1);
  await assert.rejects(submit("c"),/log_up_closed/);
  console.log("LOG UP 自動開催・並行投稿・救済・公開範囲 OK");
}finally{await db.terminate();}
