import assert from "node:assert/strict";

const url = "http://127.0.0.1:5001/demo-yamanote-escape/asia-northeast1/owntracksLab";
const tst = Math.floor(Date.now() / 1000) - 10;
const sample = { _type: "location", lat: 0.01, lon: -0.02, tst, acc: 12, batt: 85 };
async function check(body, status, result, auth = "demo:fixture") {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Basic " + Buffer.from(auth).toString("base64"),
    },
    body: JSON.stringify(body),
  });
  assert.equal(response.status, status);
  assert.equal(response.headers.get("X-Lab-Result"), result);
  if (result) assert.deepEqual(await response.json(), []);
  console.log(status, result ?? "unauthorized");
}
await check(sample, 401, null, "wrong");
await check(sample, 200, "accepted");
await check(sample, 200, "duplicate");
await check({ ...sample, tst: tst - 60 }, 200, "older");
await check({ ...sample, tst: tst - 3600 }, 200, "outside");
await check({ ...sample, lat: 91 }, 400, "invalid");
await check({ _type: "transition" }, 200, "ignored");
