import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {loadTimetable} from "../src/timetableUpdate.ts";

const seed=JSON.parse(await readFile(new URL("../public/data/rail-timetable.json",import.meta.url),"utf8"));
const fresh={...seed,generatedAt:new Date().toISOString()};
const stale={...seed,generatedAt:"2020-01-01T00:00:00Z"};

test("配布元のデータだけを取得し、公開元の路線データには接続しない",async t=>{
  const urls=[];
  t.mock.method(globalThis,"fetch",async url=>{
    urls.push(url);
    return {ok:true,json:async()=>fresh};
  });
  assert.equal((await loadTimetable()).generatedAt,fresh.generatedAt);
  assert.deepEqual(urls,["https://storage.googleapis.com/yamanote-escape-timetable/rail-timetable.json"]);
});

test("配布元が利用できなければ同梱データを使い、期限切れなら失敗する",async t=>{
  t.mock.method(globalThis,"fetch",async url=>url.startsWith("https:")?{ok:false}:{ok:true,json:async()=>fresh});
  assert.equal((await loadTimetable()).generatedAt,fresh.generatedAt);
  globalThis.fetch.mock.mockImplementation(async()=>({ok:true,json:async()=>stale}));
  await assert.rejects(loadTimetable(),/有効な時刻表/);
});
