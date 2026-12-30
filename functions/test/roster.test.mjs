import assert from "node:assert/strict";
import test from "node:test";
import { firstEvent } from "../lib/discord.js";
import { handleRoster } from "../lib/roster.js";

const id = "100000000000000001";
const uid = "discord:" + id;
const person = { name: "参加者A", username: "fixture" };
const member = { user: { id, username: person.username }, nick: person.name, roles: [] };
test("Discord連携設定は運営限定",async()=>{
  const {run,deps}=fixture();
  deps.store.discord=async()=>({enabled:[]});
  assert.equal((await run("discord")).status,403);
  deps.request=async()=>Response.json({...member,roles:[firstEvent.operatorRoleId]});
  assert.equal((await run("discord")).status,200);
});
test("ひとりシミュレーションのDiscord送信も運営限定",async()=>{
  const {deps}=fixture();
  let sent=false;
  const original=deps.request;
  deps.request=async(url,options)=>{
    if(String(url).includes("/channels/")){sent=true;throw new Error("unexpected");}
    return original(url,options);
  };
  const result=await handleRoster("demo","Bearer fixture",deps,{command:"notify",channel:"100000000000000001",nonce:"abcdef0123456789abcdef01",text:"ゲーム開始"});
  assert.equal(result.status,403);
  assert.equal(sent,false);
});
function fixture() {
  const calls = [];
  const deps = {
    bot: "test",
    verify: async () => ({ uid, firebase: { sign_in_provider: "custom" } }),
    request: async () => Response.json(member),
    store: {
      registered: async key => { calls.push(["status", key]); return false; },
      register: async (...args) => { calls.push(args); },
      teams: { closed: async () => false, admin: async () => { calls.push("list"); return {participants:[person]}; }, mine: async () => null },
    },
  };
  return { deps, calls, run: action => handleRoster(action, "Bearer fixture", deps) };
}

test("所属確認だけでは登録しない。本人の名前とUIDをDiscordとFirebaseから取得する", async () => {
  const { deps, calls, run } = fixture();
  let target;
  deps.request = async url => { target = url; return Response.json(member); };
  assert.deepEqual((await run("status")).body, { ...person, joined: false, operator: false, team: null, closed: false });
  assert.equal(target, "https://discord.com/api/v10/guilds/" + firstEvent.guildId + "/members/" + id);
  assert.deepEqual(calls, [["status", uid]]);
  assert.deepEqual((await run("join")).body, { ...person, joined: true, operator: false, team: null, closed: false });
  assert.deepEqual(calls[1], [uid, person]);
});

test("認証なし・不正なUID・カスタム認証以外を拒否", async () => {
  const { deps, calls, run } = fixture();
  assert.equal((await handleRoster("join", undefined, deps)).status, 401);
  for (const [key, provider] of [["other", "custom"], [uid, "anonymous"]]) {
    deps.verify = async () => ({ uid: key, firebase: { sign_in_provider: provider } });
    assert.equal((await run("join")).status, 401);
  }
  assert.deepEqual(calls, []);
});

test("名簿を取得するたび運営ロールを再確認し、剥奪後は名簿を読まない", async () => {
  const { deps, calls, run } = fixture();
  let roles = [firstEvent.operatorRoleId];
  deps.request = async () => Response.json({ ...member, roles });
  assert.deepEqual((await run("list")).body, { participants: [person] });
  roles = [firstEvent.guildId];
  for (const action of ["list", "publish", "save", "control", "demo"]) assert.equal((await run(action)).status, 403);
  assert.deepEqual(calls, ["list"]);
});

test("未所属・Bot障害・本人不一致時に読み書きしない", async () => {
  const { deps, calls, run } = fixture();
  for (const [body, status, expected] of [
    [{code:10007},404,403], [{code:10004},404,503], [{},429,503],
    [{ ...member, user: {id:"other"} },200,503],
  ]) {
    deps.request = async () => Response.json(body, {status});
    for (const action of ["list", "join", "status", "save", "publish", "rename"]) assert.equal((await run(action)).status, expected);
  }
  assert.deepEqual(calls, []);
});

test("デモは運営ロールを毎回照合し、試合の操作に転送しない",async()=>{
  const { deps } = fixture();
  let calls = 0;
  deps.store.demos = async ()=>{calls++; return {items:[]};};
  deps.request = async ()=>Response.json({...member,roles:[firstEvent.operatorRoleId]});
  const list = ()=>handleRoster("demo","Bearer fixture",deps,{command:"list"});
  assert.deepEqual((await list()).body,{items:[]});
  deps.request = async ()=>Response.json(member);
  assert.equal((await list()).status,403);
  assert.equal(calls,1);
});

test("複数人テストではリクエストの運営フラグや表示名を使わない",async()=>{
  const {deps}=fixture();
  let who;
  deps.store.rooms=async (person)=>{ who=person;return {}; };
  const input={command:"read",operator:true,uid:"other",name:"fake"};
  assert.equal((await handleRoster("room","Bearer fixture",deps,input)).status,200);
  assert.deepEqual(who,{uid,name:person.name,operator:false});
});
