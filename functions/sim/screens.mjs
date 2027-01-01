import {chromium} from 'playwright-core'
import {existsSync} from 'node:fs'
export async function screens(g,server,dir){
 const executablePath=[process.env.CHROME_BIN,'C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&existsSync(p))
 const browser=await chromium.launch({executablePath,args:['--enable-unsafe-swiftshader']})
 const pages=await Promise.all([0,2,4,6].map(async i=>{
  const viewport=i===6?{width:1280,height:850}:{width:390,height:844}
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
   const op=as(6)
   await op.getByLabel('制限時間（分）').fill(String(g.s.minutes))
   await submit(op,'control','ゲーム開始')
   return true
  }
  if(a.kind!=='scan'||a.error||!as(a.who)||!as(a.target))return false
  const hunter=as(a.who),runner=as(a.target)
  await Promise.all([hunter.goto(server.base),runner.goto(server.base)])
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
  await button(runner,'閉じる').click()
  return true
 }
 async function capture(a,log){
  console.log('撮影',a.shot)
  const results=await Promise.allSettled(pages.map(async({page,i,viewport})=>{
   const save=async label=>{
    const file=[g.s.id,a.at,label,i,viewport.width+'x'+viewport.height].join('-')+'.png'
    await page.screenshot({path:dir+'/'+file,fullPage:true,animations:'disabled',timeout:20000})
    log.images.push(file)
   }
   const button=name=>page.getByRole('button',{name,exact:true})
   await page.goto(server.base)
   if(g.live.phase==='waiting')await page.getByText(i===6?'開始待ち':'編成を確認',{exact:true}).first().waitFor()
   else if(g.live.phase==='running'){
    if(i===6)await button('一時停止').waitFor()
    else await page.getByRole('navigation',{name:'ゲーム画面'}).waitFor()
    if(i!==6)await button(g.live.teams[i/2].hunter?'QRを読み取って捕獲':'捕獲用QRを提示').waitFor()
    if(['open','posted'].includes(a.shot)){
     if(i!==6)await button('LOG UP').click()
     await page.locator('.log-round').first().waitFor()
     if(a.shot==='posted'){
      await page.locator('.log-round').first().scrollIntoViewIfNeeded()
      await page.locator('.log-round img').nth(3).waitFor({state:'attached'})
      await page.locator('.log-round img').evaluateAll(images=>Promise.all(images.map(img=>img.decode())))
     }
    }else if(a.shot==='mission'&&i!==6){
     await button('ミッション').click()
     await page.getByText(/達成履歴 1/).first().waitFor()
    }else if(i!==6&&['penalty','caught'].includes(a.shot))await button('ゲーム状況').click()
    else {
     await page.locator('canvas.maplibregl-canvas').first().waitFor()
     await page.getByText('地図を読込中',{exact:true}).waitFor({state:'hidden'})
    }
   }else if(a.shot==='published'||(a.shot==='preview'&&i===6)){
    await page.locator('.standing').first().waitFor()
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
   }else await button('公開状況を更新').waitFor()
   await save(a.shot)
   if(i===6&&a.shot==='preview'&&g.summary.awards.length){
    await button('表彰式をプレビュー').click()
    for(let n=0;n<3;n++)await button('次 →').click()
    const ceremony=page.getByRole('dialog',{name:'表彰式'})
    await ceremony.getByText(g.summary.awards[0].winner,{exact:true}).waitFor()
    await save('ceremony')
   }
  }))
  const failure=results.findIndex(r=>r.status==='rejected')
  if(failure>=0){
   await pages[failure].page.screenshot({path:dir+'/failure.png'})
   throw Error('視点 '+pages[failure].i+' '+results[failure].reason.message.slice(0,200))
  }
  if(a.shot==='map'){
   const pc=await browser.newPage({viewport:{width:1440,height:940}})
   await pc.goto(server.desk)
   await pc.locator('tbody tr').first().waitFor()
   await pc.screenshot({path:dir+'/desk.png',fullPage:true})
   log.images.push('desk.png')
   await pc.close()
  }
 }
 return {act,capture,close:()=>browser.close()}
}
