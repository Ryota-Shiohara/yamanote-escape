import assert from 'node:assert/strict'
export const teams=['紅','空','森'].map((name,i)=>({name,hunter:i===0,id:String(i),members:[2*i,2*i+1]}))
export const people=['アカネ','ヒナ','ソラ','アオ','ミドリ','ハル','運営']
const start=Date.parse('2027-04-03T10:00:00+09:00')
const e=(at,kind,params={})=>({at,kind,...params})
const gps=(at,who,lat,lon,acc=8,delay=0,status=200)=>e(at,'gps',{who,lat,lon,acc,delay,status})
const post=(at,who,error)=>e(at,'post',{who,error})
const scan=(at,target,who=0,error)=>e(at,'scan',{target,who,error})
const check=(at,expect,shot)=>e(at,'check',{expect,shot})
const initial=[check(-5,{phase:'waiting'},'waiting'),e(0,'start',{shot:'start'}),
 ...people.slice(0,6).map((_,i)=>gps(2,i,35.6812+i*.00005,139.767+i*.00005)),
 gps(32,2,35.6818,139.767),gps(62,2,35.682,139.767),gps(63,3,35.682,139.767),
 check(64,{phase:'running','visible':'6000mメッシュ'},'map')]
const open=e(70,'open',{shot:'open'})
const normal=[open,post(90,2),post(100,4),check(250,{'teams.1.logPoints':50,'teams.2.logPoints':50},'posted')]
const walk=[gps(270,2,35.69,139.77),gps(300,3,35.691,139.77),gps(330,4,35.69,139.77),gps(330,5,35.69,139.77),
 gps(390,2,35.6996,139.7651),gps(420,2,35.6996,139.7651),e(420,'mission',{who:2,visit:4,shot:'mission'}),
 gps(480,2,35.6996,139.7651),gps(500,0,35.6997,139.7651),gps(510,2,35.6996,139.7651)]
