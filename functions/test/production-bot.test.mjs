import test from "node:test";
import assert from "node:assert/strict";
import {layout,reconcile,required,Problem} from "../../services/voice/layout.mjs";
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
