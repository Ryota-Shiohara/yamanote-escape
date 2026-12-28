import test from "node:test";
import assert from "node:assert/strict";
import {fieldStyle} from "../src/fieldStyle.ts";
import {boundary} from "../../../functions/src/fieldData.ts";

test("背景は道路・水域・拡大時の建物に絞り、フィールド境界をマスクの穴として使う",()=>{
  const {sources,layers}=fieldStyle(boundary);
  assert.equal(sources.gsi.type,"vector");
  assert.deepEqual(new Set(layers.filter(l=>l.source==="gsi").map(l=>l["source-layer"])),
    new Set(["road","waterarea","river","building"]));
  assert(!layers.some(l=>l.type==="symbol" || l.type==="raster"));
  const buildings=layers.find(l=>l.id==="buildings");
  assert.equal(buildings.minzoom,15);
  assert.equal(buildings.type,"fill");
  const [outer,hole]=sources.outside.data.coordinates;
  assert.deepEqual(outer[0],outer.at(-1));
  assert.deepEqual(hole[0],hole.at(-1));
  assert.deepEqual(hole,sources.loop.data.coordinates);
  assert.deepEqual(hole,boundary);
  const ids=layers.map(l=>l.id);
  assert(ids.indexOf("arterial")<ids.indexOf("outside"));
  assert(ids.indexOf("outside")<ids.indexOf("edge"));
  assert(ids.indexOf("edge")<ids.indexOf("rail"));
});

import {constrainCenter} from "../src/fieldCamera.ts";
test("地図中心は内部ならそのまま、凹部や遠方では最寄りの境界まで",()=>{
  const ring=[[0,0],[3,0],[3,1],[1,1],[1,3],[0,3],[0,0]];
  assert.deepEqual(constrainCenter(.5,2,ring),[.5,2]);
  assert.deepEqual(constrainCenter(1.1,2,ring),[1,2]);
  assert.deepEqual(constrainCenter(-10,-5,ring),[0,0]);
  assert.deepEqual(constrainCenter(1,1,ring),[1,1]);
  assert.deepEqual(constrainCenter(139.73,35.68,boundary),[139.73,35.68]);
});
