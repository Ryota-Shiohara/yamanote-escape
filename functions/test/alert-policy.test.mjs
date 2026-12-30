import test from "node:test";
import assert from "node:assert/strict";
import {deadlines,detect} from "../../services/owntracks/alerts.mjs";
test("無効時は期限を保存せずDBにアクセスしない",async()=>{
  assert.deepEqual(deadlines("off",{measuredAt:20},12,14,1),{gpsAt:null,pairAt:null,alertAt:null});
  assert.deepEqual(await detect(null,"off",200000,{},assert.fail),{});
});
test("測位時刻と両者の離脱開始時刻から先に到来する期限を求める",()=>{
  const fix={measuredAt:20};
  assert.deepEqual(deadlines("both",fix,12,14,1),{gpsAt:201,pairAt:134,alertAt:134});
  assert.equal(deadlines("pair",fix,12,undefined,1).alertAt,null);
  assert.equal(deadlines("both",fix,12,14,13).alertAt,201);
  assert.equal(deadlines("gps",fix,12,14,1).alertAt,201);
});
