// 倍速の基準をイベント実行時間から切り離す。Firestore 操作は常に一件ずつ行う。
export class Playback {
 speed=60
 constructor(engine,read=()=>performance.now()){
  this.g=engine
  this.read=read
 }
 get end(){return this.g.s.start+this.g.s.events.at(-1).at*1000}
 get target(){
  if(!this.g.playing)return this.g.now
  if(!this.speed)return this.end
  return Math.min(this.end,this.anchor+Math.floor((this.read()-this.started)*this.speed))
 }
 get lag(){
  return this.speed&&this.g.playing?Math.max(0,this.target-this.g.now):0
 }
 play(){
  if(this.g.failed||this.g.waiting||this.g.index===this.g.s.events.length)return
  this.anchor=this.g.now
  this.started=this.read()
  this.g.playing=true
 }
 rate(value){
  this.anchor=this.speed&&value?this.target:this.g.now
  this.started=this.read()
  this.speed=value
 }
 async until(target,budget=Infinity){
  const g=this.g
  if(target<g.now)throw Error('巻き戻しは初期化後に実行してください')
  const start=this.read()
  try{
   while(!g.failed&&!g.waiting&&g.index<g.s.events.length){
    const due=g.s.start+g.s.events[g.index].at*1000
    if(due>target){
     if(target>g.now)await g.advance(target)
     return
    }
    await g.next()
    // 操作卓に制御を返しても、次回は同じ基準から追いつく。
    if(this.read()-start>=budget)return
   }
  }catch(error){
   g.failed=true
   g.playing=false
   throw error
  }finally{
   if(g.waiting||g.failed||g.index===g.s.events.length)g.playing=false
  }
 }
 async tick(){
  if(this.g.playing)await this.until(this.target,180)
 }
}
