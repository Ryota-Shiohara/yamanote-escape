import test from "node:test";
import assert from "node:assert/strict";
import {demoNotice,demoDestination} from "../lib/demos.js";
import {firstEvent} from "../lib/discord.js";
import {Solo} from "../lib/solo.js";
import {visits,initialRule} from "../lib/missions.js";

const channel="100000000000000001",nonce="abcdef0123456789abcdef01";
function fixture(){
  const calls=[];
  const client={bot:"fixture",request:async(url,options)=>{
    calls.push({url,options});
    return options.method==="POST" ? Response.json({id:"fixture"}):Response.json({id:channel,guild_id:firstEvent.guildId,type:0});
  }};
  return {calls,client};
}
test("架空の定型通知を対象サーバーに送り、参加者以外へのメンションを抑止",async()=>{
  const {calls,client}=fixture();
  await demoNotice({channel,nonce,text:"TEAM 01 捕獲・鬼に転換"},client,channel);
  const sent=JSON.parse(calls[1].options.body);
  assert.equal(sent.embeds[0].title,"🚨 捕獲発生 🚨");
  assert.match(sent.embeds[0].description,/TEAM 01 が捕獲されました/);
  assert.equal(sent.embeds[0].footer.text,"ひとりシミュレーション");
  assert.equal(sent.embeds[0].fields[0].name,"捕獲時刻（シミュレーション操作）");
  assert.match(sent.embeds[0].fields[1].value,/駅周辺[\s\S]*緯度 [\d.]+　経度 [\d.]+[\s\S]*固定地点/);
  assert.deepEqual(sent.allowed_mentions,{parse:[],roles:[channel]});
  assert.equal(sent.nonce,nonce);
  assert.equal(sent.enforce_nonce,true);
  await assert.rejects(demoNotice({channel,nonce,text:"位置 35.0"},client,channel));
  assert.equal(calls.length,2);
});
test("別サーバーのチャンネルには送らない",async()=>{
  const {client}=fixture();
  client.request=async()=>Response.json({id:channel,guild_id:"100000000000000002",type:0});
  await assert.rejects(demoNotice({channel,nonce,text:"ゲーム開始"},client,channel));
});
test("シミュレーションのLOG UP受付も参加者に通知し練習と明示する",async()=>{
  const {calls,client}=fixture();
  await demoNotice({channel,nonce,text:"LOG UP の受付が始まりました。"},client,channel);
  const sent=JSON.parse(calls[1].options.body);
  assert.equal(sent.embeds[0].title,"LOG UP 受付開始");
  assert.equal(sent.embeds[0].footer.text,"ひとりシミュレーション");
  assert.deepEqual(sent.allowed_mentions,{parse:[],roles:[channel]});
});
test("自動構築された通知先を種類ごとに選び、手動管理中は拒否",async()=>{
  const result="100000000000000002";
  let manual=[];
  const docs={discordBot:{active:true,ids:{feed:channel,result,logup:channel,mission:result,player:channel}},discordConfig:{get manual(){return manual;}}};
  const event={collection:()=>({doc:key=>({get:async()=>({get:field=>docs[key][field]})})})};
  assert.deepEqual(await demoDestination(event,"ゲーム開始"),{channel,player:channel});
  assert.deepEqual(await demoDestination(event,"鬼 1組 ／ 逃走 3組"),{channel:result,player:channel});
  assert.deepEqual(await demoDestination(event,"LOG UP の受付が始まりました。"),{channel,player:channel});
  assert.deepEqual(await demoDestination(event,"TEAM 02 ミッション "+visits[0].id+" 達成"),{channel:result,player:channel});
  manual=["mission"];
  await assert.rejects(demoDestination(event,"TEAM 02 ミッション "+visits[0].id+" 達成"));
  manual=["cat_game"];
  await assert.rejects(demoDestination(event,"ゲーム開始"));
  manual=[];docs.discordBot.active=false;
  await assert.rejects(demoDestination(event));
});
test("ミッションの定型通知は名称と得点を表示し、任意のIDを拒否する",async()=>{
  const {calls,client}=fixture();
  await demoNotice({channel,nonce,text:"TEAM 02 ミッション "+visits[0].id+" 達成"},client,channel);
  const sent=JSON.parse(calls[1].options.body);
  assert.equal(sent.embeds[0].title,"ミッション達成");
  assert.equal(sent.embeds[0].description,"TEAM 02　"+visits[0].name);
  assert.equal(sent.embeds[0].fields[0].value,"+"+initialRule.points+" pt");
  assert.deepEqual(sent.allowed_mentions,{parse:[]});
  await assert.rejects(demoNotice({channel,nonce,text:"TEAM 02 ミッション 999999 達成"},client,channel));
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
