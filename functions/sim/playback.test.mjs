import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Playback} from './playback.mjs'
import {scenarios} from './scenarios.mjs'

// 壁時計を手動で進め、処理コストや Node のタイマー精度に依存せず検証する。
function fixture(events,cost=0){
 let wall=0
 const calls=[]
 const g={
  s:{start:0,events},index:0,now:0,playing:false,
  async next(){
   const e=events[this.index]
   this.now=e.at*1000
   wall+=cost
   calls.push(this.index++)
   if(e.kind==='wait')this.waiting=true
   if(e.kind==='fail')throw Error('検証失敗')
  },
  async advance(to){assert(to>=this.now);this.now=to}
 }
 const replay=new Playback(g,()=>wall)
 return {g,calls,replay,step:ms=>{wall+=ms}}
}
test('14台の同時送信を含む10秒分を1回の刻みで順番どおり処理',async()=>{
 const events=scenarios.find(s=>s.id==='size14').events.filter(a=>a.at>=0)
 const {g,calls,replay,step}=fixture(events)
 replay.rate(10)
 replay.play()
 step(1000)
 await replay.tick()
 assert.equal(g.now,10000)
 assert.deepEqual(calls,Array.from({length:15},(_,i)=>i))
 await replay.tick()
 assert.equal(calls.length,15)
})
test('処理遅延を保持して追いつき、休止時間を除外し、倍率変更とジャンプ後も重複しない',async()=>{
 const events=[1,1,1,2,10,100].map(at=>({at}))
 const {g,calls,replay,step}=fixture(events,100)
 replay.rate(10)
 replay.play()
 step(300)
 await replay.tick()
 assert.equal(replay.lag,4000)
 assert.deepEqual(calls,[0,1])
 await replay.tick()
 await replay.tick()
 assert.equal(g.now,7000)
 assert.equal(replay.lag,0)
 g.playing=false
 step(5000)
 await replay.tick()
 assert.equal(g.now,7000)
 await replay.until(9000)
 await assert.rejects(replay.until(8000),/巻き戻し/)
 replay.play()
 step(50)
 replay.rate(1)
 step(500)
 await replay.tick()
 assert.equal(g.now,10000)
 replay.rate(0)
 await replay.tick()
 assert.deepEqual(calls,[0,1,2,3,4,5])
 assert(!g.playing)
})
test('最速でも手動待機と検証失敗で停止し後続イベントを消費しない',async()=>{
 const {g,calls,replay}=fixture(['gps','wait','gps','fail','gps'].map(kind=>({kind,at:2})))
 replay.rate(0)
 replay.play()
 await replay.tick()
 assert(!g.playing&&g.waiting)
 assert.deepEqual(calls,[0,1])
 g.waiting=false
 replay.play()
 await assert.rejects(replay.tick(),/検証失敗/)
 replay.play()
 await replay.tick()
 assert(!g.playing&&g.failed)
 assert.deepEqual(calls,[0,1,2,3])
})
