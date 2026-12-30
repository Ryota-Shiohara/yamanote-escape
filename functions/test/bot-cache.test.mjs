import {watch,changed} from "../scripts/bot-cache.mjs";
import assert from "node:assert/strict";
import test from "node:test";
test("監視中の同一文書は毎回読まず、変更と期限に追従する",async()=>{
  let reads=0,next,fail,clock=0;
  const cache=watch({onSnapshot(n,f){next=n;fail=f;return ()=>{};},async get(){return ++reads;}},()=>clock);
  assert.equal(await cache.read(),1);
  for(let i=0;i<19;i++){clock+=15000;assert.equal(await cache.read(),1);}
  assert.equal(reads,1);
  clock+=15000;
  assert.equal(await cache.read(),2);
  next(10);
  assert.equal(await cache.read(),10);
  fail();
  assert.equal(await cache.read(),3);
  cache.close();
});
test("残り秒数だけでは保存せず、通知と生存確認は保存する",()=>{
  const before={checked:100,remaining:100000,queue:[]};
  assert.equal(changed(before,{...before,remaining:85000},15100),false);
  assert.equal(changed(before,{...before,queue:["fixture"]},15100),true);
  assert.equal(changed(before,before,90100),true);
});
