import test from "node:test";
import assert from "node:assert/strict";
import {eventMessage,eventPayload} from "../lib/discord-embed.js";

test("本番とシミュレーションのイベントを見出し付きで表現",()=>{
  const cases=[
    ["ゲームを開始しました。","ゲーム開始"],
    ["一時停止しました。安全な場所で待機してください。","一時停止"],
    ["ゲームを再開しました。","ゲーム再開"],
    ["TEAM 02　捕獲を訂正しました。","捕獲訂正"],
    ["残り約5分です。","残り時間"],
    ["全組捕獲。鬼陣営の勝利です。","ゲーム終了"],
    ["終了時点　逃走 2組 ／ 鬼 3組","結果発表"],
    ["LOG UP の受付が始まりました。","LOG UP 受付開始"],
  ];
  for(const [text,title] of cases){
    const embed=eventMessage(text).embeds[0];
    assert.equal(embed.title,title);
    assert.equal(embed.description,text);
    assert.equal(typeof embed.color,"number");
  }
  const capture=eventMessage("TEAM 02　鬼に転換しました。").embeds[0];
  assert.equal(capture.title,"🚨 捕獲発生 🚨");
  assert.match(capture.description,/\*\*TEAM 02 が捕獲されました！\*\*/);
  assert.equal(eventMessage("ゲーム開始",true).embeds[0].footer.text,"ひとりシミュレーション");
  assert.deepEqual(eventMessage("旧形式の通知"),{content:"旧形式の通知"});
  assert.deepEqual(eventMessage("TEAM 02-1 がVCに入室",true),{content:"【ひとりシミュレーション】TEAM 02-1 がVCに入室"});
});
test("捕獲とLOG UPだけ参加者ロールをメンションする",()=>{
  const role="100000000000000001";
  for(const [text,simulation] of [["TEAM 02　鬼に転換しました。",false],["TEAM 02 捕獲・鬼に転換",true],["LOG UP の受付が始まりました。",false]]){
    const message=eventPayload(text,simulation,role);
    assert.equal(message.content,"<@&"+role+">");
    assert.deepEqual(message.allowed_mentions,{parse:[],roles:[role]});
  }
  assert.deepEqual(eventPayload("TEAM 02　捕獲を訂正しました。",false,role).allowed_mentions,{parse:[]});
  assert.throws(()=>eventPayload("LOG UP の受付が始まりました。",false,"bad"));
});
