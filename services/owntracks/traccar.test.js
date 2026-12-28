import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { Firestore } from "@google-cloud/firestore";
import { http } from "@google-cloud/functions-framework";
import { getTestServer } from "@google-cloud/functions-framework/testing";
import { owntracks } from "./index.js";
import { digest, nowSeconds } from "./session.js";

test("Traccarのフォーム受信も試合の端末認証・同意・時刻制限を通す", async t => {
  const now = nowSeconds();
  const device = "a".repeat(32), secret = "s".repeat(43);
  const trial = {
    hash: digest(secret).toString("hex"), consent: true, active: true, owner: "user",
    roomId: "b".repeat(32), round: "test", start: now-60, end: now+600,
    count: 0, maxGap: 0, maxDelay: 0,
  };
  const room = {
    gps: true, round: trial.round, devices: {user: device}, published: [{members:["user"]}],
    scheduled: trial.start*1000, minutes: 10,
  };
  const path = "events/ye-001/owntracksTrials/"+device;
  const docs = {[path]: trial, ["events/ye-001/testGames/"+trial.roomId]: room};
  t.mock.method(Firestore.prototype, "runTransaction", fn => fn({
    get: ref => ({data: () => structuredClone(docs[ref.path])}),
    update: (ref, data) => Object.assign(docs[ref.path], data),
  }));
  http("testTraccar", owntracks);
  const server = getTestServer("testTraccar").listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const url = "http://127.0.0.1:"+server.address().port+"/game/traccar";
  const send = async (fields={}, suffix="") => {
    const body = new URLSearchParams({
      id: device+"."+secret, lat:"0.01", lon:"-0.02", timestamp:String(now),
      accuracy:"17.5", batt:"62", ...fields,
    });
    return (await fetch(url+suffix, {method:"POST", body})).status;
  };
  assert.equal(await send({}, "?x=1"), 404);
  assert.equal(await send({id:device}), 401);
  assert.equal(await send({id:device+"."+"z".repeat(43)}), 401);
  assert.equal(await send({lat:""}), 400);
  assert.equal(await send({batt:"101"}), 400);
  assert.equal(await send(), 200);
  assert.equal(trial.latest.latitude, 0.01);
  assert.equal(trial.latest.longitude, -0.02);
  assert.equal(trial.latest.accuracy, 17.5);
  assert.equal(trial.latest.battery, 62);
  assert.equal(await send(), 200);
  assert.equal(await send({timestamp:String(now-10)}), 200);
  room.minutes = 0;
  assert.equal(await send(), 403);
  room.minutes = 10;
  trial.consent = false;
  assert.equal(await send(), 403);
  assert.equal(trial.count, 1);

  // 試合に所属しないデモ端末は有効な同意と短い期限が必要。
  const demo={...trial, demoGps:true, consent:true, count:0};
  delete demo.roomId;
  delete demo.latest;
  docs[path]=demo;
  assert.equal(await send(),200);
  assert.equal(demo.latest.battery,62);
  assert.equal(demo.slots,undefined);
  demo.consent=false;
  assert.equal(await send(),403);
  demo.consent=true;
  demo.end=now;
  assert.equal(await send(),403);
});
