import test from "node:test";
import assert from "node:assert/strict";
import { ChannelType } from "discord.js";
import { settings, announce, voiceNoticeUntil } from "./arrival.mjs";

const guild = {id:"100000000000000001"};
const channelId = "100000000000000002";
const other = "100000000000000003";
const config = settings({DISCORD_GUILD_ID:guild.id, VOICE_CHANNEL_IDS:channelId+","+other});
const member = {user:{bot:false}};
const base = {guild, channelId, member, id:"100000000000000004"};
test("入室通知は開始前と進行中に有効、停止中と終了後は無効", () => {
  assert.equal(voiceNoticeUntil(true, undefined, 1000), 31000);
  assert.equal(voiceNoticeUntil(true, {runningSince:1000,remaining:5000}, 1000), 6000);
  assert.equal(voiceNoticeUntil(false, undefined, 1000), null);
  assert.equal(voiceNoticeUntil(true, {runningSince:null,remaining:5000}, 1000), null);
  assert.equal(voiceNoticeUntil(true, {runningSince:null,end:"time",remaining:0}, 1000), null);
});
test("対象が不明なときは起動しない", () => {
  assert.throws(() => settings({}));
  assert.throws(() => settings({DISCORD_GUILD_ID:guild.id, VOICE_CHANNEL_IDS:"*"}));
});
test("参加と移動は入室先の付属チャットだけにメンション通知なしで送信", async () => {
  const sent = [];
  const channel = {guild, id:channelId, type:ChannelType.GuildVoice, send:m=>sent.push(m)};
  for (const previous of [null, other]) {
    await announce(config, {channelId:previous}, {...base, channel});
  }
  assert.equal(sent.length,2);
  assert.deepEqual(sent[0],{content:"🔊 <@100000000000000004> さんが入室しました。",allowedMentions:{parse:[]}});
});
test("退室・ミュート変更・対象外・Bot・情報不足を除外", async () => {
  const channel = {guild, id:channelId, type:ChannelType.GuildVoice, send:()=>assert.fail()};
  const state = {...base, channel};
  await announce(config, state, {...state,selfMute:true});
  for (const patch of [{channelId:null},{guild:{id:other}},{member:null},{member:{user:{bot:true}}},
    {channel:null},{channel:{...channel,type:ChannelType.GuildStageVoice}},
    {channelId:"100000000000000005",channel:{...channel,id:"100000000000000005"}}]) {
    await announce(config, {channelId:other}, {...state,...patch});
  }
});
