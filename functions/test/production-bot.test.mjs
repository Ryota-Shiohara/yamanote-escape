import test from "node:test";
import assert from "node:assert/strict";
import {layout,reconcile,required,Problem,validateRoleBinding,compareRoles,voiceRoutes} from "../../services/voice/layout.mjs";
import {authorize,commands} from "../../services/voice/commands.mjs";
import {prepare} from "../scripts/bot-events.mjs";
import {advance} from "../lib/game.js";

const guild="1",staff="2",bot="3";
const users=[1,2,3,4].map(i=>"discord:1000000000000000"+i);
const published=[{id:"one",hunter:true,members:users.slice(0,2)},{id:"two",hunter:false,members:users.slice(2)}];
function fixture(){
  const roles=[{id:guild,permissions:"0",position:0},{id:staff,position:5},{id:"4",permissions:String(required),position:4}];
  const channels=[],members=Object.fromEntries(users.map(uid=>[uid.slice(8),{roles:[]}]));
  members[bot]={roles:["4"]};
  let seq=10;
  const writes=[];
  const api={
    async get(path){
      if(path.endsWith("/roles"))return roles;
      if(path.endsWith("/channels"))return channels;
      return members[path.split("/").at(-1)];
    },
    async post(path,{body}){
      const row={...body,id:String(++seq),position:1};
      (path.endsWith("/roles")?roles:channels).push(row);
      writes.push(path);
      return row;
    },
    async put(path){writes.push("+"+path);members[path.split("/").at(-3)].roles.push(path.split("/").at(-1));},
    async delete(path){
      writes.push("-"+path);
      const row=members[path.split("/").at(-3)];
      row.roles=row.roles.filter(r=>r!==path.split("/").at(-1));
    }
  };
  const state={ids:{}},plan={published};
  const run=(apply=true,archive=false)=>reconcile({api,staff,bot,guild,plan,users,state,apply,archive,save:async()=>{}});
  return {plan,state,run,channels,members,writes,roles};
}
test("下書きは部屋を作らず、プレビューは書き込まない",async()=>{
  assert.equal(layout({draft:published}).rooms.length,26);
  const {run,writes}=fixture();
  assert.ok((await run(false)).length);
  assert.equal(writes.length,0);
});
test("逃走者専用のカテゴリ・テキスト・VC、再実行、捕獲、訂正、終了",async()=>{
  const {run,state,channels,members,plan,writes}=fixture();
  await run();
  const ids=state.ids;
  for(const key of ["cat_runner","runnerChat","runnerVC"]){
    const acl=channels.find(c=>c.id===ids[key]).permission_overwrites;
    assert.deepEqual(acl.map(o=>o.id),[guild,ids.runner,bot]);
    assert.ok(Number(acl[0].deny)&1024);
  }
  assert.deepEqual(await run(),[]);
  const row=members[users[2].slice(8)];
  assert.ok(row.roles.includes(ids.runner));
  writes.length=0;
  plan.game={caught:[1]};
  await run();
  assert.deepEqual(writes.map(p=>p[0]),["-","-","+","+"]);
  assert.ok(!row.roles.includes(ids.runner)&&row.roles.includes(ids.hunter)&&row.roles.includes(ids.team_two));
  plan.game.caught=[];
  await run();
  assert.ok(row.roles.includes(ids.runner)&&!row.roles.includes(ids.hunter));
  await run(true,true);
  assert.deepEqual(row.roles,[]);
});
test("本番VCの入室先を対応するテキストに割り当て、手動管理や権限変更を除外",async()=>{
  const f=fixture();await f.run();
  const ids={...f.state.ids,everyone:guild,staff,bot};
  const rooms=layout(f.plan,{...f.state.numbers}).rooms;
  const routes=manual=>voiceRoutes(rooms,ids,manual,f.channels);
  const expected={allVC:"feed",chatVC:"chat",staffVC:"staffChat",runnerVC:"runnerChat",hunterVC:"hunterChat",team_oneVC:"team_oneChat"};
  for(const [source,target] of Object.entries(expected))assert.equal(routes([]).get(ids[source]).target.key,target);
  assert.equal(routes(["runner"]).has(ids.hunterVC),false);
  assert.equal(routes(["runnerChat"]).has(ids.runnerVC),false);
  assert.equal(routes(["cat_game"]).has(ids.allVC),false);
  f.channels.find(c=>c.id===ids.team_oneChat).permission_overwrites=[];
  assert.equal(routes([]).has(ids.team_oneVC),false);
});
test("公開範囲の変更は書き込み前に拒否、手動管理中は上書きしない",async()=>{
  const {run,state,channels,writes}=fixture();
  await run();
  writes.length=0;
  channels.find(c=>c.id===state.ids.runnerChat).permission_overwrites=[];
  await assert.rejects(run(),Problem);
  assert.equal(writes.length,0);
  state.manual=["runnerChat"];
  await run();
  assert.equal(writes.length,0);
});
test("既存の参加者ロールが未登録なら登録方法を示して書き込まない",async()=>{
  const f=fixture();
  f.roles.push({id:"100000000000000001",name:"参加者",permissions:"0",position:1,managed:false});
  await assert.rejects(f.run(),/参加者.*未登録.*setup bind.*player/);
  assert.equal(f.writes.length,0);
});
test("登録済みロールの名前・権限・順位・削除を区別する",async()=>{
  const f=fixture();await f.run();f.writes.length=0;
  const role=f.roles.find(r=>r.id===f.state.ids.player);
  role.permissions="1024";await assert.rejects(f.run(),/サーバー権限/);role.permissions="0";
  role.position=5;await assert.rejects(f.run(),/Botより下/);role.position=1;
  role.name="別名";await assert.rejects(f.run(),/ロール名/);role.name="参加者";
  f.roles.splice(f.roles.indexOf(role),1);await assert.rejects(f.run(),/見つかりません/);
  assert.equal(f.writes.length,0);
});
test("既存ロールの明示登録は安全な対象に限り、削除済みIDから復旧できる",()=>{
  const id="100000000000000001",oldId="100000000000000002";
  const roles=[{id:guild,position:0},{id:"4",position:4},{id,position:1,name:"参加者",permissions:"0",managed:false}];
  const args={key:"player",id,oldId,roles,member:{roles:["4"]},guild,staff,bot,names:{player:"参加者"},registered:{player:oldId}};
  assert.doesNotThrow(()=>validateRoleBinding(args));
  assert.throws(()=>validateRoleBinding({...args,roles:[...roles,{id:oldId}]}),/登録済み/);
  assert.throws(()=>validateRoleBinding({...args,registered:{runner:id}}),/使用中/);
  assert.throws(()=>validateRoleBinding({...args,roles:roles.map(r=>r.id===id?{...r,position:5}:r)}),/順序/);
  assert.throws(()=>validateRoleBinding({...args,roles:roles.map(r=>r.id===id?{...r,permissions:"8"}:r)}),/権限/);
});
test("同順位のロールはIDが小さい方を上位とし、安全な場合だけ同期する",async()=>{
  const f=fixture();
  const player="1587690398263025774",botRole="100000000000000001";
  f.roles.find(r=>r.id==="4").id=botRole;
  f.roles.find(r=>r.id===botRole).position=1;
  f.members[bot].roles=[botRole];
  f.roles.push({id:player,name:"参加者",position:1,permissions:"0",managed:false});
  f.state.ids.player=player;
  assert.ok(compareRoles(f.roles.find(r=>r.id===botRole),f.roles.find(r=>r.id===player))>0);
  await f.run();
  assert.ok(f.members[users[0].slice(8)].roles.includes(player));
  f.roles.find(r=>r.id===botRole).id="1999999999999999999";
  f.members[bot].roles=["1999999999999999999"];
  f.writes.length=0;
  await assert.rejects(f.run(),/Botより下/);
  assert.equal(f.writes.length,0);
});
test("運営ロールとの同順位もID順で判定する",async()=>{
  const f=fixture();
  f.roles.find(r=>r.id===staff).position=4;
  await f.run(false);
  f.roles.find(r=>r.id===staff).id="9";
  await assert.rejects(reconcile({api:{get:async path=>path.endsWith("/roles")?f.roles:path.endsWith("/channels")?f.channels:f.members[bot]},guild,bot,staff:"9",plan:f.plan,users,state:f.state,save:async()=>{}}),/権限と順序/);
});
test("再公開で外れたチームのロールを解除し、残るチーム番号は維持",async()=>{
  const {run,state,plan,members}=fixture();
  await run();
  plan.published=[published[1]];
  await run();
  assert.deepEqual(members[users[0].slice(8)].roles,[state.ids.player]);
  assert.equal(state.numbers.team_two,2);
});
test("運営コマンドは運営だけ、参加者コマンドは登録者だけ",()=>{
  for(const name of ["setup","sync","bot","emergency"])
    assert.throws(()=>authorize(name,{roles:[]},staff,true),Problem);
  assert.throws(()=>authorize("score",{roles:[staff]},staff,false),Problem);
  authorize("team",{roles:[]},staff,true);
  assert.equal(new Set(commands.map(c=>c.name)).size,commands.length);
});
test("進行・残り時間・結果は重複せず本番文面で送る",()=>{
  const state={numbers:{team_one:1,team_two:2}};
  const game=advance(undefined,published,{command:"start",minutes:11},0);
  const enabled=["start","end","timeLeft","result"];
  for(const now of [0,0,60001,60002,660001,660002])prepare(state,{published,game},enabled,now);
  assert.deepEqual(state.queue.map(m=>m.room),["feed","feed","result"]);
  assert.ok(state.queue.every(m=>!m.text.includes("テスト")));
});
