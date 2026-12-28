// ブラウザ2台・架空の認証・ローカルFirestore。全リクエストを横取りし、外部へは送信しない。
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { roomStore } from "../lib/rooms.js";

assert.match(process.env.FIRESTORE_EMULATOR_HOST??"",/^127\.0\.0\.1:\d+$/);
const db=getFirestore(initializeApp({projectId:"demo-yamanote-escape"}));
const api=roomStore(db.doc("events/browser-test"));
const base="https://yamanote-escape.web.app";
const executablePath=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
assert(executablePath,"CHROME_BIN にChromeの場所を指定してください");
const browser=await chromium.launch({executablePath});
const issues=[];
async function phone(user) {
  const page=await browser.newPage({viewport:{width:375,height:760},serviceWorkers:"block"});
  page.setDefaultTimeout(45000);
  page.on("pageerror",e=>issues.push(e.name));
  page.on("dialog",d=>d.accept());
  await page.route("**/*",async route=>{
    const req=route.request();
    const url=new URL(req.url()),path=url.pathname;
    if(url.hostname==="identitytoolkit.googleapis.com") {
      const profile={localId:user.uid};
      return route.fulfill({headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"*"},
        json:path.endsWith("lookup")?{users:[profile]}:{...profile,idToken:"fixture",refreshToken:"fixture",expiresIn:"3600"}});
    }
    if(url.origin!==base) return route.abort();
    if(path==="/__/firebase/init.json") return route.fulfill({json:{projectId:"yamanote-escape",apiKey:"fixture",appId:"demo"}});
    if(path==="/api/discord") return route.fulfill({json:{customToken:"fixture"}});
    if(path==="/api/roster") {
      const task=req.postDataJSON();
      if(task.action==="demo" && task.command==="list") return route.fulfill({json:{items:[]}});
      if(task.action==="room" && user.uid!=="discord:fixture3") {
        try {return route.fulfill({json:await api(user,task)});}
        catch {issues.push(task.command);return route.fulfill({status:400,json:{error:"invalid_game"}});}
      }
      if(task.action==="list" && user.operator) return route.fulfill({json:{participants:[],draft:null,published:[],revision:0}});
      if(task.action==="status") return route.fulfill({json:{name:user.name,username:"fixture",operator:user.operator,joined:false,team:null}});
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
try {
  const hunter=await phone({uid:"discord:fixture1",name:"運営テスト",operator:true});
  const runner=await phone({uid:"discord:fixture2",name:"逃走テスト",operator:false});
  await hunter.goto(callback);
  await hunter.getByText(/運営用の参加者名簿/).click();
  await hunter.getByText(/複数人テストゲーム/).click();
  await button(hunter,"テストゲームを作成").click();
  await button(hunter,"テストに参加する").click();
  await hunter.getByText("運営テスト",{exact:true}).waitFor();
  await hunter.getByText("招待QR・URLを表示").click();
  const link=await hunter.getByLabel("招待URL").inputValue();
  assert(link.startsWith(base+"/#test="));
  await runner.goto(link);
  await runner.getByText("テストゲームへの招待").waitFor();
  await runner.goto(callback);
  await button(runner,"テストに参加する").click();
  await runner.getByText(/参加済みです/).waitFor();
  await button(hunter,"更新").click();
  await hunter.getByText("逃走テスト",{exact:true}).waitFor();
  await button(hunter,"今すぐ開始").click();
  await button(hunter,"参加者画面へ").click();
  await button(hunter,"捕獲する").waitFor();
  if(await button(runner,"更新").isVisible()) await button(runner,"更新").click();
  await button(runner,"QRを提示").click();
  const qr=await runner.locator(".catch-dialog svg").evaluate(svg=>new XMLSerializer().serializeToString(svg));
  await hunter.evaluate(async svg=>{
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=400;
    const image=new Image();
    image.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);
    await image.decode();
    const ctx=canvas.getContext("2d");
    ctx.imageSmoothingEnabled=false;
    setInterval(()=>ctx.drawImage(image,0,0,400,400),120);
    Object.defineProperty(navigator.mediaDevices,"getUserMedia",{value:async()=>canvas.captureStream(8)});
  },qr);
  await hunter.context().setOffline(true);
  await button(hunter,"捕獲する").click();
  await hunter.getByText(/再送待ち/).waitFor();
  await hunter.context().setOffline(false);
  await hunter.getByText("鬼陣営の勝利",{exact:true}).waitFor();
  if(await button(runner,"閉じる").isVisible()) await button(runner,"閉じる").click();
  if(!await runner.locator(".converted").isVisible()) await button(runner,"テスト・更新").click();
  await runner.locator(".converted").waitFor();
  await button(runner,"確認する").click();
  await runner.getByText("鬼陣営の勝利",{exact:true}).waitFor();
  const solo=await phone({uid:"discord:fixture3",operator:true,name:"練習"});
  await solo.goto(callback);
  await solo.getByText(/運営用の参加者名簿/).click();
  await solo.getByText(/デモ・シミュレーション/).click();
  await solo.getByText("ひとりで試す →",{exact:true}).click();
  const view=solo.getByLabel("視点",{exact:true});
  await view.selectOption("11");
  await button(solo,"QR提示").click();
  const action=name=>button(solo.locator(".solo-sheet"),name).click();
  await action("鬼視点に切り替える");
  await action("QR送信を圏外にする");
  await action("このQRを読み取る");
  await action("通信復帰・再送（1件）");
  await button(solo,"確認する").click();
  assert.equal(await view.inputValue(),"1");
  await solo.locator(".demo-trigger").click();
  await action("捕獲");
  await solo.getByLabel("訂正理由").fill("練習");
  await action("捕獲を訂正");
  await action("閉じる");
  await button(solo,"QR提示").waitFor();
  assert.deepEqual(issues,[]);
  console.log("招待・2台の参加・QR映像・圏外再送・陣営転換 OK");
} finally {await browser.close();await db.terminate();}
