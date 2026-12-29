// ブラウザ2台・架空の認証・ローカルFirestore。全リクエストを横取りし、外部へは送信しない。
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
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
  page.setDefaultTimeout(30000);
  // カメラの切り替えに非対応の環境でも、架空の映像で撮影フローを検証する。
  if(process.env.MISSION_CANVAS_CAMERA)await page.addInitScript(()=>{
    Object.defineProperty(navigator.mediaDevices,"getUserMedia",{value:async()=>{
      const canvas=document.createElement("canvas");
      canvas.width=480;canvas.height=600;
      const ctx=canvas.getContext("2d");
      const stream=canvas.captureStream(12);
      const timer=setInterval(()=>{
        if(!stream.active){clearInterval(timer);return;}
        ctx.fillStyle="#adc9ef";ctx.fillRect(0,0,480,600);
        ctx.fillStyle="#224886";ctx.fillRect(120,150,240,300);
      },80);
      return stream;
    }});
  });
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
    if(url.hostname==="cyberjapandata.gsi.go.jp")return route.fulfill({headers:{"Access-Control-Allow-Origin":"*"},body:""});
    if(url.origin!==base) return route.abort();
    if(path==="/__/firebase/init.json") return route.fulfill({json:{projectId:"yamanote-escape",apiKey:"fixture",appId:"demo"}});
    if(path==="/api/discord") return route.fulfill({json:{customToken:"fixture"}});
    if(path==="/api/roster") {
      const task=req.postDataJSON();
      if(user.uid==="demo"){
        if(task.action==="status")return route.fulfill({json:{name:"運営",username:"fixture",operator:true,joined:false,team:null}});
        if(task.action==="list")return route.fulfill({json:{participants:[],draft:null,published:[],revision:0}});
        if(task.action==="demo" && task.command==="list")return route.fulfill({json:{items:[]}});
        issues.push("デモからの予期しない通信");
        return route.abort();
      }
      if(task.action==="gps" && task.command==="health")return route.fulfill({json:{rows:[{name:"自分",own:true,enabled:true}],now:Date.now()}});
      if(task.action==="profile")return route.fulfill({json:{profiles:teams.map((t,i)=>({
        name:t.name,initialHunter:t.hunter,photo:null,members:[{name:i?"架空の鬼":"架空の逃走者",photo:null}]
      }))}});
      if(task.action==="live")return route.fulfill({json:{markers:[{team:0,label:"1",point:[139.72,35.69],hunter:false,radius:0,area:"詳細",measuredAt:Math.floor(Date.now()/1000)}],teams:teams.map(t=>({...t,mine:t.id===user.uid})),phase:"running",duration:3600000,remaining:3570000,revision:1,publishedRevision:1}});
      if(task.action==="mission"){
        try{return route.fulfill({json:await api(user.uid,false,task,{request:()=>assert.fail()})});}
        catch(e){issues.push(e.message);return route.fulfill({status:400,json:{error:e.message}});}
      }
      if(task.action==="status")return route.fulfill({json:{name:"テスト",username:"fixture",operator:false,joined:true,team:{name:"TEAM 1",revision:1,partner:{name:"ペア",username:"fixture"}}}});
      issues.push("本番操作");
      return route.abort();
    }
    const file= /^\/mission-examples\/\d+\.jpg$/.test(path)?path:/^\/assets\/[a-zA-Z0-9_.-]+$/.test(path)?path:"/index.html";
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
    if(uid==="a"){
      await button(page,"GPS").click();
      await page.getByText("登録済み・未受信").waitFor();
      await button(page,"閉じる").click();
      await page.locator(".gps-marker.portrait-pin").click();
      await page.locator(".profile-card").getByText("架空の逃走者").waitFor();
      assert.equal(await page.locator(".map-tools").isVisible(),false);
      await button(page,"詳細を閉じる").click();
    }
    await button(page,"ミッション").click();
    await page.locator(".visit-list li").first().waitFor();
    if(uid==="a")await page.locator(".visit-ready").waitFor();
    assert.equal(await page.locator(".visit-list li").count(),uid==="a"?21:22);
    if(uid==="a"){
      await page.locator(".visit-ready img").waitFor();
      await page.locator(".visit-ready img").evaluate(img=>img.decode());
      assert.equal(await page.locator(".visit-ready").count(),1);
      assert.equal(await page.locator(".visit-area").count(),6);
      assert.equal(await page.getByRole("button",{name:/を地図で見る$/}).count(),21);
      assert.equal(await page.locator(".visit-list").first().evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(" ").length),2);
      if(process.env.MISSION_PREVIEW)await page.screenshot({path:"docs/planning/mission-list.png"});
      await button(page,"国会議事堂").click();
      await page.locator(".visit-detail img").evaluate(img=>img.decode());
      assert.equal(await page.locator(".visit-detail").getByRole("button").count(),2);
      await button(page,"閉じる").click();
      const portrait=Buffer.from(await page.evaluate(()=>{
        const canvas=document.createElement("canvas");
        canvas.width=320;canvas.height=400;
        const ctx=canvas.getContext("2d");
        ctx.fillStyle="#adc9ef";ctx.fillRect(0,0,320,400);
        ctx.fillStyle="#224886";ctx.beginPath();ctx.arc(160,144,80,0,2*Math.PI);ctx.fill();
        ctx.beginPath();ctx.arc(160,400,143,0,2*Math.PI);ctx.fill();
        return canvas.toDataURL("image/jpeg").split(",")[1];
      }),"base64");
      await button(page,"撮影する").first().click();
      await page.locator(".log-front-view").waitFor();
      await button(page,"撮影").click();
      await page.locator(".log-captured-inset").waitFor();
      await button(page,"2枚を送信").waitFor();
      assert.equal((await event.collection("missionPhotos").doc("1-a").get()).exists,false);
      await page.getByText(/自動送信まで/).waitFor();
      if(process.env.MISSION_REVIEW_PREVIEW){
        // 画面例だけ履歴と同じ架空の写真を使用。送信データは模擬カメラのまま。
        await page.locator(".log-camera-review img").evaluateAll(async ([outer,inner],avatar)=>{
          outer.src="/mission-examples/1.jpg";
          inner.src=avatar;
          await Promise.all([outer.decode(),inner.decode()]);
        },"data:image/jpeg;base64,"+portrait.toString("base64"));
        await page.screenshot({path:"docs/planning/mission-review.png"});
      }
      const auto=!!process.env.MISSION_AUTO_SEND;
      if(!auto)await button(page,"2枚を送信").click();
      await page.getByRole("button",{name:"達成履歴 1"}).waitFor({timeout:45000});
      assert.equal(await page.locator(".visit-ready").count(),0);
      // 模擬カメラの送信を確認した後、履歴の画面例には生成画像を使う。
      const sample=id=>readFileSync("apps/web/public/mission-examples/"+id+".jpg");
      const captured=event.collection("missionPhotos").doc("1-a");
      const saved=await captured.get();
      assert.equal(saved.get("photos").length,2);
      if(auto){
        const post=await event.collection("missionPosts").doc("1-a").get();
        assert.ok(post.createTime.toMillis()-post.get("capturedAt")>=25000);
      }
      if(process.env.MISSION_PREVIEW)await captured.update({photos:[sample(1),portrait]});
      for(const [visit,longitude,latitude] of [[2,139.7215,35.7089],[12,139.7653,35.6816],[11,139.75,35.6603]]){
        await api("a",false,{command:"submit",visit,consent:true,capturedAt:Date.now(),
          location:{longitude,latitude,accuracy:6,capturedAt:Date.now()},
          photos:[sample(visit).toString("base64"),portrait.toString("base64")]},{request:()=>assert.fail()});
      }
    }else{
      assert.equal(await button(page,"撮影する").count(),0);
      assert.equal(await page.locator(".visit-list [data-completed=true]").count(),4);
      if(process.env.MISSION_PREVIEW)await page.screenshot({path:"docs/planning/mission-completed.png"});
      await page.locator(".visit-name").filter({hasText:"護国寺"}).click();
      const firstInset=page.locator(".visit-detail .log-photo-inset img");
      await firstInset.waitFor();
      assert.ok(await firstInset.evaluate(img=>{
        const r=img.getBoundingClientRect();
        return img.naturalWidth>0 && document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===img.closest("button");
      }));
      assert.equal(await page.locator(".visit-detail img[src^='/mission-examples']").count(),0);
      await page.locator(".visit-detail img").evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())));
      if(process.env.MISSION_PREVIEW)await page.screenshot({path:"docs/planning/mission-record.png"});
      await button(page,"閉じる").click();
      await page.getByRole("button",{name:/達成履歴/}).click();
      await page.locator(".visit-photo img").nth(7).waitFor();
      await page.locator(".visit-photo img").evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())));
      const tile=await page.locator(".visit-gallery .log-photo-tile").first().boundingBox();
      assert(Math.abs(tile.width/tile.height-0.8)<0.01);
      await page.getByText("護国寺",{exact:true}).waitFor();
      assert.equal(await page.locator(".visit-record time").count(),4);
      assert.equal(await page.locator(".visit-record h3").first().innerText(),"芝公園4号地");
      assert.equal(await page.locator(".visit-gallery").evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(" ").length),2);
      if(process.env.MISSION_PREVIEW)await page.screenshot({path:"docs/planning/mission-history.png"});
      await button(page,"芝公園4号地の写真を拡大").click();
      await page.getByRole("button",{name:/撮影地点を見る/}).waitFor();
      const inset=button(page,"前後の写真を入れ替える").first();
      await inset.click();
      assert.equal(await inset.getAttribute("aria-pressed"),"true");
      const full=page.locator(".log-camera-review .log-photo-main img");
      await full.evaluate(img=>img.decode());
      assert(await full.evaluate(img=>img.naturalWidth<img.naturalHeight && getComputedStyle(img).objectFit==="contain"));
      await button(page,"閉じる").click();
      await button(page,"ゲーム状況").click();
      await page.getByRole("heading",{name:"鬼陣営"}).waitFor();
    }
    await page.close();
  }
  const demo=await phone({uid:"demo"});
  await demo.goto(callback);
  await demo.getByText(/運営用の参加者名簿/).click();
  await demo.getByText(/デモ・シミュレーション/).click();
  await demo.getByText(/ひとりで試す/).click();
  await demo.getByLabel("視点",{exact:true}).selectOption("1");
  await button(demo,"ミッション地点").waitFor();
  await button(demo,"ミッション").click();
  await button(demo,"国会議事堂").click();
  await demo.locator(".visit-detail img").evaluate(img=>img.decode());
  if(process.env.MISSION_PREVIEW)await demo.screenshot({path:"docs/planning/mission-detail.png"});
  await button(demo,"デモで撮影").click();
  await demo.locator(".log-front-view").waitFor();
  await button(demo,"撮影").click();
  await button(demo,"撮り直す").click();
  await button(demo,"撮影").click();
  await button(demo,"デモで達成").click();
  await button(demo,"達成履歴 1").click();
  await demo.locator(".visit-photo img").nth(1).waitFor();
  await button(demo,"ゲーム状況").click();
  await button(demo,"ミッション").click();
  await button(demo,"達成履歴 1").click();
  await demo.locator(".visit-photo img").nth(1).waitFor();
  await button(demo,"開催中 22").click();
  await demo.locator(".visit-name").filter({hasText:"国会議事堂"}).click();
  await demo.locator(".visit-detail .visit-photo img").nth(1).waitFor();
  assert.equal(await button(demo,"デモで撮影").count(),0);
  await button(demo,"国会議事堂の内カメラの写真を拡大").click();
  await demo.locator(".log-camera-review").waitFor();
  await demo.locator(".log-camera-review").getByRole("button",{name:"閉じる"}).click();
  await button(demo,"閉じる").click();
  await button(demo,"迎賓館赤坂離宮を地図で見る").click();
  const card=demo.locator(".map-visit");
  const pin=demo.locator('.poi.missions[title="迎賓館赤坂離宮"]');
  await card.locator("img").evaluate(img=>img.decode());
  assert.match(await card.innerText(),/未達成/);
  assert.match(await card.innerText(),/半径/);
  assert.match(await card.innerText(),/pt/);
  assert.ok(await card.evaluate(el=>el.closest(".pin-label").offsetHeight<=el.closest(".field").offsetHeight*.35));
  await button(demo,"詳細を閉じる").click();
  await pin.click();
  await card.waitFor();
  if(process.env.MISSION_MAP_PREVIEW)await demo.screenshot({path:"docs/planning/mission-map-card.png"});
  await button(demo,"詳細を閉じる").click();
  await button(demo,"ミッション").click();
  await button(demo,"国会議事堂を地図で見る").click();
  await button(demo,"詳細を閉じる").click();
  await demo.locator(".poi.missions.completed").click();
  await card.locator(".visit-photo img").nth(1).waitFor();
  assert.match(await card.innerText(),/達成済み/);
  assert.equal(await demo.locator(".poi.missions.completed:visible").count(),1);
  assert.equal(await demo.locator(".poi.missions:visible").count(),22);
  await demo.close();
  assert.deepEqual(issues,[]);
  console.log("架空の撮影・鬼の履歴閲覧・陣営一覧を確認");
}finally{await browser.close();await db.terminate();}
