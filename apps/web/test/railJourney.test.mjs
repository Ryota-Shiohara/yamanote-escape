import test from "node:test";
import assert from "node:assert/strict";
import {findRailJourney,journeyStations} from "../src/railJourney.ts";

test("山手線の環状区間を通る少ない駅数の経路を返す",()=>{
  assert(journeyStations.length>30);
  assert.deepEqual(findRailJourney("東京","秋葉原")?.[0].stations,["東京","神田","秋葉原"]);
  assert.deepEqual(findRailJourney("秋葉原","東京")?.[0].stations,["秋葉原","神田","東京"]);
  assert.deepEqual(findRailJourney("東京","東京"),[]);
  assert.equal(findRailJourney("東京","存在しない駅"),null);
});

test("地下鉄と中央・総武線の確認済み区間を検索する",()=>{
  assert.deepEqual(findRailJourney("後楽園","本郷三丁目")?.[0].stations,["後楽園","本郷三丁目"]);
  assert.deepEqual(findRailJourney("信濃町","四ツ谷")?.[0].stations,["信濃町","四ツ谷"]);
  assert.equal(findRailJourney("後楽園","四ツ谷")?.at(-1).stations.at(-1),"四ツ谷");
  assert.equal(journeyStations.includes("東中野"),false);
});

test("確認済みの路線を追加すると乗換でき、未接続の駅には到達できない",()=>{
  const lines=[{name:"甲線",stations:["A","B","C"]},{name:"乙線",stations:["C","D"]},
    {name:"丙線",stations:["X","Y"]}];
  assert.deepEqual(findRailJourney("A","D",lines),[
    {line:"甲線",stations:["A","B","C"]},{line:"乙線",stations:["C","D"]}]);
  assert.equal(findRailJourney("A","X",lines),null);
});
