import test from "node:test";
import assert from "node:assert/strict";
import {demoNotice,demoDestination} from "../lib/demos.js";
import {firstEvent} from "../lib/discord.js";
import {Solo} from "../lib/solo.js";

const channel="100000000000000001",nonce="abcdef0123456789abcdef01";
function fixture(){
  const calls=[];
  const client={bot:"fixture",request:async(url,options)=>{
    calls.push({url,options});
    return options.method==="POST" ? Response.json({id:"fixture"}):Response.json({id:channel,guild_id:firstEvent.guildId,type:0});
  }};
  return {calls,client};
}
test("架空の定型通知を対象サーバーにだけ送信し、メンションを抑止",async()=>{
  const {calls,client}=fixture();
  await demoNotice({channel,nonce,text:"TEAM 01 捕獲・鬼に転換"},client);
  const sent=JSON.parse(calls[1].options.body);
  assert.equal(sent.content,"【ひとりシミュレーション】TEAM 01 捕獲・鬼に転換");
  assert.deepEqual(sent.allowed_mentions,{parse:[]});
  assert.equal(sent.nonce,nonce);
  assert.equal(sent.enforce_nonce,true);
  await assert.rejects(demoNotice({channel,nonce,text:"位置 35.0"},client));
  assert.equal(calls.length,2);
});
test("別サーバーのチャンネルには送らない",async()=>{
  const {client}=fixture();
  client.request=async()=>Response.json({id:channel,guild_id:"100000000000000002",type:0});
  await assert.rejects(demoNotice({channel,nonce,text:"ゲーム開始"},client));
});
test("自動構築された通知先を種類ごとに選び、手動管理中は拒否",async()=>{
  const result="100000000000000002";
  let manual=[];
  const docs={discordBot:{active:true,ids:{feed:channel,result}},discordConfig:{get manual(){return manual;}}};
  const event={collection:()=>({doc:key=>({get:async()=>({get:field=>docs[key][field]})})})};
  assert.equal(await demoDestination(event,"ゲーム開始"),channel);
  assert.equal(await demoDestination(event,"鬼 1組 ／ 逃走 3組"),result);
  manual=["cat_game"];
  await assert.rejects(demoDestination(event,"ゲーム開始"));
  manual=[];docs.discordBot.active=false;
  await assert.rejects(demoDestination(event));
});
test("模擬通知の設定を尊重し、運営の訂正理由を送らない",()=>{
  const solo=new Solo(),sent=[];
  solo.onNotice=text=>sent.push(text);
  solo.capture(1);
  solo.correct(1,"非公開の理由");
  solo.enabled.delete("pause");
  solo.control("pause");
  assert.deepEqual(sent,["TEAM 02 捕獲・鬼に転換","TEAM 02 捕獲訂正"]);
});
