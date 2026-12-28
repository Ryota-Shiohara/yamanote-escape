import test from "node:test";
import assert from "node:assert/strict";
import {pinGroups} from "../src/pinGroups.ts";
test("公開ピンの重なりは拡大で分離し、異なる陣営を混ぜない",()=>{
  const pins=[{point:[1,2],hunter:true},{point:[2,2],hunter:true},{point:[1,2],hunter:false}];
  const groups=scale=>pinGroups(pins,([x,y])=>({x:x*scale,y:y*scale})).map(g=>g.length);
  assert.deepEqual(groups(20),[2,1]);
  assert.deepEqual(groups(50),[1,1,1]);
});
