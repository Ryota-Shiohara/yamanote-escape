import {test} from "node:test";
import assert from "node:assert/strict";
import {schedule,hourMs,due,rules,settle,status} from "../lib/log-up-state.js";

const h=500000*hourMs;
function fixture(){
  return {
    autoAt:h,published:[{hunter:true},{hunter:false},{hunter:false}],
    game:{duration:2*hourMs,remaining:2*hourMs,caught:[],runningSince:h-hourMs},
    log:{rules:rules(),missions:{},rounds:{one:{openedAt:h-180000,closesAt:h,posts:{}}}}
  };
}
test("毎時の窓と途中開始、停止・期限を判定",()=>{
  assert.equal(schedule(h-700000,()=>0),h-600000);
  assert.equal(schedule(h-700000,()=>0.99999999),h+570000);
  assert.equal(schedule(h+3000,()=>0),h+3000);
  assert.equal(schedule(h+600001,()=>0),h+hourMs-600000);
  const p=fixture();
  assert.equal(due({},h),false);
  assert.equal(due(p,h-1),false);
  assert.equal(due(p,h),true);
  assert.equal(due(p,h+hourMs),false);
  p.game.runningSince=null;
  assert.equal(due(p,h),false);
});
test("未提出と低得点の重複、期限、ミッション加点・取消、転換",()=>{
  const p=fixture();
  settle(p,h-1);
  assert.equal(status(p,1,h-1).penalty,undefined);
  settle(p,h);
  assert.equal(status(p,0,h).penalty,undefined);
  assert.equal(status(p,1,h).penalty.mesh,0);
  assert.equal(status(p,1,h+599999).penalty.mesh,0);
  assert.equal(status(p,1,h+600000).penalty.mesh,100);
  p.log.missions[1]=100;
  assert.equal(status(p,1,h+600000).penalty,undefined);
  p.log.missions[1]=0;
  assert.equal(status(p,1,h+600000).penalty.minimum,100);
  p.game.caught=[1];
  assert.equal(status(p,1,h).penalty,undefined);
  assert.equal(status(p,2,h+hourMs).penalty,undefined);
});
test("毎時の最低点の直前・到達時と7時間以降の上限",()=>{
  const p=fixture();
  p.game={duration:10*hourMs,remaining:10*hourMs,runningSince:h,caught:[]};
  const targets=[100,200,300,500,600,800,1000,1000];
  for(const [index,target] of targets.entries()){
    const at=h+(index+1)*hourMs;
    p.log.missions[1]=0;
    assert.equal(status(p,1,at-1).penalty?.minimum,targets[index-1]);
    p.log.missions[1]=target-1;
    assert.deepEqual(status(p,1,at).penalty,{minimum:target,mesh:100,until:0});
    p.log.missions[1]=target;
    assert.equal(status(p,1,at).penalty,undefined);
  }
  p.game.runningSince=h+hourMs;
  p.log.missions[1]=0;
  assert.equal(status(p,1,h+hourMs).penalty,undefined);
  p.log.rules=rules({mesh:50,minimum:[80,150]});
  assert.deepEqual(status(p,1,h+3*hourMs).penalty,{minimum:150,mesh:50,until:0});
  p.log.rules=rules({minimum:20,mesh:500});
  assert.deepEqual(status(p,1,h+3*hourMs).penalty,{minimum:20,mesh:500,until:0});
});

test("締切前の転換は任意、締切後の転換では確定点を維持。途中終了は義務なし",()=>{
  const p=fixture();
  const r=p.log.rounds.one;
  r.posts={1:{late:false,postedAt:h-1},2:{late:false,postedAt:h-1}};
  p.game.caught=[1];
  settle(p,h);
  p.game.caught.push(2);
  settle(p,h+1);
  assert.equal(status(p,1,h).logPoints,0);
  assert.equal(status(p,2,h).logPoints,50);
  const early=fixture();
  settle(early,h-1,true);
  settle(early,h+1);
  assert.deepEqual(early.log.rounds.one.required,[]);
});
