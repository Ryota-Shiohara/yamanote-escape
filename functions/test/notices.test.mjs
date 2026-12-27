import { test } from "node:test";
import assert from "node:assert/strict";
import { notices, enqueue, verifyDestination } from "../lib/notices.js";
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
