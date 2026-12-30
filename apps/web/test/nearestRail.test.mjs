import test from "node:test";
import assert from "node:assert/strict";
import {nearestRail} from "../src/nearestRail.ts";

test("現在地に直線距離で最も近い駅を返す",()=>{
  const stations=[{name:"架空駅A",point:[139.7,35.7]},{name:"架空駅B",point:[139.72,35.71]}];
  assert.equal(nearestRail([139.701,35.7],stations),"架空駅A");
  assert.equal(nearestRail([139.719,35.71],stations),"架空駅B");
  assert.equal(nearestRail([NaN,35.7],stations),undefined);
  assert.equal(nearestRail([139.7,35.7],[]),undefined);
});
