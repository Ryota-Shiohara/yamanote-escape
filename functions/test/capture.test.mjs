import test from "node:test";
import assert from "node:assert/strict";
import {teamStore} from "../lib/teams.js";
import {scanCapture} from "../lib/capture.js";
import {advance,Conflict,InvalidGame} from "../lib/game.js";
import {prepare} from "../scripts/bot-events.mjs";
import {eventPayload} from "../lib/discord-embed.js";

function fixture(){
  const published=["a","b","c"].map((id,i)=>({id,name:id,hunter:i===0,members:[id,id+"2"]}));
  const activeFrom=Date.now()-30000;
  return {revision:1,published,activeFrom,game:advance(undefined,published,{command:"start",minutes:10},activeFrom)};
}

test("本番QRの発行、捕獲、得点固定、Discordの時刻と地点、二重登録防止",async()=>{
  let plan=fixture();
  const ref={};
  const tx={
    get:async r=>r===ref?{data:()=>plan}:r==="posts"?{docs:[{get:k=>k==="points"?5:false}]}:{data:()=>undefined},
    update:(_,patch)=>Object.assign(plan,patch),set:(_,next)=>{plan=next;},
  };
  const store=teamStore({collection:()=>({doc:id=>id==="teams"?ref:{},where:()=>"posts"}),
    firestore:{runTransaction:fn=>fn(tx)}},2);
  const {code}=await store.live("b",false);
  assert.match(code,/^[a-f0-9]{32}$/);
  assert.equal((await store.live("b2",false)).code,code);
  assert.equal((await store.live("a",false)).code,undefined);
  const scannedAt=plan.activeFrom+1000;
  const scan={code,scannedAt,latitude:35.6585,longitude:139.6997};
  await assert.rejects(store.control("c",{},scan),InvalidGame);
  const result=await store.control("a",{},scan);
  assert.equal(result.teams[1].hunter,true);
  assert.deepEqual(plan.captureScores[1],{count:1,points:5});
  assert.ok(!JSON.stringify(result).includes("139.6997"));
  assert.ok(!JSON.stringify(result).includes(code));
  await assert.rejects(store.control("a",{},scan),InvalidGame);
  const state={numbers:{team_b:"02"}};
  prepare(state,plan,["capture"],Date.now());
  const [m]=state.queue;
  const embed=eventPayload(m.text,false,"12345678901234567",m.capture).embeds[0];
  assert.equal(embed.fields[0].value,new Date(scannedAt+32400000).toISOString().slice(0,19).replace("T"," ")+" JST");
  assert.equal(embed.fields[1].value,"渋谷駅周辺\n緯度 35.658500　経度 139.699700");
  const last=await store.control("b",{},{code:plan.codes[2],scannedAt:Date.now()});
  assert.equal(last.end,"all");
  assert.equal(plan.captures[2].place,"場所不明");
});

test("無効なQR・時刻・停止中は拒否し、不正な座標は場所不明",()=>{
  const plan={...fixture(),codes:["a","b","c"]};
  const now=Date.now();
  const run=patch=>scanCapture(plan,"a",{code:"b",scannedAt:now,...patch},now);
  for(const patch of [{code:"a"},{code:"unknown"},{scannedAt:0},{scannedAt:now+60000}])
    assert.throws(()=>run(patch),InvalidGame);
  assert.equal(run({latitude:99,longitude:100}).detail.place,"場所不明");
  plan.game.runningSince=null;
  assert.throws(()=>run({}),Conflict);
});
