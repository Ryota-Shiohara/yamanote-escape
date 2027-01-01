import React from 'react'
import {createRoot} from 'react-dom/client'
import {BrowserRouter} from 'react-router'
import {Game} from '../src/Game'
import {Entry} from '../src/Entry'
import {roster,logout} from './session'
import '../src/style.css'

// 実測の座標を取得しない。ミッションの測位も同じ仮想端末から供給。
function position(ok,fail){
 const p=window.simPoint
 if(!p)return fail?.({code:2})
 ok({timestamp:p.tst*1000,coords:{latitude:p.lat,longitude:p.lon,accuracy:p.acc}})
}
Object.defineProperty(navigator,'geolocation',{value:{
 getCurrentPosition:position,watchPosition(...args){position(...args);return setInterval(()=>position(...args),1000)},clearWatch:clearInterval
}})
const root=createRoot(document.getElementById('root'))
async function boot(){
 const {operator,name}=await roster({action:'status'})
 document.title='検証中 ｜ '+name
 root.render(<BrowserRouter>{operator?<Game admin operator logout={logout} back={boot}/>:<Entry admin={false} error="" busy={false} logout={logout}/>}</BrowserRouter>)
 setInterval(async()=>{
  if(document.hidden)return
  try{await roster({action:'heartbeat'})}catch{}
 },1000)
}
boot().catch(()=>root.render(<p>シミュレーション卓で接続URLを再取得してください。</p>))
