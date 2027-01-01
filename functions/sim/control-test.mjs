import assert from 'node:assert/strict'
import {serve} from './server.mjs'

// 実際の操作卓・端末 HTTP 境界を通す。URL や認証情報は出力しない。
export async function controlTest(g){
 const server=await serve(g,false)
 const origin=server.base
 function send(path,body,key='',source=origin){
  return fetch(origin+path,{method:'POST',headers:{origin:source,'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify(body)})
 }
 async function cmd(op,params={}){
  const r=await send('/control',{op,...params})
  assert.equal(r.status,200)
  return r.json()
 }
 try{
  assert.equal((await send('/control',{op:'reset'},'','https://example.invalid')).status,403)
  assert.equal((await send('/play',{action:'status'})).status,403)
  const old=g.keys[2]
  await cmd('reset',{id:'phones',mode:'STEP'})
  assert.equal((await send('/play',{action:'status'},old)).status,403)
  assert.equal((await cmd('next')).index,1)
  assert.equal((await cmd('play')).phase,'running')
  assert.equal((await cmd('seek',{value:65})).now,g.s.start+65000)
  assert.equal((await cmd('seek',{value:100})).index,g.s.events.findIndex(e=>e.kind==='wait')+1)
  assert(g.waiting)
  await cmd('reset',{id:'phones',mode:'MANUAL'})
  await cmd('seek',{value:10})
  assert.equal(g.waiting,'start を端末で実行後に続行')
  assert.equal(g.live.phase,'waiting')
  const start={action:'control',command:'start',revision:1,minutes:20}
  assert.equal((await (await send('/play',start,g.keys[2])).json()).error,'operator_required')
  await send('/play',start,g.keys[6])
  assert.equal(g.live.phase,'running')
  await cmd('next')
  assert.equal(g.tracks[0].length,1)
  await cmd('reset',{id:'phones',mode:'AUTO'})
  await cmd('speed',{value:10})
  await cmd('play')
  const paused=await cmd('pause')
  assert(!paused.playing)
  assert.equal((await cmd('read')).now,paused.now)
  console.log('PASS 操作卓・端末認証・手動待機')
 }finally{server.close()}
}
