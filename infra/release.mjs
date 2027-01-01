// デプロイの対象は配布物に合わせる。テスト・ドキュメント・インフラ変更だけでは公開しない。
import {execFileSync} from "node:child_process";
import {appendFileSync,readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";

const targets=["functions","login","roster","timetable","hosting","bot"];
const roster=new Set(readFileSync(new URL("./roster-files.txt",import.meta.url),"utf8")
  .trim().split(/\r?\n/).filter(f=>f.endsWith(".js")).map(f=>"functions/src/"+f.replace(/\.js$/,".ts")));
const webModules=new Set(["field","fieldData","game","log-up-photo","missions","profiles","result-store","results","rooms","simulation","solo","stations","visibility"]
  .map(name=>"functions/src/"+name+".ts"));

export function affected(files){
  const selected=new Set();
  for(const p of files){
    if(/\.(md|mdx)$/i.test(p)) continue;
    if(/^functions\/scripts\/(discord-bot|bot-cache|bot-events)\.mjs$/.test(p) ||
      /^services\/voice\/(arrival|client|commands|layout)\.mjs$/.test(p) ||
      /^services\/voice\/package(-lock)?\.json$/.test(p) || p==="services/owntracks/alerts.mjs" ||
      p==="infra/bot/Dockerfile" || p==="infra/bot/Dockerfile.dockerignore" ||
      p==="infra/bot-control.mjs" || p===".github/workflows/deploy-bot.yml" ||
      /^functions\/src\/[^/]+\.ts$/.test(p) || /^functions\/(package|tsconfig)\.json$/.test(p) ||
      ["package.json","pnpm-lock.yaml","pnpm-workspace.yaml",".npmrc"].includes(p) ||
      /^services\/login\/package(-lock)?\.json$/.test(p)) selected.add("bot");
    if(/^services\/owntracks\/(alerts\.mjs|index\.js|session\.js|package(-lock)?\.json)$/.test(p) ||
      ["infra/package-owntracks.sh","functions/src/receive.ts"].includes(p)) selected.add("functions");
    if(["functions/src/login.ts","functions/src/discord.ts","infra/package-login.sh"].includes(p)) selected.add("login");
    if(roster.has(p)||["infra/package-roster.sh","infra/roster-files.txt"].includes(p)) selected.add("roster");
    if(/^services\/login\/package(-lock)?\.json$/.test(p)||/^functions\/(package|tsconfig)\.json$/.test(p)){
      selected.add("login"); selected.add("roster");
    }
    if(/^services\/timetable\//.test(p) || /^services\/login\/package(-lock)?\.json$/.test(p) ||
      ["infra/package-timetable.sh","infra/timetable-files.txt",".github/workflows/deploy-timetable.yml",
       "scripts/build-timetable.mjs","apps/web/src/timetableConvert.ts","apps/web/src/railJourney.ts",
       "apps/web/src/railStyle.ts","apps/web/public/data/rail-timetable.json",
       "apps/web/public/data/LICENSE-timetable.txt","functions/src/stations.ts"].includes(p)) selected.add("timetable");
    if(/^apps\/web\/(?!test\/)/.test(p)||p==="firebase.json"||webModules.has(p)) selected.add("hosting");
    if(["package.json","pnpm-lock.yaml","pnpm-workspace.yaml",".npmrc"].includes(p)){
      selected.add("login"); selected.add("roster"); selected.add("hosting");
    }
  }
  return targets.filter(t=>selected.has(t));
}

export function changes(base,sha,cwd){
  if(![base,sha].every(s=>/^[0-9a-f]{40}$/.test(s))) throw Error("不正なコミット");
  const git=(...args)=>execFileSync("git",args,{cwd,encoding:"utf8",maxBuffer:32*1024*1024});
  git("merge-base","--is-ancestor",base,sha);
  // 途中で一部だけ公開してから revert した場合も戻せるよう、各マージの差分を集める。
  return git("log","--first-parent","--diff-merges=first-parent","--no-renames","--format=",
    "--name-only","-z",base+".."+sha).split("\0").filter(Boolean);
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const {GITHUB_SHA:sha,BASE,HEAD_SHA,GITHUB_OUTPUT,GITHUB_STEP_SUMMARY}=process.env;
  if(sha!==HEAD_SHA) throw Error("main が更新されたため停止。最新の実行を確認してください");
  // 自動化前に両サービスの反映を確認した #29 が初期基準。
  const base=BASE||"c7fc4da22e1529ef932a4532af9d85b86fc3cf26";
  const selected=affected(changes(base,sha));
  for(const t of targets) appendFileSync(GITHUB_OUTPUT,t+"="+selected.includes(t)+"\n");
  appendFileSync(GITHUB_OUTPUT,"targets="+selected.join(",")+"\n");
  appendFileSync(GITHUB_STEP_SUMMARY,"## アプリの反映対象\n"+base+" → "+sha+"\n\n"+(selected.join(" → ")||"対象なし")+"\n");
}
