import {Engine,db} from './engine.mjs'
import {scenarios} from './scenarios.mjs'
import {serve} from './server.mjs'
import {mkdirSync,writeFileSync} from 'node:fs'
const [mode,id]=process.argv.slice(2)
const engine=new Engine()
const dir='.sim/report/'+Date.now()
mkdirSync(dir,{recursive:true})
const report=[]
for(const s of scenarios.filter(s=>mode==='all'||s.id===id)){
 const start=Date.now()
 let server,browser
 try{
  await engine.reset(s,mode==='desk'?'STEP':'AUTO')
  if(mode==='desk'||mode==='e2e')server=await serve(engine,mode==='desk')
  if(mode==='desk'){
   console.log('シミュレーション専用',server.desk)
   await new Promise(resolve=>process.once('SIGINT',resolve))
   break
  }
  if(mode==='e2e')browser=await (await import('./screens.mjs')).screens(engine,server,dir)
  while(engine.index<s.events.length)await engine.next(browser)
  console.log('PASS',s.id,engine.index,Date.now()-start,'ms')
 }catch(err){
  console.error('FAIL',s.id,engine.index,s.events[engine.index]?.kind,err.message.slice(0,300))
  process.exitCode=1
  engine.failed=true
 }finally{
  await browser?.close()
  await server?.close()
  const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;')
  report.push('<h2>'+s.name+' '+(engine.failed?'FAIL':'PASS')+' ・ '+(Date.now()-start)+' ms</h2>'+s.description+'<p>'+s.people.map((name,i)=>i+' '+name).join(' ／ ')+'</p><p>再現　pnpm sim '+(mode==='e2e'?'e2e':'run')+' '+s.id+'</p>'+
   (engine.history??[]).map(({at,kind,who,phase,error,checks,images,manual})=>'<article>'+at+' 秒　'+kind+' '+(s.people[who]??'')+' ／ '+(phase??'')+'　'+(error?esc(error):manual?'手動操作省略':'OK')+
   checks.map(c=>'<p>'+esc(c.key)+'　期待 '+esc(c.expected)+' ／ 実測 '+esc(c.actual)+'</p>').join('')+
   '<div>'+images.sort().map(f=>'<a href="'+f+'"><img loading="lazy" src="'+f+'"><br>'+f+'</a>').join('')+'</div></article>').join(''))
  engine.failed=false
 }
}
if(mode!=='desk'){
 writeFileSync(dir+'/index.html','<!doctype html><meta charset=utf-8><title>検証結果</title><style>body{font:16px system-ui;margin:4%}article{border-top:1px solid #ccd;padding:14px}div{display:flex;overflow:auto;gap:12px}img{height:320px}a{font-size:12px}</style><h1>山手線ゲーム 検証結果</h1>'+report.join(''))
 writeFileSync('.sim/report/index.html','<meta http-equiv="refresh" content="0;url='+dir.split('/').at(-1)+'/index.html">')
 console.log(dir+'/index.html')
}
try{
 if(mode==='all')await (await import('./control-test.mjs')).controlTest(engine)
}finally{await db.terminate()}
