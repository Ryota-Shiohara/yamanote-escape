import {test} from "node:test";
import assert from "node:assert/strict";
import {reconcile,expired,voiceConfig} from "../scripts/discord-rooms.mjs";

function fixture(){
  let next=100000000000000000n;
  const id=()=>String(++next);
  const a=id(),b=id(),c=id();
  const members=new Map([a,b,c].map(uid=>[uid,new Set()]));
  const room={round:"a".repeat(32),game:{caught:[]},published:[
    {id:"1",hunter:true,members:["discord:"+a]},
    {id:"2",hunter:false,members:["discord:"+b,"discord:"+c]},
  ]};
  const roles=[],channels=[],registry={},writes=[];
  async function request(method,path,body){
    if(method==="GET"){
      if(path==="roles")return structuredClone(roles);
      if(path==="channels")return structuredClone(channels);
      const uid=path.split("/")[1];
      return {user:{id:uid},roles:[...members.get(uid)]};
    }
    writes.push(method);
    if(method==="POST"){
      const row={id:id(),...body};
      (path==="roles"?roles:channels).push(row);
      return structuredClone(row);
    }
    const [,uid,,role]=path.split("/");
    members.get(uid)[method==="PUT"?"add":"delete"](role);
  }
  const sync=(apply=true,manual={})=>reconcile(room,registry,manual,request,()=>{},apply);
  return {id,room,roles,channels,registry,writes,sync,pair:[members.get(b),members.get(c)]};
}

test("部屋作成の計画・再実行・ペアの捕獲と訂正",async()=>{
  const {room,roles,channels,registry,writes,sync,pair}=fixture();
  assert.ok((await sync(false)).length);
  assert.deepEqual(registry,{});
  assert.equal(writes.length,0);
  await sync();
  assert.equal(roles.length,3);
  assert.equal(channels.length,6);
  const count=writes.length;
  assert.deepEqual(await sync(),[]);
  assert.equal(writes.length,count);
  room.game.caught=[1];
  await sync();
  for(const member of pair) assert.deepEqual(member,new Set([registry["team-2"].role,registry.hunters.role]));
  room.game.caught=[];
  await sync();
  for(const member of pair) assert.deepEqual(member,new Set([registry["team-2"].role]));
});

test("手動の部屋に触れず、重複・未登録・存在しない指定を拒否",async()=>{
  const {id,channels,registry,sync,writes}=fixture();
  const manual={text:id(),voice:id()};
  channels.push({type:0,id:manual.text},{type:2,id:manual.voice});
  for(const config of [{"team-2":manual,hunters:manual},{unknown:manual},{hunters:{...manual,text:id()}}]){
    await assert.rejects(sync(true,config));
    assert.equal(writes.length,0);
  }
  await sync(true,{"team-2":manual});
  assert.equal(registry["team-2"],undefined);
  assert.equal(channels.length,6);
});

test("後続ロールの権限昇格・公開範囲変更・ロール名衝突では一切書き込まない",async()=>{
  for(const mutate of [
    f=>f.roles.at(-1).permissions="8",
    f=>f.channels.at(-1).permission_overwrites[0].allow="1024",
    f=>delete f.registry.hunters,
  ]){
    const f=fixture();
    await f.sync();
    f.pair[0].clear();
    const count=f.writes.length;
    mutate(f);
    await assert.rejects(f.sync());
    assert.equal(f.writes.length,count);
  }
});

test("Web画面が閉じても制限時間と固定終了時刻に追従",()=>{
  const game={runningSince:100,remaining:20};
  assert.equal(expired({game},120),true);
  game.runningSince=null;
  assert.equal(expired({game},120),false);
  assert.equal(expired({game,fixedUntil:120},120),true);
});

test("VC通知は明示許可・対象チャンネル・同期間隔・ゲーム終了で制限",async()=>{
  const {room,registry,sync,id}=fixture();
  await sync();
  room.game.runningSince=100;
  room.game.remaining=30000;
  assert.equal(voiceConfig(room,registry,{},100)(101),null);
  room.syncRooms=true;
  assert.equal(voiceConfig(room,registry,{},100)(101),null);
  room.voice=true;
  const voice=id();
  const config=voiceConfig(room,registry,{hunters:{voice}},100);
  assert.deepEqual(config(101).channels,new Set([voice,registry["team-1"].voice,registry["team-2"].voice]));
  assert.equal(config(20100),null);
  assert.equal(voiceConfig(room,registry,{},29999)(30100),null);
});
