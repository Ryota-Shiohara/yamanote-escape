import test from "node:test";
import assert from "node:assert/strict";
import { cell, demoPoint, complete, preview, prepare, parseSnapshot, simulate, skip, scenarios, hunter } from "../lib/simulation.js";
const config = {name:"検証",minutes:360,hunter:1,starts:[1,4,18,23],scenario:"waiting"};

test("各シナリオが保存可能。自動移動と仮想時間、停止、リセット",()=>{
  for(const scenario of Object.keys(scenarios)){
    const s = prepare({...config,scenario});
    assert.deepEqual(parseSnapshot(s),s);
    assert.deepEqual(prepare(s),s);
  }
  const initial = prepare(config);
  const running = simulate(initial,"start");
  const moved = skip(running,600000);
  assert.notDeepEqual(moved.positions,initial.positions);
  assert.deepEqual(skip({...running,auto:false},600000).positions,initial.positions);
  const paused = simulate(moved,"pause");
  assert.deepEqual(skip(paused,30000),paused);
  assert.equal(skip(simulate(paused,"resume"),36000000).game.end,"time");
  assert.deepEqual(prepare(paused),initial);
});
test("途中捕獲と最終捕獲が本番と同じ判定になる",()=>{
  const s = prepare({...config,scenario:"last"});
  const target = s.starts.findIndex((_,i)=>!hunter(s,i));
  assert.equal(simulate(s,"capture",target).game.end,"all");
  assert.throws(()=>simulate(s,"capture",1));
});
test("不正な時刻・座標・転換済みチームを拒否し、余分な項目を保存しない",()=>{
  const s = prepare({...config,scenario:"start"});
  for(const patch of [{starts:[1]},{starts:[1,2,3,30]},{positions:[-1,1,2,3]},{name:" "},
    {game:{...s.game,remaining:-1}},{game:{...s.game,caught:[1]}},{game:{...s.game,caught:[2,2]}}])
    assert.throws(()=>parseSnapshot({...s,...patch}));
  assert.deepEqual(parseSnapshot({...s,extra:"test"}),s);
});
test("デモ用の位置表示は運営・自分・鬼同士のみ詳細、転換で更新",()=>{
  const s = prepare({...config,scenario:"start"});
  assert.equal(preview(s,-1,1).coarse,false);
  assert.equal(preview(s,0,0).coarse,false);
  assert.equal(preview(s,0,1).coarse,true);
  assert.equal(preview(s,1,0).coarse,true);
  const changed = simulate(s,"capture",0);
  assert.equal(preview(changed,0,1).coarse,false);
});
test("デモの投稿・任務は1組1回、転換後・停止中は制限し、保存時に画像を除外",()=>{
  const s=prepare({...config,scenario:"start"});
  const m=complete(complete(s,0,"park"),0,"photo");
  assert.equal(complete(m,0,"photo"),m);
  const c=simulate(m,"capture",0);
  assert.equal(complete(c,0,"station"),c);
  const paused=simulate(c,"pause");
  assert.equal(complete(paused,1,"photo"),paused);
  assert.deepEqual(parseSnapshot({...paused,activity:m.activity.map(a=>({...a,image:"dummy"}))}),paused);
  assert.throws(()=>parseSnapshot({...paused,activity:[{team:999,kind:"photo",elapsed:0}]}));
  assert.deepEqual(prepare(paused),s);
});
test("駅外の指定地点を共有・再開でき、視点とリセットで位置が切り替わる",()=>{
  const startCells=[cell([139.7312,35.6892]),null,null,null];
  const initial=prepare({...config,startCells});
  const moved={...initial,cells:[cell([139.7513,35.6772]),null,null,null],auto:false};
  const saved=parseSnapshot(JSON.parse(JSON.stringify(moved)));
  const point=demoPoint(saved,0);
  assert(Math.abs(point[0]-139.7513)<1e-7 && Math.abs(point[1]-35.6772)<1e-7);
  assert.deepEqual(preview(saved,-1,0).point,point);
  assert.notDeepEqual(preview(saved,1,0).point,point);
  assert.deepEqual(prepare(saved),initial);
  assert.deepEqual(demoPoint(skip(simulate(saved,"start"),30000),0),point);
  assert.notDeepEqual(demoPoint(skip(simulate(initial,"start"),30000),0),demoPoint(initial,0));
  assert.equal(cell([0,0]),null);
  for(const cells of [[],{},[0,0,0,-1],[0,0,0,Infinity],[0,0,0,1.2],[0,0,0,1401*1701]])
    assert.throws(()=>parseSnapshot({...saved,cells}));
});
