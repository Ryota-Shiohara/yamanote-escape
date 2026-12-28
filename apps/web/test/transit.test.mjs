import test from "node:test";
import assert from "node:assert/strict";
import {interchanges,sections,loop} from "../src/transitData.ts";

test("地下鉄13路線に駅と線形があり、乗換駅を路線別に探せる",()=>{
  assert.equal(loop.length,31);
  assert.deepEqual(loop[0],loop[30]);
  const routes=Object.keys(sections);
  assert.equal(routes.filter(r=>r.startsWith("東京メトロ ")).length,9);
  assert.equal(routes.filter(r=>r.startsWith("都営地下鉄 ")).length,4);
  for(const route of routes){
    assert(sections[route].every(segment=>segment.length>1));
    assert(Object.values(interchanges).some(([,lines])=>lines.includes(route)));
  }
  assert.deepEqual(interchanges["六本木"][1],["東京メトロ 日比谷線","都営地下鉄 大江戸線"]);
  assert.equal(interchanges["大手町"][1].length,5);
  for(const [[x,y],lines] of Object.values(interchanges)){
    assert(x>139.67 && x<139.81 && y>35.59 && y<35.76);
    assert(lines.every(line=>routes.includes(line)));
  }
});
