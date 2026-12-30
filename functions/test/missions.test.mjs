import test from "node:test";
import assert from "node:assert/strict";
import {visits,initialRule,active,reward,distance} from "../lib/missions.js";
import {inside} from "../lib/field.js";
import {boundary} from "../lib/fieldData.js";
import {parseRule} from "../lib/mission-store.js";
import {complete,prepare,simulate,parseSnapshot} from "../lib/simulation.js";

test("22地点は境界内で、各地点の模擬達成を先着1組だけ保存できる",()=>{
  assert.deepEqual(visits.map(m=>m.id),Array.from({length:22},(_,i)=>i+1));
  let s=simulate(prepare({name:"試遊",minutes:60,hunter:1,starts:[1,4,18],scenario:"waiting"}),"start");
  for(const {point,kind} of visits){
    const [longitude,latitude]=point;
    assert(inside({longitude,latitude},boundary));
    assert.equal(complete(s,1,kind),s);
    s=complete(s,0,kind);
    assert.equal(complete(s,0,kind),s);
    assert.equal(complete(s,2,kind),s);
  }
  assert.equal(parseSnapshot(s).activity.length,22);
});

test("公開期間・先着1組・手動公開待ちと距離",()=>{
  const r=parseRule({...initialRule,start:100,until:200});
  assert(!active(r,99));assert(active(r,100));assert(!active(r,200));
  assert(!active({...r,start:-1},150));
  assert.deepEqual([0,1,2].map(n=>reward(r,n)),[100,0,0]);
  for(const override of [{radius:0},{points:-1},{limit:0},{limit:2},{drop:1},{until:100},{drop:Infinity}])
    assert.throws(()=>parseRule({...r,...override}));
  assert(distance([139,35],{longitude:139,latitude:35.001})>100);
});


test("達成通知は指定サーバーで写真・位置を含めずメンションを無効化する",async()=>{
  const {notifyVisit}=await import("../lib/notices.js");
  const {firstEvent}=await import("../lib/discord.js");
  const channel="100000000000000001";
  const sent=[];
  const client={bot:"fixture",request:async(_,init)=>{
    if(init.method==="GET")return Response.json({id:channel,guild_id:firstEvent.guildId,type:0});
    sent.push(JSON.parse(init.body));
    return Response.json({});
  }};
  await notifyVisit(client,{channel,team:"TEAM 1",name:"時計広場",points:100,capturedAt:0,photo:"fixture",position:"fixture"});
  assert.deepEqual(sent,[{embeds:[{title:"ミッション達成",description:"TEAM 1　時計広場",color:0x12865c,
    fields:[{name:"獲得ポイント",value:"+100 pt",inline:true},{name:"撮影時刻",value:"09:00:00 JST",inline:true}]}],allowed_mentions:{parse:[]}}]);
});
