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
