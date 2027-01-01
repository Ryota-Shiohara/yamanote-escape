import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import test from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { collection, connect, credentials, nowSeconds } from "./session.js";
import { issue, inspect } from "./admin.js";
import { ingest } from "./index.js";

assert.match(process.env.FIRESTORE_EMULATOR_HOST, /^127\.0\.0\.1:\d+$/);
const db = connect();
const basic = ({ id, password }) => "Basic " + Buffer.from(id + ":" + password).toString("base64");
const point = tst => ({ _type: "location", lat: 0.01, lon: -0.02, tst, acc: 17, batt: 62 });
const ref = device => db.collection(collection).doc(device.id);
test.after(() => db.terminate());

test("同意と有効期間を必須にする", async () => {
  await assert.rejects(issue(db, 5, false));
  await assert.rejects(issue(db, 121, true));
  assert.equal(credentials("Basic ZGVtbzpmaXh0dXJl"), undefined);
});

test("実際の HTTP 経路で認証、重複、同意撤回、削除を確認する", async t => {
  const child = spawn(process.execPath, ["node_modules/@google-cloud/functions-framework/build/src/main.js", "--target=owntracks", "--port=8877"], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  let logs = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", chunk => { logs += chunk; });
  t.after(async () => {
    if (child.exitCode === null) {
      const exited = once(child, "exit");
      child.kill();
      await exited;
    }
  });
  const url = "http://127.0.0.1:8877/";
  for (let i = 0; i < 100 && !logs.includes("URL:"); i++) {
    assert.equal(child.exitCode, null);
    await sleep(100);
  }
  const now = nowSeconds();
  const a = await issue(db, 5, true, now - 60);
  const b = await issue(db, 5, true, now - 60);
  const post = async (device, body, status) => {
    const res = await fetch(url, {
      method: "POST", headers: { authorization: basic(device), "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    assert.equal(res.status, status);
    assert.equal(await res.text(), "[]");
  };
  assert.equal((await fetch(url)).status, 405);
  assert.equal((await fetch(url, {method: "POST"})).status, 401);
  await post({id: a.id, password: b.password}, point(now), 401);
  await post(a, {...point(now), lat: 100}, 400);
  await post(a, point(now - 61), 200);
  await post(a, {_type: "transition"}, 200);
  assert.equal((await inspect(db, a.id)).count, 0);
  await post(a, {...point(now - 10), tid: "unused"}, 200);
  await post(a, point(now - 10), 200);
  await post(a, point(now - 11), 200);
  const saved = (await ref(a).get()).data();
  assert.equal(saved.count, 1);
  assert.equal(saved.latest.measuredAt, now - 10);
  assert.equal(saved.latest.tid, undefined);
  assert.equal(saved.expiresAt.seconds, a.end);
  assert.ok(!JSON.stringify(saved).includes(a.password));
  assert.equal((await inspect(db, b.id)).count, 0);
  await ref(a).update({consent:false});
  await post(a, point(now), 403);
  assert.equal((await inspect(db, a.id)).count, 1);
  assert.deepEqual(await inspect(db, a.id, true), { deleted:true });
  await post(a, point(now), 401);
  assert.equal((await ref(a).get()).exists, false);
  await inspect(db, b.id, true);
  assert.ok(!logs.includes(a.password) && !logs.includes(basic(a)) && !logs.includes("0.01"));
});

test("同時到着時の最新位置、失効時刻、再試行時の期限を検証する", async () => {
  const start = nowSeconds() - 20;
  const d = await issue(db, 1, true, start);
  const auth = credentials(basic(d));
  const send = (offset, arrival = start + 20, clock = arrival) =>
    ingest(db, auth, point(start + offset), arrival, () => clock);
  await Promise.all([send(12), send(11), send(12)]);
  const latest = (await ref(d).get()).data();
  assert.equal(latest.latest.measuredAt, start + 12);
  assert.ok(latest.count <= 2);
  assert.equal(await send(13, d.end), 403);
  assert.equal(await send(13, d.end - 1, d.end), 403);
  assert.equal((await inspect(db, d.id)).count, latest.count);
  await Promise.all([send(14), inspect(db, d.id, true)]);
  assert.equal((await ref(d).get()).exists, false);
});

test("検証を拒否、停止、異常終了した場合の資格削除と非公開化", async () => {
  const { EventEmitter } = await import("node:events");
  const { windowSession } = await import("./trial.js");
  for (const mode of ["cancel", "stop", "error"]) {
    const terminal = new EventEmitter();
    terminal.question = async () => mode === "cancel" ? "no" : "open-trial";
    terminal.close = () => terminal.emit("close");
    terminal[Symbol.asyncIterator] = async function* () {
      if (mode === "error") throw new Error("fixture");
      yield "";
      yield "stop";
    };
    let id;
    const changes = [];
    const run = windowSession({
      db: connect(), terminal, url: "https://example.invalid", minutes: 1,
      access: open => changes.push(open), isPublic: () => changes.at(-1) === true,
      write: (label, value) => { if (label === "端末ID（緊急削除用）") id = value; },
    });
    if (mode === "error") await assert.rejects(run, /fixture/);
    else await run;
    assert.deepEqual(changes, mode === "cancel" ? [] : [true, false]);
    if (mode !== "cancel") assert.equal((await inspect(db, id)).exists, false);
  }
});

test("iOS の一時設定を読み込んで認証し、停止・例外でファイルと資格を破棄する", async t => {
  const { EventEmitter } = await import("node:events");
  const { mkdtempSync, readFileSync, statSync, readdirSync, rmdirSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { windowSession } = await import("./trial.js");
  const directory = mkdtempSync(tmpdir() + "/otrc-");
  t.after(() => rmdirSync(directory));
  for (const fail of [false, true]) {
    const terminal = new EventEmitter();
    terminal.question = async () => "open-trial";
    terminal.close = () => terminal.emit("close");
    let file, id, open = false;
    const output = [];
    terminal[Symbol.asyncIterator] = async function* () {
      assert.equal(statSync(file).mode & 0o777, 0o600);
      const c = JSON.parse(readFileSync(file, "utf8"));
      assert.equal(c._type, "configuration");
      assert.equal(c.url, "https://example.invalid/");
      assert.equal(c.mode, 3);
      assert.equal(c.monitoring, 0);
      assert.equal(c.extendedData, false);
      assert.ok(c.auth && c.usePassword && !output.includes(c.password));
      id = c.username;
      const now = nowSeconds();
      const auth = credentials(basic({ id, password: c.password }));
      assert.equal(await ingest(db, auth, point(now), now), 200);
      assert.equal((await inspect(db, id)).count, 1);
      if (fail) throw new Error("fixture");
      yield "stop";
    };
    const run = windowSession({
      db: connect(), terminal, url: "https://example.invalid", minutes: 1, ios: true, directory,
      access: value => { open = value; }, isPublic: () => open,
      write: (...args) => {
        output.push(...args);
        if (args[0].startsWith("iPhone")) file = args[1];
      },
    });
    if (fail) await assert.rejects(run, /fixture/);
    else await run;
    assert.deepEqual(readdirSync(directory), []);
    assert.equal(open, false);
    assert.equal((await inspect(db, id)).exists, false);
  }
});

test("ゲーム専用の同意・開催期間・停止中の再送・撤回・世代を検証",async()=>{
  const event=db.doc("events/ye-001");
  const roomId="a".repeat(32);
  const room=event.collection("testGames").doc(roomId);
  const now=nowSeconds();
  const device=await issue(db,10,true,now-60);
  const session=event.collection(collection).doc(device.id);
  const data=(await ref(device).get()).data();
  await ref(device).delete();
  await session.create({...data,round:"one",roomId,owner:"test"});
  const send=(t=now)=>ingest(db,credentials(basic(device)),point(t),now,()=>now,true);
  const start=(now-10)*1000;
  const settings={gps:true,round:"one",published:[{members:["test"]}],devices:{test:device.id},minutes:10};
  await room.set(settings);
  assert.equal(await send(),403);
  await room.update({scheduled:start});
  assert.equal(await send(now-8),200);
  await room.set({...settings,activeFrom:start,game:{remaining:60000,runningSince:null}});
  assert.equal(await send(),403);
  await room.update({activeFrom:(now-2)*1000,game:{remaining:60000,runningSince:(now-2)*1000}});
  assert.equal(await send(now-5),200);
  assert.equal((await session.get()).get("count"),1);
  assert.equal(await send(),200);
  assert.equal((await session.get()).get("count"),2);
  await room.update({round:"two"});
  assert.equal(await send(),403);
  await room.update({round:"one","game.end":"manual"});
  assert.equal(await send(),403);
  await session.set({active:false,consent:false});
  assert.equal(await send(),401);
});

test("端末ごとに公開間隔を分け、共有に同意していない資格を拒否",async()=>{
  const event=db.doc("events/ye-001");
  const roomId="b".repeat(32);
  const now=nowSeconds();
  const device=await issue(db,10,true,now-60);
  const data=(await ref(device).get()).data();
  await ref(device).delete();
  const session=event.collection(collection).doc(device.id);
  await session.create({...data,round:"two",roomId,owner:"user"});
  await event.collection("testGames").doc(roomId).create({
    share:true,fine:50,format:"station",gps:true,round:"two",published:[{members:["user"]}],devices:{user:device.id},
    minutes:10,scheduled:(now-30)*1000,
  });
  const send=t=>ingest(db,credentials(basic(device)),point(t),t,()=>t,true);
  assert.equal(await send(now),403);
  await session.update({share:true});
  assert.equal(await send(now),403);
  await session.update({fine:50});
  assert.equal(await send(now),403);
  await session.update({format:"station"});
  for(const offset of [0,6,11,19]) assert.equal(await send(now+offset),200);
  const slots=(await session.get()).get("slots");
  assert.equal(slots[10].measuredAt,now+11);
  assert.equal(slots[15].measuredAt,now+19);
  assert.equal(slots[60].measuredAt,now);
});
