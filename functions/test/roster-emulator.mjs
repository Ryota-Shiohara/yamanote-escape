import assert from "node:assert/strict";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { firestoreRoster } from "../lib/roster.js";

assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? "", /^127\.0\.0\.1:\d+$/);
const db = getFirestore(initializeApp({ projectId: "demo-yamanote-escape" }));
try {
  const store = firestoreRoster(db);
  const uid = "discord:100000000000000001";
  const person = {name:"参加者A", username:"fixture"};
  assert.equal(await store.registered(uid), false);
  await Promise.all([store.register(uid, person), store.register(uid, person)]);
  await store.register(uid, { ...person, name:"再試行" });
  assert.equal(await store.registered(uid), true);
  assert.deepEqual(await store.list(), [person]);
} finally {
  await db.terminate();
}
