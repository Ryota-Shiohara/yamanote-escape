import {spawnSync} from 'node:child_process'
import {copyFileSync,existsSync} from 'node:fs'
import {scenarios} from './scenarios.mjs'
const [mode='desk',id='standard']=process.argv.slice(2)
if(mode==='report'){
 const file='.sim/report/index.html'
 if(!existsSync(file))throw Error('先に pnpm sim run を実行してください')
 console.log(new URL('../../'+file,import.meta.url).href)
 process.exit()
}
if(mode==='list'){
  for(const s of scenarios)console.log(s.id,s.name,s.description)
  process.exit()
}
if(!['desk','run','all','e2e'].includes(mode)||!scenarios.some(s=>s.id===id))throw Error('sim list で引数を確認してください')
function run(...args){
 const r=spawnSync(process.execPath,args,{stdio:'inherit'})
 if(r.status!==0)process.exit(r.status??1)
}
if(!existsSync('services/owntracks/node_modules'))throw Error('npm --prefix services/owntracks ci --ignore-scripts を実行してください')
copyFileSync('functions/src/receive.ts','services/owntracks/receive.ts')
run('functions/node_modules/typescript/bin/tsc','-p','functions')
if(['desk','e2e'].includes(mode))run('apps/web/sim-build.mjs')
run('node_modules/firebase-tools/lib/bin/firebase.js','emulators:exec','--only','firestore','--config','simulation.json','--project','demo-yamanote-escape','node functions/sim/main.mjs '+mode+' '+id)
