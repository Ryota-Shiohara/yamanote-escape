import assert from "node:assert/strict";
import test from "node:test";

const host = process.env.FIRESTORE_EMULATOR_HOST;
assert.match(host, /^127\.0\.0\.1:\d+$/);
const url = `http://${host}/v1/projects/demo-yamanote-escape/databases/(default)/documents/events/fixture`;

test("LOG UP撮影地点・提出台帳・追跡端末に直接アクセスできない",async()=>{
  for(const path of ["logUpRounds/00500000/logUpLocations/a","setup/teams","resultRuns/1","resultRuns/1/blocks/0","setup/results","positionHistory/fixture","gameEvents/a","owntracksTrials/a"]){
    assert.equal((await fetch(url+"/"+path)).status,403);
  }
});

for (const method of ["GET", "PATCH"]) {
  test(`匿名の ${method} を拒否する`, async () => {
    const response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: method === "PATCH" ? JSON.stringify({ fields: {} }) : undefined,
    });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error.status, "PERMISSION_DENIED");
  });
}
