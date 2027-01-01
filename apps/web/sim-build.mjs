// 通常の vite.config や配信ディレクトリから隔離する。
import {build} from 'vite'
import tailwindcss from '@tailwindcss/vite'
import {fileURLToPath} from 'node:url'
const local=p=>fileURLToPath(new URL(p,import.meta.url))
await build({
 root:local('./'),configFile:false,envFile:false,logLevel:'error',
 resolve:{alias:[{find:/^\.\/session$/,replacement:local('./sim/session.js')}]},
 plugins:[tailwindcss(),{
  name:'simulation',enforce:'pre',
  transform(code,id){
   if(id.endsWith('/src/fieldStyle.ts'))return code.replace('"https://cyberjapandata.gsi.go.jp/xyz/experimental_bvmap/', 'location.origin+"/tiles/')
   if(id.endsWith('/src/main.tsx'))return 'import "../sim/phone.jsx"'
   if(/\/src\/(Game|LiveLogUp|Missions|Scan)\.tsx$/.test(id))
    return code.replaceAll('performance.now()','window.simNow').replaceAll('Date.now()','window.simNow')
  }
 }],
 build:{outDir:local('../../.sim/web'),emptyOutDir:true}
})