// 架空の駅周辺。各区間は乗車と停車を分離し、間の未測位を距離に加算しない。
const stops=[
 [35.6811,139.7678],[35.6983,139.7732],[35.7118,139.7756],[35.7278,139.7709],
 [35.7365,139.7472],[35.7295,139.7109],[35.7123,139.7037],[35.6909,139.7003],
 [35.6585,139.6997],[35.6339,139.7158],[35.6285,139.7387],[35.6663,139.7588]
]
function circuit(){
 const route=[]
 for(let k=0;k<12;k++){
  const at=120+k*1800
  for(let i=0;i<6;i++){
   const station=(k+Math.floor(i/2)*4)%12
   const [lat,lon]=stops[station]
   const [nextLat,nextLon]=stops[(station+1)%12]
   const shift=i%2*.00004
   route.push(gps(at,i,lat+shift,lon))
   if(i%2===0){
    route.push(gps(at+120,i,lat+shift,lon))
    route.push(gps(at+270,i,nextLat+shift,nextLon))
   }
  }
 }
 return route.sort((a,b)=>a.at-b.at)
}
const escape='逃走陣営の勝利'
const tie={victory:escape,'teams.1.rank':1,'teams.2.rank':1}
function game(id,name,description,actions,expected,end=1200,until=end){
 return {id,name,description,start,minutes:end/60,people,teams,events:[...initial,...actions,
 check(until,{phase:'ended'},'ended'),e(until+1,'build',{shot:'preview'}),e(until+2,'private'),
 e(until+3,'rebuild'),e(until+4,'confirm'),e(until+5,'publish',{expect:expected,shot:'published'})]}
}
export const scenarios=[
 game('standard','標準・6時間','観光、投稿、途中捕獲から表彰まで',[...normal,...walk,
 check(510,{'teams.1.hunter':false},'before'),scan(520,2),check(521,{'teams.1.hunter':true},'caught'),gps(550,2,35.699,139.773),
 check(3900,{'teams.2.penalty.mesh':0},'penalty'),check(4500,{'teams.2.penalty.mesh':100})],
 {victory:escape,'teams.1.rank':2,'teams.1.score':150,'teams.1.mission':100,'teams.1.log':50,'teams.1.normal':1,'teams.1.count':1,
 'teams.1.caught':520000,'teams.0.catches.0':1,'teams.2.rank':1,'teams.2.missed':5,'players.0.catches':1,'players.2.stations.0':'御茶ノ水','events.0.label':'ゲーム開始','end':21600000,'photos.length':3,'awards.0.title':'FIRST CATCH','awards.2.title':'MISSION MASTER','capturePlaces.0.team':1},21600),
 game('tie','全組逃走・同点','全組正常提出と二重投稿',[...normal,post(251,2,'already_posted'),e(300,'tick')],{...tie,'teams.1.score':50,'teams.2.score':50}),
 game('all','全組捕獲','重複読取と転換直後の捕獲',[scan(110,2),scan(111,2,0,'invalid_game'),scan(112,4,2)],{victory:'鬼陣営の勝利','teams.2.rank':1,'teams.1.by':0,'teams.2.by':1,'awards.0.title':'LAST SURVIVOR'},1200,112),
 game('late','締切と救済','締切ちょうどの提出と未提出',[open,post(250,2),check(251,{'teams.1.logPoints':20,'teams.2.penalty.mesh':0}),e(270,'rescue',{who:2}),check(271,{'teams.1.penalty':null,'teams.1.logPoints':50}),check(850,{'teams.2.penalty':null})],{victory:escape,'teams.1.rescued':1,'teams.2.missed':1,'teams.2.penalty.count':1}),
 game('gps','地下鉄・通信断','遅延、重複、逆順、低精度、範囲外、異常座標',[e(100,'offline',{who:2}),gps(110,2,35.7,139.75),e(500,'online',{who:2}),gps(501,2,35.7,139.75,800,100),gps(502,2,35.7,139.75,800,101),gps(503,2,35.6,139.75,5,150),gps(504,2,91,139,5,0,400),gps(510,2,35.45,139.62)],{...tie,'players.2.metres':78,'players.2.escape':78}),
 game('finish','運営終了','権限拒否、他イベント隔離、強制終了',[e(80,'deny'),e(200,'finish')],{victory:'記録のみ','teams.1.rank':0},1200,200),
 game('limit','終了境界','時間切れと同時のQR読取',[scan(1200,2,0,'conflict')],tie),
 game('loop','山手線周回・6時間','12区間の乗車、停車と測位空白',circuit(),{...tie,'players.0.stations.0':'東京','teams.1.missed':6,'teams.2.missed':6},21600),
 game('phones','実機リハーサル','カメラ、QR、運営介入、復帰と再接続',[open,e(80,'wait',{note:'写真提出・ミッション・2台でQR読取。バックグラウンド復帰と再接続を確認'})],{})
]
export function validate(s){
 assert.match(s.id,/^[a-z0-9-]+$/)
 assert(Number.isSafeInteger(s.start)&&Number.isInteger(s.minutes)&&s.minutes>0&&s.minutes<=1440)
 assert(s.people.length===7&&s.people.every(p=>typeof p==='string'&&p.length>0))
 assert.deepEqual(s.teams.flatMap(t=>t.members).sort(),[0,1,2,3,4,5])
 assert.equal(s.teams.filter(t=>t.hunter).length,1)
 assert.equal(s.events[0].at,-5)
 let last=-Infinity
 for(const a of s.events){
  assert(Number.isInteger(a.at)&&a.at>=last,a.kind)
  last=a.at
  assert(['start','check','gps','open','post','mission','scan','tick','rescue','offline','online','deny','finish','build','private','rebuild','confirm','publish','wait'].includes(a.kind))
  if(['gps','offline','online','post','mission','scan','rescue'].includes(a.kind))assert(Number.isInteger(a.who)&&a.who>=0&&a.who<6)
  if(a.kind==='gps')assert([a.lat,a.lon,a.acc,a.delay].every(Number.isFinite)&&a.delay>=0&&Number.isInteger(a.delay)&&[200,400,403].includes(a.status))
  if(a.kind==='scan')assert([2,4].includes(a.target))
  if(a.kind==='mission')assert(Number.isInteger(a.visit)&&a.visit>0)
  if(a.error!==undefined)assert.match(a.error,/^[a-z_]+$/)
  if(a.kind==='wait')assert(typeof a.note==='string'&&a.note)
  if(a.shot)assert.match(a.shot,/^[a-z]+$/)
  if(a.kind==='check'||a.kind==='publish')assert(a.expect&&typeof a.expect==='object'&&!Array.isArray(a.expect))
 }
 return s
}
scenarios.forEach(validate)
