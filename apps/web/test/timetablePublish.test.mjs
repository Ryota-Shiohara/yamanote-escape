import test from "node:test";
import assert from "node:assert/strict";
import {updateTimetable} from "../../../services/timetable/update.mjs";

test("取得失敗時は配布済みデータを置き換えない",async()=>{
  let saved="以前の時刻表";
  const seed={sourceRoutes:{"架空線":"demo.line"}};
  await assert.rejects(updateTimetable(seed,async data=>{saved=data;},async()=>({ok:false,status:503})),/取得失敗/);
  assert.equal(saved,"以前の時刻表");
});
