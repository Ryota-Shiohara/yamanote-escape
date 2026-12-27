import {test} from "node:test";
import assert from "node:assert/strict";
import {runnerGrid,visible,interval,metres,policy} from "../lib/visibility.js";
const sides=[
  {hunter:true,members:["h1","h2"]},
  {hunter:false,members:["r1","r2"]},
  {hunter:false,members:["r3"]},
];
const point=(i,measuredAt=990,accuracy=20)=>({latitude:35.684+i*.001,longitude:139.713+i*.002,accuracy,measuredAt,receivedAt:measuredAt});
function feeds() {
  return new Map(sides.flatMap(s=>s.members).map((uid,i)=>[uid,{slots:Object.fromEntries(
    [10,15,30,45,60,120].map(seconds=>[seconds,point(i)]))}]));
}
const show=(user,source=feeds(),admin=false)=>visible(sides,source,user,admin,1000,100,(_team,_epoch,extended)=>runnerGrid(500,true,1,extended));
test("所属外へは何も返さず鬼同士のみ個人別詳細、逃走側は広域",()=>{
  assert.deepEqual(show("guest"),[]);
  const hunters=show("h1");
  assert.deepEqual(hunters.map(m=>m.radius),[0,0,708,708]);
  const runners=show("r1");
  assert.deepEqual(runners.map(m=>m.radius),[4243,4243,0,708]);
  assert(!JSON.stringify(runners).includes("accuracy"));
  assert(!JSON.stringify(runners).includes("h1"));
  assert.deepEqual(show("admin",feeds(),true).map(m=>m.radius),[0,0,0,0,0]);
});
test("ペアの選択は鮮度と精度で変化し、受信した最新値は直接返さない",()=>{
  const data=feeds();
  data.get("r1").latest=point(60);
  data.get("r1").slots[10]=point(40,980,2);
  const marker=show("r1",data).find(m=>m.team===1);
  assert.equal(marker.point[0],point(3).longitude);
  assert.equal(metres(point(1),point(1)),0);
  data.get("r1").slots[10]=point(40,990,2);
  assert.equal(show("r1",data).find(m=>m.team===1).point[0],point(40).longitude);
});
test("陣営別の更新間隔、古い測位と再開前の測位の除外",()=>{
  assert.deepEqual([1,2,3,4,5,6,7,14].map(interval),[15,15,30,30,45,45,60,60]);
  const data=feeds();
  data.get("r3").slots[15]=point(1,1000-policy.hide);
  assert(!show("h1",data).some(m=>m.team===2));
  assert(show("r1",data).some(m=>m.team===2));
  assert.deepEqual(visible(sides,data,"h1",false,1000,999,()=>500),[]);
});
test("ペアの精度・鮮度・両端末の継続確認後だけ補正",()=>{
  const data=feeds();
  const a=data.get("r1"), b=data.get("r2");
  a.latest=point(1); b.latest=point(10);
  a.separatedSince=800;
  assert.equal(show("h1",data).find(m=>m.team===1).radius,708);
  b.separatedSince=880;
  assert.equal(show("h1",data).find(m=>m.team===1).radius,142);
  a.latest=point(1,800);
  assert.equal(show("h1",data).find(m=>m.team===1).radius,708);
  a.latest=point(1,990,5000);
  assert.equal(show("h1",data).find(m=>m.team===1).radius,708);
});

test("50m・200mは選んだ場合の鬼向け抽選だけに追加し、離脱による補正で粗くしない",()=>{
  const sizes=(fine,hunter)=>[0,1,2,3,4].map(i=>runnerGrid(fine,hunter,i,false));
  assert.deepEqual(sizes(50,true),[2000,1000,500,200,50]);
  assert.deepEqual(sizes(200,true),[2000,1000,500,200,2000]);
  assert.deepEqual(sizes(50,false),sizes(500,true));
  assert.equal(runnerGrid(50,true,4,true),50);
  assert.equal(runnerGrid(500,true,0,true),200);
});
