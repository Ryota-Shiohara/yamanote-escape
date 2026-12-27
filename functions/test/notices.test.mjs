import { test } from "node:test";
import assert from "node:assert/strict";
import { notices, progress, enqueue, verifyDestination } from "../lib/notices.js";
import { firstEvent } from "../lib/discord.js";

const channel="100000000000000001";
test("テスト専用通知は許可した種類のみ。自由入力や訂正理由は転送しない",()=>{
  assert.throws(()=>notices("../outside",["start"]));
  assert.throws(()=>notices(channel,["arbitrary"]));
  const d=notices(channel,["capture"]);
  enqueue(d,[{kind:"pause"},{kind:"correct",reason:"private",target:0},{kind:"capture",target:1}],
    [{name:"@everyone"},{name:"TEAM 2"}]);
  assert.equal(d.messages.length,2);
  assert(!JSON.stringify(d).includes("@everyone"));
  assert(!JSON.stringify(d).includes("private"));
  assert.match(d.messages[1].text,/TEAM 2/);
});
test("通知は同じサーバーの通常テキストチャンネルだけ",async()=>{
  const check=(guild_id,type,id=channel)=>verifyDestination({bot:"fake",request:async()=>Response.json({id,type,guild_id})},channel);
  await check(firstEvent.guildId,0);
  await assert.rejects(check("other",0));
  await assert.rejects(check(firstEvent.guildId,2));
  await assert.rejects(check(firstEvent.guildId,0,"other"));
});

test("残り時間の境界を1回だけ通知し、古い通知は外して確定時の人数を組単位で表示する",()=>{
  const d=notices(channel,["timeLeft","result"]);
  const game={duration:900000,remaining:598000,runningSince:5000,caught:[]};
  progress(d,game,[],4,5000);
  progress(d,game,[],4,5001);
  assert.equal(d.messages.length,1);
  assert.match(d.messages[0].text,/約10分/);
  progress(d,{...game,remaining:295000},[],4,308000);
  assert.equal(d.messages.length,1);
  assert.match(d.messages[0].text,/約5分/);
  progress(d,{...game,remaining:0,caught:[1],end:"time",runningSince:null},[{kind:"time"}],4,603000);
  assert.equal(d.messages.length,1);
  assert.match(d.messages[0].text,/逃走 2組 ／ 鬼 2組/);
});
test("再送待ちの通知は上限超過時にも残す",()=>{
  const d=notices(channel,["start","pause"]);
  enqueue(d,[{kind:"start"}],[]);
  const first=d.messages[0];
  d.batchSize=1;
  enqueue(d,Array(42).fill({kind:"pause"}),[]);
  assert.equal(d.messages.length,40);
  assert.equal(d.messages[0],first);
  assert.equal(d.failed,true);
});
