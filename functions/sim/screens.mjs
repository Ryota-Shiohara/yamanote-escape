import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {existsSync} from 'node:fs'
export async function screens(g,server,dir){
 const executablePath=[process.env.CHROME_BIN,'C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&existsSync(p))
 const browser=await chromium.launch({executablePath,args:['--enable-unsafe-swiftshader']})
 const {pair,hunter:initialHunter,survivor,operator,teams}=g.s
 const teamOf=i=>teams.findIndex(t=>t.members.includes(i))
 const paired=g.s.events.some(a=>a.shot==='caught')
 const views=[initialHunter,pair[0],survivor,operator]
 if(paired)views.push(pair[1])
 const pages=await Promise.all(views.map(async i=>{
  const viewport=i===operator?{width:1280,height:850}:{width:390,height:844}
  const page=await browser.newPage({viewport,timezoneId:'Asia/Tokyo',serviceWorkers:'block'})
  page.setDefaultTimeout(15000)
  page.on('dialog',dialog=>dialog.accept())
  await page.route('**/*',route=>new URL(route.request().url()).origin===server.base?route.continue():route.abort())
  await page.addInitScript(k=>sessionStorage.setItem('rehearsal',k),g.keys[i])
  return {page,i,viewport}
 }))
 // UI から実行したイベントはランナーで二重送信しない。
 async function act(a){
  const as=i=>pages.find(p=>p.i===i)?.page
  const button=(page,name)=>page.getByRole('button',{name,exact:true})
  async function submit(page,action,name){
   const result=page.waitForResponse(r=>r.url()===server.base+'/play'&&r.request().postDataJSON().action===action)
   const [response]=await Promise.all([result,button(page,name).click()])
   if(!response.ok()||(await response.json()).error)throw Error(action+' の画面操作に失敗')
  }
  if(a.kind==='start'){
   const op=as(operator)
   await op.getByLabel('制限時間（分）').fill(String(g.s.minutes))
   await submit(op,'control','ゲーム開始')
   return true
  }
  if(a.kind!=='scan'||a.error||!as(a.who)||!as(a.target))return false
  const hunter=as(a.who),runner=as(a.target)
  const partner=paired&&a.target===pair[0]?as(pair[1]):null
  if(partner){
   // 捕獲をまたいで両方のページを保持。相方だけ通信を切り、再接続時の既存の同期を使う。
   await partner.context().setOffline(true)
   await partner.waitForFunction(()=>!navigator.onLine)
   await button(partner,'↻ 更新').click()
   await partner.locator('.sync-warning').waitFor()
  }else await Promise.all([hunter.goto(server.base),runner.goto(server.base)])
  await button(runner,'捕獲用QRを提示').click()
  // QR はメモリ内でのみ受け渡し、画像・ログには記録しない。
  const qr=await runner.locator('.catch-dialog svg').evaluate(svg=>new XMLSerializer().serializeToString(svg))
  await hunter.evaluate(async svg=>{
   const canvas=document.createElement('canvas')
   canvas.width=canvas.height=400
   const image=new Image()
   image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)
   await image.decode()
   const ctx=canvas.getContext('2d')
   ctx.imageSmoothingEnabled=false
   setInterval(()=>ctx.drawImage(image,0,0,400,400),120)
   Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>canvas.captureStream(8)})
  },qr)
  await submit(hunter,'scan','QRを読み取って捕獲')
  if(await button(runner,'閉じる').isVisible())await button(runner,'閉じる').click()
  if(partner){
   assert(await button(partner,'捕獲用QRを提示').isVisible())
   await partner.context().setOffline(false)
   await partner.waitForFunction(()=>navigator.onLine)
   // 片方はオンライン復帰、もう片方は通常の15秒ポーリングを待つ。
   await Promise.all([runner,partner].map(async p=>{
    await button(p,'QRを読み取って捕獲').waitFor({timeout:23000})
    assert.equal(await button(p,'捕獲用QRを提示').count(),0)
    assert.equal(await p.locator('.sync-warning').count(),0)
   }))
  }
  return true
 }
 async function capture(a,log){
  console.log('撮影',a.shot)
  const active=pages.filter(({i})=>i!==pair[1]||['open','posted','before','caught','ended','preview','published'].includes(a.shot))
  const results=await Promise.allSettled(active.map(async({page,i,viewport})=>{
   const save=async label=>{
    const file=[g.s.id,a.at,label,i,viewport.width+'x'+viewport.height].join('-')+'.png'
    await page.screenshot({path:dir+'/'+file,fullPage:true,animations:'disabled',timeout:20000})
    log.images.push(file)
   }
   const button=name=>page.getByRole('button',{name,exact:true})
   const member=paired&&pair.includes(i)
   if(a.shot==='map'){
    const live=page.waitForResponse(r=>r.url()===server.base+'/play'&&r.request().postDataJSON().action==='live')
    const [r]=await Promise.all([live,button('↻ 更新').click()])
    const {body}=await r.json()
    assert.equal(body.now,g.now)
    assert(body.markers.length>=teams.length)
    await page.locator('.maplibregl-marker').first().waitFor()
   }
   else if(member&&a.shot==='posted')await button('↻ 更新').click()
   else if(member&&a.shot==='published')await button('公開状況を更新').click()
   else if(!member||a.shot!=='caught')await page.goto(server.base)
   if(g.live.phase==='waiting')await page.getByText(i===operator?'開始待ち':'編成を確認',{exact:true}).first().waitFor()
   else if(g.live.phase==='running'){
    if(i===operator)await button('一時停止').waitFor()
    else await page.getByRole('navigation',{name:'ゲーム画面'}).waitFor()
    if(i!==operator)await button(g.live.teams[teamOf(i)].hunter?'QRを読み取って捕獲':'捕獲用QRを提示').waitFor()
    if(['open','posted'].includes(a.shot)){
     if(i!==operator&&!(member&&a.shot==='posted'))await button('LOG UP').click()
     await page.locator('.log-round').first().waitFor()
     if(member){
      const submit=button('撮影する')
      if(a.shot==='open')await submit.waitFor()
      else {
       const own=page.locator('.log-team-grid article').filter({has:page.getByText(teams[teamOf(i)].name,{exact:true})})
       await own.locator('h4').filter({hasText:'+50pt'}).waitFor()
       assert.equal(await own.count(),1)
       assert.equal(await submit.count(),0)
       assert.equal(await button('遅刻で撮影する').count(),0)
      }
     }
     if(a.shot==='posted'){
      await page.locator('.log-round').first().scrollIntoViewIfNeeded()
      await page.locator('.log-round img').nth(3).waitFor({state:'attached'})
      await page.locator('.log-round img').evaluateAll(images=>Promise.all(images.map(img=>img.decode())))
     }
    }else if(a.shot==='mission'&&i!==operator){
     await button('ミッション').click()
     await page.getByText(/達成履歴 1/).first().waitFor()
    }else if(i!==operator&&['penalty','caught'].includes(a.shot)){
     if(member&&a.shot==='caught'){
      await page.locator('.gps-marker.hunter:not(.wide)').first().waitFor()
      assert.equal(await page.locator('.gps-marker.hunter.wide').count(),0)
      await save('convertedmap')
     }
     await button('ゲーム状況').click()
     if(member&&a.shot==='caught'){
      const rows=page.locator('.sides li').filter({has:page.locator('i.oni')})
      await rows.nth(1).waitFor()
      assert.deepEqual(await rows.locator('span').allTextContents(),['詳細','詳細'])
     }
    }
    else {
     await page.locator('canvas.maplibregl-canvas').first().waitFor()
     await page.getByText('地図を読込中',{exact:true}).waitFor({state:'hidden'})
    }
   }else if(a.shot==='published'||(a.shot==='preview'&&i===operator)){
    await page.locator('.standing').first().waitFor()
    if(member){
     const row=page.locator('.standing').filter({hasText:teams[teamOf(i)].name})
     await row.filter({hasText:'150 pt'}).first().waitFor()
     assert.equal(await button('公開状況を更新').count(),0)
    }
    if(a.shot==='published'){
     for(const [n,name] of ['チーム・個人','アワード','リプレイ','写真・共有'].entries()){
      await button(name).click()
      await page.locator('.finish nav button[aria-pressed=true]').filter({hasText:name}).waitFor()
      if(n===2){
       await page.locator('.atlas').waitFor()
       await page.getByText('軌跡を読み込み中…').waitFor({state:'hidden'})
       if(await button('軌跡を再取得').count())throw Error('リプレイ取得失敗')
      }
      if(n===3)await page.getByLabel('共有画像プレビュー').waitFor()
      await save('tab'+n)
     }
     await button('全体').click()
    }
   }else {
    await button('公開状況を更新').waitFor()
    assert.equal(await page.locator('.standing').count(),0)
    assert.equal(await button('アワード').count(),0)
   }
   await save(a.shot)
   if(i===operator&&a.shot==='preview'&&g.summary.awards.length){
    await button('表彰式をプレビュー').click()
    for(let n=0;n<3;n++)await button('次 →').click()
    const ceremony=page.getByRole('dialog',{name:'表彰式'})
    await ceremony.getByText(g.summary.awards[0].winner,{exact:true}).waitFor()
    await save('ceremony')
   }
  }))
  const failure=results.findIndex(r=>r.status==='rejected')
  if(failure>=0){
   await active[failure].page.screenshot({path:dir+'/failure.png'})
   throw Error('視点 '+active[failure].i+' '+results[failure].reason.message.slice(0,200))
  }
  if(a.shot==='map'){
   const pc=await browser.newPage({viewport:{width:1440,height:940}})
   await pc.goto(server.desk)
   await pc.locator('tbody tr').first().waitFor()
   assert.equal(await pc.locator('tbody tr').count(),g.s.people.length)
   assert.equal(await pc.locator('#who option').count(),g.s.players.length)
   assert.equal(await pc.locator('#map circle').count(),g.s.players.length)
   await pc.screenshot({path:dir+'/desk.png',fullPage:true})
   log.images.push('desk.png')
   await pc.close()
  }
 }
 return {act,capture,close:()=>browser.close()}
}
