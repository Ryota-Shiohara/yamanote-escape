import test from "node:test";
import assert from "node:assert/strict";
import {hint,inside,outside} from "../lib/field.js";
import {anchors,boundary,platforms,districts} from "../lib/fieldData.js";
import {stations} from "../lib/simulation.js";
import {visible} from "../lib/visibility.js";
const fix=(longitude,latitude)=>({longitude,latitude,accuracy:10,measuredAt:1000,receivedAt:1000});
const point=fix(139.73,35.686);
test("山手線30駅・境界上を逸脱扱いせず、古い点や精度不明は保留",()=>{
  assert.deepEqual(boundary.at(-1),boundary[0]);
  assert(inside(point,boundary));
  for(const station of stations) assert(platforms.some(([n,p])=>n===station && !outside(fix(...p),1000)),station);
  for(const p of boundary) assert(!outside(fix(...p),1000));
  const far=fix(139.65,35.69);
  assert(outside(far,1000));
  assert(!outside(far,1091));
  for(const accuracy of [undefined,120]) assert(!outside({...far,accuracy},1000));
  assert.equal(hint(far,"station"),undefined);
});
test("区と複数区は固定の代表点、同名の駅でも実測の座標や距離を返さない",()=>{
  const ward=hint(point,"ward");
  assert.equal(ward.area,"新宿区");
  assert.equal(Object.keys(districts).length,12);
  for(const [name,point] of Object.entries(anchors)){
    const sample=fix(...point);
    if(["北区","中央区","目黒区","荒川区"].includes(name)) continue;
    assert(districts[name].some(r=>inside(sample,r)),name);
  }
  assert.deepEqual(hint(point,"group").wards,["新宿区","豊島区"]);
  assert.match(hint(point,"station").area,/四ツ谷駅/);
  for(const mode of ["station","ward","group"]){
    const m=hint(point,mode);
    assert.deepEqual(m,hint(fix(139.73001,35.68601),mode));
    assert.notDeepEqual(m.point,[point.longitude,point.latitude]);
  }
});
test("地名の抽選は鬼から逃走者に限定し、他の逃走者・所属外・運営で公開を区別",()=>{
  const sides=["h","a","b"].map(uid=>({hunter:uid==="h",members:[uid]}));
  const feeds=new Map([["a",{slots:{10:point,15:point,120:point}}]]);
  const show=(user,admin=false)=>visible(sides,feeds,user,admin,1000,900,()=>500,"mix",()=>"station");
  assert.equal(show("h")[0].station,true);
  assert.equal(show("b")[0].area,"500mメッシュ");
  assert.equal(show("a")[0].area,"詳細");
  assert.equal(show("admin",true)[0].area,"詳細");
  assert.deepEqual(show("guest"),[]);
});

test("品川〜高輪ゲートウェイで並行線を折り返さない",()=>{
  for(const y of [35.628,35.631,35.635,35.64]){
    const east=boundary.slice(1).filter(([x,b],i)=>x>139.737 && (b>y)!==(boundary[i][1]>y));
    assert.equal(east.length,1);
  }
});

test("田町・浜松町では駅を通る線に沿って内外を判定し、駅では警告しない",()=>{
  for(const name of ["田町","浜松町"]){
    const [, [x,y]]=platforms.find(([n])=>n===name);
    assert(!outside(fix(x,y),1000),name);
    // 駅の北西と南東に約7m。東側の並行線を拾うと両方とも内側になる。
    assert(inside(fix(x-.00005,y+.00005),boundary),name);
    assert(!inside(fix(x+.00005,y-.00005),boundary),name);
    assert(!outside(fix(x+.00005,y-.00005),1000),name);
    assert(outside(fix(x+.002,y-.002),1000),name);
  }
});
