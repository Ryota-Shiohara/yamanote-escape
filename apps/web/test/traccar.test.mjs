import test from "node:test";
import assert from "node:assert/strict";
import {setupUri,traccarServer} from "../src/traccar.ts";

test("Traccarの設定URIはサーバーURLと本人用IDを分離して渡す",()=>{
  const id="demo.sample-_";
  const uri=new URL(setupUri(id));
  assert.equal(uri.protocol,"org.traccar.client:");
  assert.equal(uri.host,"config");
  assert.equal(new URL(traccarServer).pathname,"/owntracks/game/traccar");
  assert.equal(new URL(traccarServer).search,"");
  assert.deepEqual(Object.fromEntries(uri.searchParams),{
    url:traccarServer,id,accuracy:"medium",interval:"60",distance:"50",
    stop_detection:"true",buffer:"true",wakelock:"false",
  });
});
