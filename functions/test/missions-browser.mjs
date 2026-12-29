// ブラウザ2台・架空の認証・ローカルFirestore。全リクエストを横取りし、外部へは送信しない。
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { missionStore } from "../lib/mission-store.js";

assert.match(process.env.FIRESTORE_EMULATOR_HOST??"",/^127\.0\.0\.1:\d+$/);
const db=getFirestore(initializeApp({projectId:"demo-yamanote-escape"}));
const event=db.collection("events").doc();
const api=missionStore(event);
const teams=["a","b"].map((id,i)=>({id,name:"TEAM "+(i+1),members:[id],hunter:i===1}));
await event.collection("setup").doc("teams").set({published:teams,game:{duration:3600000,remaining:3600000,caught:[],runningSince:Date.now()-30000}});

const base="https://yamanote-escape.web.app";
const executablePath=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
assert(executablePath,"CHROME_BIN にChromeの場所を指定してください");
const browser=await chromium.launch({executablePath,args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"]});
const issues=[];
async function phone(user) {
  const page=await browser.newPage({viewport:{width:390,height:844},geolocation:{longitude:139.7267,latitude:35.7208,accuracy:6},permissions:["geolocation","camera"],serviceWorkers:"block"});
  page.setDefaultTimeout(12000);
  page.on("pageerror",e=>issues.push(e.name));
  page.on("dialog",d=>d.accept());
  await page.route("**/*",async route=>{
    const req=route.request();
    const url=new URL(req.url()),path=url.pathname;
    if(url.hostname==="identitytoolkit.googleapis.com") {
      const profile={localId:"discord:fixture"+user.uid};
      return route.fulfill({headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"*"},
        json:path.endsWith("lookup")?{users:[profile]}:{...profile,idToken:"fixture",refreshToken:"fixture",expiresIn:"3600"}});
    }
    if(url.origin!==base) return route.abort();
    if(path==="/__/firebase/init.json") return route.fulfill({json:{projectId:"yamanote-escape",apiKey:"fixture",appId:"demo"}});
    if(path==="/api/discord") return route.fulfill({json:{customToken:"fixture"}});
    if(path==="/api/roster") {
      const task=req.postDataJSON();
      if(task.action==="live")return route.fulfill({json:{teams:teams.map(t=>({...t,mine:t.id===user.uid})),phase:"running",duration:3600000,remaining:3570000,revision:1,publishedRevision:1}});
      if(task.action==="mission"){
        try{return route.fulfill({json:await api(user.uid,false,task,{request:()=>assert.fail()})});}
        catch(e){issues.push(e.message);return route.fulfill({status:400,json:{error:e.message}});}
      }
      if(task.action==="status")return route.fulfill({json:{name:"テスト",username:"fixture",operator:false,joined:true,team:{name:"TEAM 1",revision:1,partner:{name:"ペア",username:"fixture"}}}});
      issues.push("本番操作");
      return route.abort();
    }
    const file=/^\/assets\/[a-zA-Z0-9_.-]+$/.test(path)?path:"/index.html";
    return route.fulfill({path:process.cwd()+"/apps/web/dist"+file});
  });
  return page;
}
const button=(page,name)=>page.getByRole("button",{name,exact:true});
const callback=base+"/auth/discord/callback?code=fixture&state=fixture";
try{
  for(const uid of ["a","b"]){
    const page=await phone({uid});
    await page.goto(callback);
    await button(page,"ミッション").click();
    await page.locator(".visits article").first().waitFor();
    assert.equal(await page.locator(".visits article").count(),21);
    if(uid==="a"){
      if(process.env.MISSION_PREVIEW)await page.screenshot({path:"docs/planning/mission-list.png"});
      await button(page,"撮影する").first().click();
      await button(page,"撮影").click();
      await page.getByText(/達成済み/).first().waitFor();
    }else{
      assert.equal(await button(page,"撮影する").count(),0);
      await page.getByRole("button",{name:/達成履歴/}).click();
      await page.locator(".visit-photo img").waitFor();
      await button(page,"ゲーム状況").click();
      await page.getByRole("heading",{name:"鬼陣営"}).waitFor();
    }
    await page.close();
  }
  assert.deepEqual(issues,[]);
  console.log("架空の撮影・鬼の履歴閲覧・陣営一覧を確認");
}finally{await browser.close();await db.terminate();}
