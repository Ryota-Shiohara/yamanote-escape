import assert from "node:assert/strict";
import test from "node:test";

const host = process.env.FIRESTORE_EMULATOR_HOST;
assert.match(host, /^127\.0\.0\.1:\d+$/);
const url = `http://${host}/v1/projects/demo-yamanote-escape/databases/(default)/documents/events/fixture`;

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
