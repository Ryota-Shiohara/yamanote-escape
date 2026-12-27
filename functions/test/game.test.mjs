import assert from "node:assert/strict";
import test from "node:test";
import { advance, current, view } from "../lib/game.js";
const teams = [true,false,false].map((hunter,i)=>({hunter,name:String(i),members:["private"+i]}));
const start = {command:"start",minutes:1};
const game = advance(undefined,teams,start,1000);
const step = (g,command,t,target) => advance(g,teams,{command,target},t);

test("開始条件と停止中の時間・再開・期限ちょうどを検証",()=>{
  for (const minutes of [0,1.2,1441,"1"]) assert.throws(()=>advance(undefined,teams,{...start,minutes},0));
  assert.throws(()=>advance(undefined,[],start,0));
  const paused = step(game,"pause",11000);
  assert.equal(current(paused,90000).remaining,50000);
  assert.throws(()=>step(paused,"capture",90000,1));
  const resumed = step(paused,"resume",90000);
  assert.equal(current(resumed,139999).remaining,1);
  assert.equal(current(resumed,140000).end,"time");
  assert.throws(()=>step(resumed,"capture",140000,1));
  assert.equal(step(paused,"finish",160000).end,"manual");
});
test("残り1組で続行、全組捕獲で終了。公開情報にはメンバーIDを含めない",()=>{
  for(const target of [0,3,"1",-1]) assert.throws(()=>step(game,"capture",2000,target));
  const one = step(game,"capture",2000,1);
  assert.throws(()=>step(one,"capture",3000,1));
  const state = view({revision:2,game:one,published:teams},"private1",3000);
  assert.equal(state.phase,"running");
  assert.equal(state.teams[1].mine && state.teams[1].hunter,true);
  assert.doesNotMatch(JSON.stringify(state),/private/);
  const done = step(one,"capture",4000,2);
  assert.equal(done.end,"all");
  for (const cmd of ["start","pause","resume","finish"]) assert.throws(()=>step(done,cmd,5000));
});

test("停止時間を除く履歴と最後の転換、期限の再読取",()=>{
  const a=step(step(game,"pause",5000),"resume",9000);
  const b=step(step(a,"capture",10000,1),"capture",11000,2);
  assert.deepEqual(b.history.map(e=>e.kind),["start","pause","resume","capture","capture","all"]);
  assert.deepEqual(b.history.map(e=>e.elapsed),[0,4000,4000,5000,6000,6000]);
  assert.equal(b.history[4].target,2);
  assert.equal(current(current(game,61000),62000).history.length,2);
});
