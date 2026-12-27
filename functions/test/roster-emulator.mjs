import assert from "node:assert/strict";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { prepare } from "../lib/simulation.js";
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
  assert.deepEqual((await store.teams.admin()).participants, [{ ...person, id: uid }]);
  const ids = [uid, "discord:2", "discord:3", "discord:4"];
  for (const key of ids.slice(1)) await store.register(key, { name:key, username:"demo" });
  const teams = [
    {id:"a",name:"TEAM 01",hunter:true,members:ids.slice(0,2)},
    {id:"b",name:"TEAM 02",hunter:false,members:ids.slice(2)},
  ];
  const api = store.teams;
  await api.edit({revision:0,teams}, false);
  assert.equal(await api.mine(uid), null);
  await assert.rejects(api.rename(uid, {revision:0,name:"fake"}));
  await assert.rejects(api.edit({revision:0,teams}, true));
  for (const members of [[uid], [uid,uid], [uid,ids[2]], [uid,"unknown"]]) {
    await assert.rejects(api.edit({revision:1,teams:[{...teams[0],members},teams[1]]}, true));
  }
  for (const hunter of [true,false]) {
    await assert.rejects(api.edit({revision:1,teams:teams.map(t=>({...t,hunter}))}, true));
  }
  await api.edit({revision:1,teams}, true);
  assert.equal((await api.mine(uid)).partner.name,ids[1]);
  const swap = [{...teams[0], members:[uid,ids[2]]},{...teams[1], members:[ids[1],ids[3]]}];
  await api.edit({revision:2,teams:swap}, false);
  assert.equal((await api.mine(uid)).partner.name,ids[1]);
  await api.rename(uid,{revision:1,name:"Star"});
  assert.equal((await api.mine(ids[1])).name,"Star");
  assert.equal((await api.mine(ids[2])).name,"TEAM 02");
  await assert.rejects(api.edit({revision:3,teams:swap},true));
  const plan = await api.admin();
  assert.equal(plan.draft[0].name,"Star");
  await api.edit({revision:plan.revision,teams:plan.draft},true);
  assert.equal((await api.mine(uid)).partner.name,ids[2]);
  assert.equal((await api.admin()).draft,null);
  const waiting = await api.live(uid,false);
  assert.equal(waiting.phase,"waiting");
  assert.equal(await api.live("other",false),null);
  const start = {revision:waiting.revision,command:"start",minutes:30};
  const results = await Promise.allSettled([api.control(uid,start),api.control(uid,start)]);
  assert.equal(results.filter(x=>x.status==="fulfilled").length,1);
  const live = await api.live("operator",true);
  assert.equal(live.phase,"running");
  await assert.rejects(store.register("late",person));
  await assert.rejects(api.edit({revision:live.revision,teams},true));
  await assert.rejects(api.rename(uid,{revision:(await api.admin()).publishedRevision,name:"late"}));
  const done = await api.control(uid,{revision:live.revision,command:"capture",target:1});
  assert.equal(done.end,"all");
  assert.equal((await api.live(ids[1],false)).teams[1].hunter,true);

  const before = await api.admin();
  const snapshot = prepare({name:"試遊",minutes:30,starts:[1,10],hunter:0,scenario:"waiting"});
  const {item} = await store.demos({command:"create",snapshot});
  const second = firestoreRoster(db);
  assert.deepEqual((await second.demos({command:"list"})).items,[item]);
  const save = {command:"save",...item};
  const writes = await Promise.allSettled([store.demos(save),second.demos(save)]);
  assert.equal(writes.filter(w=>w.status==="fulfilled").length,1);
  await assert.rejects(store.demos({...item,command:"remove"}));
  await store.demos({...item,revision:2,command:"remove"});
  assert.deepEqual((await second.demos({command:"list"})).items,[]);
  await assert.rejects(second.demos(save));
  assert.deepEqual(await api.admin(),before);
} finally {
  await db.terminate();
}
