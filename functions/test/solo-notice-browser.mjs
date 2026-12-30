import {chromium} from "playwright-core";
import assert from "node:assert/strict";
const base="https://yamanote-escape.web.app";
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
try{
  const page=await browser.newPage({viewport:{width:375,height:800},serviceWorkers:"block"});
  const calls=[];
  await page.route("**/*",route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    if(url.hostname==="identitytoolkit.googleapis.com"){
      const user={localId:"discord:fixture"};
      return route.fulfill({headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"*"},json:path.endsWith("lookup")?{users:[user]}:{...user,idToken:"fixture",refreshToken:"fixture",expiresIn:"3600"}});
    }
    if(url.origin!==base)return route.abort();
    if(path==="/__/firebase/init.json")return route.fulfill({json:{projectId:"yamanote-escape",apiKey:"fixture",appId:"demo"}});
    if(path==="/api/discord")return route.fulfill({json:{customToken:"fixture"}});
    if(path==="/api/roster"){
      const task=req.postDataJSON();
      if(task.action==="status")return route.fulfill({json:{name:"運営テスト",username:"fixture",operator:true,joined:false}});
      if(task.action==="list")return route.fulfill({json:{participants:[],published:[],draft:null,revision:0}});
      if(task.action==="demo"){
        calls.push(task);
        return route.fulfill({json:task.command==="list"?{items:[]}:{sent:true}});
      }
      return route.abort();
    }
    return route.fulfill({path:process.cwd()+"/apps/web/dist"+(/^\/assets\/[a-zA-Z0-9_.-]+$/.test(path)?path:"/index.html")});
  });
  await page.goto(base+"/auth/discord/callback?code=fixture&state=fixture");
  await page.getByText(/運営用の参加者名簿/).click();
  await page.getByText(/デモ・シミュレーション/).click();
  await page.getByText("ひとりで試す →").click();
  await page.locator(".demo-trigger").click();
  await page.locator(".solo-sheet").getByRole("button",{name:"通知",exact:true}).click();
  await page.getByRole("button",{name:"Discord通知を開始"}).click();
  await page.getByText(/Discordへの通知を開始しました/).waitFor();
  await page.getByRole("button",{name:"VC入室を試す"}).click();
  await page.getByText("Discordへ送信しました。").waitFor();
  assert.equal(calls.filter(c=>c.command==="verify").length,1);
  assert.equal(calls.filter(c=>c.command==="notify").at(-1).channel,undefined);
  assert.equal(calls.filter(c=>c.command==="notify").at(-1).text,"TEAM 02-1 がVCに入室");
  if(process.env.BOT_SCREENSHOT)await page.screenshot({path:process.env.BOT_SCREENSHOT});
}finally{await browser.close();}
