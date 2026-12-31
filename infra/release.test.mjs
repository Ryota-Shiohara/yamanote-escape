import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync,rmSync,writeFileSync,readdirSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {affected,changes} from "./release.mjs";

test("アプリの差分、共有コード、マニュアル管理対象の分離",()=>{
  assert.deepEqual(affected(["docs/a.md","infra/bootstrap/deploy.tf","firestore.rules","apps/web/test/a.mjs","functions/test/a.mjs"]),[]);
  assert.deepEqual(affected(["services/owntracks/alerts.mjs"]),["functions","bot"]);
  assert.deepEqual(affected(["functions/src/receive.ts","services/owntracks/index.js"]),["functions","bot"]);
  assert.deepEqual(affected(["functions/src/discord.ts","services/login/package-lock.json"]),["login","roster","timetable","bot"]);
  assert.deepEqual(affected(["functions/src/missions.ts"]),["roster","hosting","bot"]);
  assert.deepEqual(affected(["functions/src/live-gps.ts"]),["roster","bot"]);
  assert.deepEqual(affected(["functions/src/profiles.ts"]),["roster","hosting","bot"]);
  assert.deepEqual(affected(["functions/src/mission-store.ts"]),["roster","bot"]);
  assert.deepEqual(affected(["functions/src/simulation.ts"]),["roster","hosting","bot"]);
  assert.deepEqual(affected(["functions/src/stations.ts"]),["roster","timetable","hosting","bot"]);
  assert.deepEqual(affected(["apps/web/src/Demo.tsx","functions/src/solo.ts"]),["roster","hosting","bot"]);
  assert.deepEqual(affected(["apps/web/src/App.tsx","functions/src/roster.ts","functions/src/login.ts","services/owntracks/session.js"]),
    ["functions","login","roster","hosting","bot"]);
  assert.deepEqual(affected(["services/voice/layout.mjs"]),["bot"]);
});

test("時刻更新関数の配布元と共通モジュールを見落とさない",()=>{
  for(const file of ["services/timetable/index.cjs","services/timetable/update.mjs","infra/package-timetable.sh",
    "infra/timetable-files.txt",".github/workflows/deploy-timetable.yml","scripts/build-timetable.mjs",
    "apps/web/src/timetableConvert.ts","apps/web/src/railJourney.ts","apps/web/src/railStyle.ts",
    "apps/web/public/data/rail-timetable.json","apps/web/public/data/LICENSE-timetable.txt","functions/src/stations.ts",
    "services/login/package.json","services/login/package-lock.json"]){
    assert(affected([file]).includes("timetable"),file);
  }
  assert(!affected(["services/timetable/notes.md"]).includes("timetable"));
});

test("Web が直接使う共通モジュールに Hosting 判定の漏れがない",()=>{
  const root=new URL("../apps/web/src/",import.meta.url);
  for(const file of readdirSync(root,{recursive:true}).filter(f=>/\.tsx?$/.test(f))){
    const src=readFileSync(new URL(file,root),"utf8");
    for(const [,name] of src.matchAll(/functions\/src\/([\w-]+)/g))
      assert(affected(["functions/src/"+name+".ts"]).includes("hosting"),name);
  }
});

test("未反映のマージと一部反映後の取り消しを次のリリースに含める",t=>{
  const cwd=mkdtempSync(join(tmpdir(),"cd-test-"));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const git=(...args)=>execFileSync("git",["-c","user.name=fixture","-c","user.email=test@example.invalid",...args],
    {cwd,encoding:"utf8"}).trim();
  git("init","-q","-b","main");
  git("commit","-qm","base","--allow-empty");
  const base=git("rev-parse","HEAD");
  git("switch","-qc","feature");
  writeFileSync(join(cwd,"firebase.json"),"{}");
  git("add",".");git("commit","-qm","change");
  git("switch","-q","main");
  git("merge","--no-ff","-qm","merge","feature");
  assert.deepEqual(affected(changes(base,git("rev-parse","HEAD"),cwd)),["hosting"]);
  git("revert","--no-edit","-m","1","HEAD");
  const head=git("rev-parse","HEAD");
  assert.deepEqual(affected(changes(base,head,cwd)),["hosting"]);
  assert.deepEqual(changes(head,head,cwd),[]);
  assert.throws(()=>changes(head,base,cwd));
  assert.throws(()=>changes("--all",head,cwd));
});
