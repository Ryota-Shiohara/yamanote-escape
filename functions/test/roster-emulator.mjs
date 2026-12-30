import assert from "node:assert/strict";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { prepare } from "../lib/simulation.js";
import { firstEvent } from "../lib/discord.js";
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
  const logUpSettings=db.doc("events/"+firstEvent.id+"/setup/logUp");
  const logUp=(member, command, fields={}, operator=false)=>store.logUp(member,operator,{command,...fields});
  await logUpSettings.set({photoDays:7,locationDays:3});
  await assert.rejects(logUp(ids[2],"open"), {message:"operator_required"});
  await logUp(uid,"open",{},true);
  const feed=await logUp(ids[2],"list");
  assert.deepEqual(feed.teams,[{id:"a",name:"Star"},{id:"b",name:"TEAM 02"}]);
  const [round]=feed.rounds;
  assert.equal(round.canPost,true);
  const sample="/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD3+iiigD//2Q==";
  // JPEGのAPP1に位置メタデータの代わりとなる文字列を挿入。
  const bytes=Buffer.from(sample,"base64");
  const marker=Buffer.concat([Buffer.from([255,225,0,8]),Buffer.from("GPS123")]);
  const image=Buffer.concat([bytes.subarray(0,2),marker,bytes.subarray(2)]).toString("base64");
  // 旧上限の240 kBを超える架空のJPEGでも、メタデータを除去して投稿できる。
  const padding=Buffer.alloc(60_002);
  padding.set([255,225,0xea,0x60]);
  const largeImage=Buffer.concat([bytes.subarray(0,2),marker,...Array(5).fill(padding),bytes.subarray(2)]).toString("base64");
  const position={latitude:35.68,longitude:139.74,accuracy:10,capturedAt:Date.now()};
  const input={round:round.id,photos:[largeImage,image],location:position};
  const submissions=await Promise.allSettled([logUp(ids[1],"submit",input),logUp(ids[3],"submit",input)]);
  assert.equal(submissions.filter(result=>result.status==="fulfilled").length,1);
  assert.equal(submissions.find(result=>result.status==="rejected").reason.message,"already_posted");
  await assert.rejects(logUp("outsider","list"),{message:"assignment_required"});
  const postedByB=async member=>(await logUp(member,"list")).rounds.find(item=>item.id===round.id).posts.find(post=>post.team==="b");
  assert.deepEqual((await postedByB(ids[1])).location,position);
  assert.equal((await postedByB(ids[1])).late,false);
  assert.deepEqual((await logUp(uid,"list",{},true)).rounds[0].posts[0].location,position);
  assert.equal((await postedByB(uid)).location,null);
  const photo=await logUp(uid,"photo",{round:round.id,team:"b"});
  assert.equal(photo.photos.length,2);
  assert(!Buffer.from(photo.photos[0],"base64").includes(marker));
  const row=db.doc("events/"+firstEvent.id+"/logUpRounds/"+round.id);
  const deadline=Date.now()-1;
  await row.update({closesAt:deadline});
  await logUpSettings.parent.doc("teams").update({["log.rounds."+round.id+".closesAt"]:deadline});
  const olderId=String(round.hour-1).padStart(8,"0");
  const older=row.parent.doc(olderId);
  await older.create({hour:round.hour-1,closesAt:Date.now()-1});
  const listed=(await logUp(uid,"list")).rounds;
  assert.equal(listed.find(item=>item.id===round.id).canPost,true);
  assert.equal(listed.find(item=>item.id===olderId).canPost,false);
  await assert.rejects(logUp(uid,"submit",{...input,round:olderId}),{message:"log_up_closed"});
  await logUp(uid,"submit",{...input,location:null});
  const lateRound=(await logUp(uid,"list")).rounds[0];
  assert.equal(lateRound.canPost,false);
  assert.equal(lateRound.posts.find(post=>post.team==="a").late,true);
  assert.equal((await row.collection("logUpPosts").doc("a").get()).get("late"),true);
  await assert.rejects(logUp(uid,"submit",input),{message:"already_posted"});
  const posts=db.collection("events").doc(firstEvent.id).collection("missionPosts");
  await posts.doc("approved").set({team:"b",pending:false,points:120});
  await posts.doc("pending").set({team:"b",pending:true,points:500});
  const done = await api.control(uid,{revision:live.revision,command:"capture",target:1});
  await posts.doc("pending").update({pending:false});
  const roster=await store.profiles(uid,false,{});
  assert.deepEqual(roster.profiles[1].captured,{points:170,count:1});
  await assert.rejects(store.profiles(uid,false,{edit:"personal",photo:null}));
  await assert.rejects(store.profiles("outsider",false,{}));
  assert.equal(done.end,"all");
  await assert.rejects(logUp(uid,"submit",input),{message:"log_up_closed"});
  assert.equal((await api.live(ids[1],false)).teams[1].hunter,true);

  await logUpSettings.update({shareAfterEnd:true});
  assert.deepEqual((await postedByB(uid)).location,position);
  await row.collection("logUpLocations").doc("b").update({expiresAt:new Date(0)});
  assert.equal((await postedByB(uid)).location,null);
  await row.collection("logUpPosts").doc("b").update({expiresAt:new Date(0)});
  await assert.rejects(logUp(uid,"photo",{round:round.id,team:"b"}),{message:"photo_expired"});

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
