import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {initializeApp} from 'firebase-admin/app'
import {getFirestore} from 'firebase-admin/firestore'
import {firestoreRoster,handleRoster} from '../lib/roster.js'
import {firstEvent} from '../lib/discord.js'
import {autoOpen} from '../lib/log-up.js'


const projectId='demo-yamanote-escape',host='127.0.0.1:18182'
assert.equal(process.env.FIRESTORE_EMULATOR_HOST,host)
assert.equal(process.env.GCLOUD_PROJECT,projectId)
assert.equal(firstEvent.id,'ye-001')
const {ingest}=await import('../../services/owntracks/index.js')
const {deviceCredentials}=await import('../../services/owntracks/session.js')
export const db=getFirestore(initializeApp({projectId}))
db.settings({ignoreUndefinedProperties:true})
const root=db.doc('events/ye-001'),plan=root.collection('setup').doc('teams')
const uid=i=>'discord:'+String(90000000000000000n+BigInt(i))
const photos=[1,2].map(n=>readFileSync('apps/web/public/mission-examples/'+n+'.jpg','base64'))
const random=()=>0.5
export class Engine {
 clock=()=>this.now
 store=firestoreRoster(db,this.clock,random)
 async reset(s,mode){
  const response=await fetch('http://'+host+'/emulator/v1/projects/'+projectId+'/databases/(default)/documents',{method:'DELETE',redirect:'error'})
  assert(response.ok)
  Object.assign(this,{failed:false,s,mode,now:s.start-5000,index:0,history:[],offline:new Set(),tracks:s.people.map(()=>[]),keys:s.people.map(()=>randomBytes(32).toString('hex')),seen:[],codes:[],devices:[],waiting:'',playing:false,summary:null})
  // 初期 fixture。位置公開の抽選だけを固定し、端末鍵や捕獲コードは毎回発行する。
  await root.collection('setup').doc('liveGps').create({seed:'simulation-v1'})
  await Promise.all(s.players.map(i=>this.call(i,'join')))
  await this.call(this.s.operator,'publish',{revision:0,teams:s.teams.map(t=>({...t,members:t.members.map(uid)}))})
  for(const i of s.players){
   const {device,password}=await this.call(i,'gps',{command:'issue',consent:true,share:true,archiveConsent:true,logUpConsent:true,format:'mesh',fine:500})
   this.devices[i]=deviceCredentials(device,password)
  }
  await this.refresh()
 }
 async api(i,input){
  const name=this.s.people[i]
  return handleRoster(input.action,'Bearer '+this.keys[i],{
   store:this.store,bot:'local',
   verify:async token=>{
    assert(token===this.keys[i])
    return {uid:uid(i),firebase:{sign_in_provider:'custom'}}
   },
   request:async url=>{
    if(!url.endsWith('/members/'+uid(i).slice(8)))throw Error('外部通信禁止')
    return Response.json({user:{id:uid(i).slice(8),username:name},roles:i===this.s.operator?[firstEvent.operatorRoleId]:[]})
   }
  },input)
 }
 async call(i,action,data={},error){
  const {status,body}=await this.api(i,{action,...data})
  if(error)assert.equal(body.error,error)
  else assert.equal(status,200,action+' '+(data.command??'')+' '+(body.error??status))
  return body
 }
 async refresh(){
  this.live=await this.call(this.s.operator,'live',{command:'admin'})
  this.plan=(await plan.get()).data()
 }
 async advance(to){
  assert(Number.isSafeInteger(to)&&to>=this.now&&to<=this.s.start+86400000+60000)
  // 飛ばした15秒周期のうち開催候補だけを実行。判定と次回抽選は既存処理に任せる。
  while(this.live.phase==='running'&&this.plan.autoAt){
   const tick=Math.max(this.now,Math.ceil(this.plan.autoAt/15000)*15000)
   if(tick>to)break
   this.now=tick
   const prev=this.plan.autoAt
   await autoOpen(root,this.clock,random)
   await this.refresh()
   if(this.plan.autoAt===prev)break
  }
  this.now=to
  await this.refresh()
 }
 async send({who,lat,lon,acc=8,delay=0,status=200}){
  if(this.offline.has(who))return
  const t=Math.floor(this.now/1000),tst=t-delay
  const actual=await ingest(db,this.devices[who],{_type:'location',lat,lon,acc,tst},t,()=>t,true)
  assert.equal(actual,status)
  const track=this.tracks[who]
  if(actual===200&&tst>(track.at(-1)?.tst??0))track.push({lat,lon,acc,tst})
 }
 async execute(a){
  const {kind,who,target,error}=a
  const control=command=>this.call(this.s.operator,'control',{command,revision:this.live.revision,minutes:this.s.minutes})
  const result=(command,version)=>this.call(this.s.operator,'results',{command,version,reason:'再現確認'})
  const round=Object.keys(this.plan.log?.rounds??{}).at(-1)
  switch(kind){
   case 'start':case 'finish':return control(kind)
   case 'offline':this.offline.add(who);break
   case 'online':this.offline.delete(who);break
   case 'gps':return this.send(a)
   case 'tick':{
    const before=(await root.collection('logUpRounds').get()).size
    await autoOpen(root,this.clock,random);await autoOpen(root,this.clock,random)
    assert.equal((await root.collection('logUpRounds').get()).size,before)
    break
   }
   case 'open':return this.call(this.s.operator,'log_up',{command:'open'})
   case 'post':return this.call(who,'log_up',{command:'submit',round,photos},error)
   case 'rescue':return this.call(this.s.operator,'log_up',{command:'rescue',round,team:this.s.teams.find(t=>t.members.includes(who)).id})
   case 'mission':{
    const {lon:longitude,lat:latitude}=this.tracks[who].at(-1)
    return this.call(who,'mission',{command:'submit',visit:a.visit,photos,consent:true,capturedAt:this.now,location:{longitude,latitude,accuracy:8,capturedAt:this.now}})
   }
   case 'scan':{
    const {lat:latitude,lon:longitude}=this.tracks[who].at(-1)
    return this.call(who,'scan',{code:this.codes[target],scannedAt:this.now,latitude,longitude},error)
   }
   case 'deny':
    await this.call(this.s.pair[0],'control',{command:'finish'},'operator_required')
    await this.call(this.s.pair[0],'live',{command:'admin'},'operator_required')
    await this.call(this.s.pair[0],'gps',{command:'health',manage:true},'gps_denied')
    return this.call(this.s.pair[0],'results',{event:'ye-002'},'result_closed')
   case 'build':await result('build',0);this.summary=(await result('view')).summary;break
   case 'private':
    for(const i of this.s.pair){
     const view=await this.call(i,'results')
     assert.equal(view.summary,undefined)
     assert.equal(view.public,0)
     await this.call(i,'results',{command:'path',index:i,version:1},'result_closed')
    }
    break
   case 'rebuild':
    await result('build',1)
    assert.deepEqual((await result('view')).summary,this.summary)
    break
   case 'confirm':return result('confirm',2)
   case 'publish':
    await result('publish',2)
    await result('publish',2)
    for(const i of this.s.pair){
     const view=await this.call(i,'results')
     assert.equal(view.public,2)
     assert.deepEqual(view.summary,this.summary)
     assert((await this.call(i,'results',{command:'path',index:i,version:2})).path.length>0)
    }
    break
  }
 }
 async verifyPair({shot,runnerArea}){
  const {teams,pair,hunter,survivor}=this.s
  const indexOf=i=>teams.findIndex(t=>t.members.includes(i))
  const mine=indexOf(pair[0])
  for(const i of pair){
   const live=await this.call(i,'live')
   assert(live.teams[mine].mine)
   if(shot==='posted'){
    const [round]=(await this.call(i,'log_up',{command:'list'})).rounds
    assert.equal(round.canPost,false)
    assert.equal(round.submitted.filter(id=>id===teams[mine].id).length,1)
    assert.equal(live.teams[mine].logPoints,50)
    continue
   }
   const converted=shot==='caught'
   assert.equal(live.teams[mine].hunter,converted)
   assert.equal(!!live.code,!converted)
   const markers=live.markers.filter(m=>m.team===indexOf(hunter))
   assert.equal(markers.length,2)
   for(const m of markers)assert.equal(m.area,converted?'詳細':'6000mメッシュ')
   if(converted){
    assert.equal(live.markers.filter(m=>m.team===mine&&m.area==='詳細').length,2)
    const runner=live.markers.find(m=>m.team===indexOf(survivor))
    assert(runner)
    if(runnerArea==='詳細')assert.equal(runner.radius,0)
    else assert(runner.radius>0&&runner.area.endsWith('メッシュ'))
   }
  }
 }
 async next(browser){
  const a=this.s.events[this.index]
  if(!a||this.failed)return
  const log={at:a.at,kind:a.kind,who:a.who,checks:[],images:[]}
  this.history.push(log)
  try{
   // 連続測位中は入力ごとの名簿再取得を省く。開催候補とゲーム終了の境界は通常どおり同期。
   const at=this.s.start+a.at*1000
   const gpsOnly=a.kind==='gps'&&at>=this.now&&this.live.phase==='running'&&
     at<this.plan.autoAt&&at<this.plan.game.runningSince+this.plan.game.remaining
   if(gpsOnly)this.now=at
   else await this.advance(at)
   const manual=this.mode==='MANUAL'&&!['gps','offline','online','tick','check','open'].includes(a.kind)
   if(manual||a.kind==='wait'){
    if(this.mode!=='AUTO')this.waiting=a.note??a.kind+' を端末で実行後に続行'
    log.manual=true
   }else{
    if(!await browser?.act(a))await this.execute(a)
    if(!gpsOnly)await this.refresh()
    if(a.kind==='start')for(const i of new Set(this.s.events.filter(e=>e.kind==='scan').map(e=>e.target)))this.codes[i]=(await this.call(i,'live')).code
    if(this.mode!=='MANUAL'&&['posted','before','caught'].includes(a.shot))await this.verifyPair(a)
    const data=a.kind==='publish'?this.summary:this.live
    for(const [key,expected] of Object.entries(a.expect??{})){
     const actual=key==='visible'?(await this.call(this.s.pair[0],'live')).markers[0]?.area:key.split('.').reduce((v,k)=>v?.[k],data)
     log.checks.push({key,expected,actual})
     if(this.mode!=='MANUAL')assert.deepEqual(actual,expected,key+' '+JSON.stringify(actual)+' ≠ '+JSON.stringify(expected))
    }
   }
   if(browser&&a.shot)await browser.capture(a,log)
   log.phase=this.live.phase
   this.index++
  }catch(err){
   log.error=String(err.message).slice(0,350)
   this.failed=true
   throw err
  }
 }
}
