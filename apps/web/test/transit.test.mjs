import test from "node:test";
import assert from "node:assert/strict";
import {interchanges,sections,loop} from "../src/transitData.ts";
import {railSource,routeColor,stationPaint,yamanote} from "../src/railStyle.ts";

test("地下鉄13路線に駅と線形があり、乗換駅を路線別に探せる",()=>{
  assert.equal(loop.length,31);
  assert.deepEqual(loop[0],loop[30]);
  const routes=Object.keys(sections);
  assert.equal(routes.filter(r=>r.startsWith("東京メトロ ")).length,9);
  assert.equal(routes.filter(r=>r.startsWith("都営地下鉄 ")).length,4);
  for(const route of routes){
    assert(sections[route].every(segment=>segment.length>1));
    assert(Object.values(interchanges).some(([,lines])=>lines.includes(route)));
  }
  assert.deepEqual(interchanges["六本木"][1],["東京メトロ 日比谷線","都営地下鉄 大江戸線"]);
  assert.equal(interchanges["大手町"][1].length,5);
  for(const [[x,y],lines] of Object.values(interchanges)){
    assert(x>139.67 && x<139.81 && y>35.59 && y<35.76);
    assert(lines.every(line=>routes.includes(line)));
  }
});


test("全16路線に固有の色があり、乗換駅のリングと単一路線の駅に同じ色を使う",()=>{
  const names=[yamanote,...Object.keys(sections)];
  assert.equal(new Set(names.map(routeColor)).size,16);
  for(const name of names) assert.notEqual(routeColor(name),routeColor(""));
  assert.equal(routeColor("JR 中央線快速"),routeColor("JR 中央線"));
  assert.equal(routeColor("JR 中央・総武線各駅停車"),routeColor("JR 総武線"));
  const lines=interchanges["大手町"][1];
  const ring=stationPaint(lines,"");
  assert(ring.includes("conic-gradient"));
  for(const line of lines){
    assert(ring.includes(routeColor(line)));
    assert.equal(stationPaint(lines,line),routeColor(line));
  }
  assert.equal(stationPaint([yamanote],""),routeColor(yamanote));
});

test("目黒〜白金高輪の共用区間で南北線と三田線が左右に並び、絞り込みで元に戻る",()=>{
  const all=railSource(sections,"").features;
  const n="東京メトロ 南北線",m="都営地下鉄 三田線";
  const shared=all.filter(a=>a.properties.route===n && all.some(b=>
    b.properties.route===m && JSON.stringify(a.geometry)===JSON.stringify(b.geometry)));
  assert(shared.length>=5);
  for(const a of shared){
    const b=all.find(b=>b.properties.route===m && JSON.stringify(a.geometry)===JSON.stringify(b.geometry));
    assert.equal(a.properties.offset,1);
    assert.equal(b.properties.offset,-1);
    assert.notEqual(a.properties.color,b.properties.color);
  }
  const single=railSource(sections,m).features;
  assert.equal(single.length,sections[m].length);
  assert(single.every(f=>f.properties.route===m && f.properties.offset===0));
});
