import {boundary,platforms} from '../lib/fieldData.js'
import http from 'node:http'
import https from 'node:https'
import {readFileSync} from 'node:fs'
import {scenarios} from './scenarios.mjs'
const local='127.0.0.1:4317'
export async function serve(g,lan){
 const address=lan&&process.env.SIM_ADDRESS
 if(address&&!/^(192\.168\.\d+|10\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+)\.\d+$/.test(address))throw Error('SIM_ADDRESS は専用LANの IPv4 のみ')
 const base=address?'https://'+address+':4318':'http://'+local
 let queue=Promise.resolve(),speed=60,last=0
 const lock=fn=>{
  const work=queue.then(fn)
  queue=work.catch(()=>{})
  return work
 }
 function state(){
  const {s,now,index,history,mode,playing,waiting,failed,live,tracks,plan}=g
  return {scenarios:scenarios.map(({id,name})=>({id,name})),s,now,index,history,mode,playing,waiting,failed,speed,
   phase:live.phase,teams:live.teams,tracks,captures:plan.captures,log:plan.log,
   links:g.keys.map(k=>base+'/#'+k),connected:g.keys.map((_,i)=>Date.now()-g.seen[i]<6000),offline:[...g.offline]}
 }
 async function until(t){
  while(!g.failed&&!g.waiting&&g.s.start+g.s.events[g.index]?.at*1000<=t){
   await g.next()
   if(g.playing)return
  }
  if(!g.failed&&!g.waiting&&g.index<g.s.events.length){
   if(t<g.now)throw Error('巻き戻しは初期化後に実行してください')
   await g.advance(t)
  }
 }
 async function command({op,id,mode,value,who,lat,lon}){
  if(op==='reset'){
   const s=scenarios.find(s=>s.id===id)
   if(!s||!['STEP','AUTO','MANUAL'].includes(mode))throw Error('設定不正')
   g.failed=false
   await g.reset(s,mode)
  }else if(op==='pause')g.playing=false
  else if(op==='speed'&&[1,10,60,600,3600,0].includes(value))speed=value
  else if(!g.playing&&!g.failed){
   if(op==='next'||op==='play'){
    if(g.waiting&&g.live.phase==='waiting'){
     await g.refresh()
     if(g.live.phase==='waiting')throw Error('運営端末から開始してください')
    }
    g.waiting=''
    if(op==='next'||g.mode==='STEP')await g.next()
    else {g.playing=true;last=Date.now()}
   }
   if(op==='seek'&&!g.waiting&&Number.isInteger(value)&&value>=0&&value<=86400)await until(g.s.start+value*1000)
   if(op==='gps'&&Number.isInteger(who)&&who>=0&&who<6&&Math.abs(lat)<=90&&Math.abs(lon)<=180)await g.send({who,lat,lon})
  }
  return state()
 }
 let busy=false
 const timer=setInterval(async()=>{
  if(!g.playing||busy)return
  busy=true
  try{await lock(async()=>{
   if(!g.playing)return
   const t=Date.now()
   if(speed)await until(Math.min(g.s.start+86400000,g.now+(t-last)*speed))
   else await g.next()
   last=t
   if(g.waiting||g.index===g.s.events.length)g.playing=false
  })}catch{g.playing=false}finally{busy=false}
 },200)
 function handler(pc){return async(req,res)=>{
  const host=pc?local:address+':4318'
  const origin=(pc?'http':'https')+'://'+host
  const send=(data,status=200,type='application/json')=>{
   res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','Referrer-Policy':'no-referrer',
    'Content-Security-Policy':"default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; connect-src 'self' blob: data:; frame-ancestors 'none'; form-action 'none'; base-uri 'none'",
    'Permissions-Policy':'geolocation=(), microphone=()'})
   res.end(type==='application/json'?JSON.stringify(data):data)
  }
  try{
   if(req.headers.host!==host)return send({},403)
   const path=req.url
   if(req.method==='GET'){
    if(pc&&path==='/geo')return send({boundary,platforms:platforms.filter(([name])=>['池袋','上野','新宿','渋谷','東京','品川','目黒','駒込','新橋','秋葉原','日暮里'].includes(name))})
    if(/^\/mission-examples\/\d+\.jpg$/.test(path))return send(readFileSync('.sim/web'+path),200,'image/jpeg')
    if(/^\/tiles\/\d+\/\d+\/\d+.pbf$/.test(path))return send(Buffer.alloc(0),200,'application/x-protobuf')
    if(pc&&path==='/desk')return send(readFileSync('functions/sim/desk.html'),200,'text/html; charset=utf-8')
    const file=path==='/'?'/index.html':path
    if(!/^\/(assets\/)?[\w.-]+\.(html|js|css|png|webmanifest|json|svg|woff2)$/.test(file))return send({},404)
    const type={js:'text/javascript',html:'text/html',css:'text/css',png:'image/png',svg:'image/svg+xml',webmanifest:'application/manifest+json',json:'application/json',woff2:'font/woff2'}[file.split('.').pop()]
    return send(readFileSync('.sim/web'+file),200,type)
   }
   if(req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']!=='application/json')return send({},403)
   const chunks=[]
   let size=0
   for await(const chunk of req){if((size+=chunk.length)>9000000)return send({},413);chunks.push(chunk)}
   const data=JSON.parse(Buffer.concat(chunks))
   if(pc&&path==='/control')return send(await lock(()=>command(data)))
   if(path!=='/play')return send({},404)
   await lock(async()=>{
    const i=g.keys.findIndex(k=>req.headers.authorization==='Bearer '+k)
    if(i<0||g.offline.has(i))return send({},403)
    g.seen[i]=Date.now()
    const point=g.tracks[i].at(-1)
    const info={now:g.now,point}
    if(data.action==='heartbeat')return send(info)
    const writing=['control','scan'].includes(data.action)||['log_up','mission','results'].includes(data.action)&&!['view','list','photo','path',undefined].includes(data.command)
    if(writing&&(g.playing||(lan&&g.mode==='AUTO')))return send({...info,error:'conflict'})
    if(!['live','control','status','log_up','scan','mission','results','profile','gps'].includes(data.action)||data.action==='gps'&&data.command!=='health')return send({},403)
    if(['mission','log_up','scan'].includes(data.action)){
     delete data.latitude;delete data.longitude
     data.location=null
     if(point){
      const pos={latitude:point.lat,longitude:point.lon}
      if(data.action==='scan')Object.assign(data,pos)
      else data.location={...pos,accuracy:point.acc,capturedAt:point.tst*1000}
     }
    }
    const {status,body}=await g.api(i,data)
    if(status===200&&writing)await g.refresh()
    send({...info,body,error:status!==200?body.error:null})
   })
  }catch{send({error:'操作できません。イベント履歴を確認してください。'},400)}
 }}
 const servers=[http.createServer(handler(true))]
 if(address)servers.push(https.createServer({key:readFileSync(process.env.SIM_KEY),cert:readFileSync(process.env.SIM_CERT)},handler(false)))
 await Promise.all(servers.map((srv,i)=>new Promise((ok,no)=>srv.once('error',no).listen(4317+i,i?address:'127.0.0.1',ok))))
 return {base,desk:'http://'+local+'/desk',close(){clearInterval(timer);for(const srv of servers)srv.close()}}
}
