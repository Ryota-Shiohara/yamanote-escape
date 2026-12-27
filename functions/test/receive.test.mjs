import assert from "node:assert/strict";
import test from "node:test";
import { receive } from "../lib/receive.js";

const session = { active: true, consent: true, start: 100, end: 200 };
const location = { _type: "location", tst: 120, lat: 0, lon: 0 };

test("測位時刻と受信時刻を分け、必要な項目だけを取り出す", () => {
  const result = receive({ ...location, batt: 0, acc: 5, tid: "XX" }, session, 150);
  assert.deepEqual(result, {
    result: "accepted",
    fix: { measuredAt: 120, receivedAt: 150, latitude: 0, longitude: 0, accuracy: 5, battery: 0 },
  });
});

test("開始時刻は含み、精度と電池残量は省略できる", () => {
  assert.equal(receive({ ...location, tst: 100 }, session, 100).result, "accepted");
});

test("同意撤回、中断、開催前、終了後は受け取らない", () => {
  for (const state of [{ active: false }, { consent: false }]) {
    assert.equal(receive(location, { ...session, ...state }, 150).result, "closed");
  }
  for (const now of [99, 200, 201]) {
    assert.equal(receive(location, session, now).result, "closed");
  }
});

test("開催前の測位と未来時刻を破棄する", () => {
  for (const tst of [99, 151]) {
    assert.equal(receive({ ...location, tst }, session, 150).result, "outside");
  }
});

test("再送と到着順の逆転で最新位置を戻さない", () => {
  assert.equal(receive(location, session, 150, 120).result, "duplicate");
  assert.equal(receive(location, session, 150, 121).result, "older");
  assert.equal(receive(location, session, 150, 119).result, "accepted");
});

test("形式と値域を検証する", () => {
  for (const body of [null, [], {}, "location", { _type: "location" }]) {
    assert.equal(receive(body, session, 150).result, "invalid");
  }
  for (const patch of [{ lat: -91 }, { lon: 181 }, { acc: -1 }, { batt: 101 },
    { tst: 120.5 }, { lat: null }, { lon: "0" }, { tst: undefined }]) {
    assert.equal(receive({ ...location, ...patch }, session, 150).result, "invalid");
  }
});
