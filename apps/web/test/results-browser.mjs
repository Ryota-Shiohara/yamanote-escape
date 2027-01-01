// ローカル Vite と架空のサーバー応答だけで実画面を確認する。
import {createServer} from "vite";
import {chromium} from "playwright-core";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
import {summarize} from "../../../functions/lib/results.js";
import {rules} from "../../../functions/lib/log-up-state.js";
const root=fileURLToPath(new URL("../",import.meta.url));
const dir=fileURLToPath(new URL("../../../docs/design/screenshots/",import.meta.url));
process.chdir(root);
const server=await createServer({root,optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']},server:{host:"127.0.0.1",port:0},plugins:[{name:"test-session",enforce:"pre",load(id){
 if(id.endsWith('/src/main.tsx'))return `import React from "react";
import {createRoot} from "react-dom/client";
import "/src/style.css";import Results from "/src/Results.tsx";
import {MemoryRouter} from "react-router";
import {Entry} from "/src/Entry.tsx";
import {EventGps} from "/src/Devices.tsx";
import {LogUpCamera} from "/src/LiveLogUp.tsx";
import "/src/rooms.css";
const root=createRoot(document.querySelector("#root"));window.openResults=mode=>root.render(React.createElement(Results,{admin:mode==="admin",key:mode,back:()=>{},logout:()=>{}}));
window.extra=mode=>{
 const h=React.createElement;
 const element=mode==="entry"?h(MemoryRouter,null,h(Entry,{admin:false,busy:false,error:"",logout:()=>{}})):
 mode==="gps"?h(EventGps,{phase:"running"}):h(LogUpCamera,{key:mode,available:true,close:()=>{},submit:async()=>{},seconds:150,mission:mode==="mission"?{name:"駅前広場",line:"駅前の時計"}:undefined});
 root.render(h("div",{className:mode==="entry"?"":"live"},element));
};
window.openResults("user");`;
 if(id.endsWith("/src/session.ts"))return "export const roster=task=>window.mock(task)";
}}]});
await server.listen();
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||(process.platform==="win32"?"C:/Program Files/Google/Chrome/Application/chrome.exe":"/usr/bin/google-chrome")});
try{
 const published=["TEAM BLUE","TEAM RED","TEAM GOLD"].map((name,i)=>({id:String(i),name,hunter:i===2,members:["p"+i]}));
 const started=Date.UTC(2026,7,15,1),duration=3600000;
 const plan={published,started,game:{duration,remaining:0,runningSince:null,end:"time",caught:[1]},log:{rounds:{},rules:rules(),missions:{0:250,1:100}}};
 const route=(shift)=>Array.from({length:120},(_,i)=>({x:139.70+i*.00051,y:35.69+Math.sin(i/20)*.03+shift,t:i*30000,a:8,segment:1}));
 const {paths,...summary}=summarize(plan,[{at:started,t:0,kind:"start"},{at:started+1200000,t:1200000,kind:"mission",team:0,delta:250},{at:started+2400000,t:2400000,kind:"capture",team:1,by:2,actor:"p2"},{at:started+duration,t:duration,kind:"time"}],{p0:"アオ",p1:"アカ",p2:"キン"},{p0:route(0),p1:route(.02),p2:route(.001)},{});
 const errors=[];
 const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:"reduce"});
 page.setDefaultTimeout(10000);
 page.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
 const origin=server.resolvedUrls.local[0];
 await page.route("**/*",route=>{
  const url=route.request().url();
  if(!url.startsWith(origin))return route.abort();
  if(url===origin)return route.fulfill({contentType:"text/html",body:'<meta charset="utf-8"><meta name="viewport" content="width=device-width"><div id="root"></div><script type="module" src="/src/main.tsx"></script>'});
  return route.continue();
 });
 await page.addInitScript(({summary,paths})=>{navigator.mediaDevices.getUserMedia=async()=>{const canvas=document.createElement("canvas");canvas.width=640;canvas.height=480;const ctx=canvas.getContext("2d");ctx.fillStyle="#22344f";ctx.fillRect(0,0,640,480);return canvas.captureStream(10)};
 window.mock=async task=>{
  if(task.action==="status")return {joined:false,name:"アオ",username:"fixture"};
  if(task.action==="gps")return {rows:[{name:"自分",own:true,enabled:false}],now:1};
  if(task.command==="photo"){
   const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");
   ctx.fillStyle="#184a9c";ctx.fillRect(0,0,300,150);ctx.fillStyle="white";ctx.font="bold 30px sans-serif";ctx.fillText("TOKYO / DEMO",30,85);
   return {photos:[canvas.toDataURL("image/jpeg").split(",")[1]],position:{latitude:35.69,longitude:139.72}};
  }
  if(task.command==="path")return {path:paths[task.index]};
  if(task.command==="list")return {events:[{started:summary.started,id:"ye-001"}]};
  if(window.mode==="error")throw Error();
  if(window.mode==="waiting")return {version:0};
  if(window.mode==="loading")return new Promise(()=>{});
  const summaryCopy=structuredClone(summary);
  if(window.mode==="empty"){summaryCopy.awards=[];summaryCopy.players.forEach(p=>p.coverage=0);summaryCopy.near=[]}
  if(window.mode==="hunter"){summaryCopy.victory="鬼陣営の勝利";summaryCopy.teams[0].caught=summaryCopy.end-10000}
  return {event:"ye-001",version:1,confirmed:1,public:1,summary:{...summaryCopy,photos:[{team:0,round:"12345678",at:summary.started}]}};
 }},{summary,paths});
 await page.goto(origin);
 const click=text=>page.getByRole("button",{name:text,exact:true}).click();
 const shot=async name=>{
  await page.evaluate(()=>document.fonts.ready);
  assert(await page.locator(".finish").evaluate(el=>el.scrollWidth<=el.clientWidth+1),name);
  await page.screenshot({path:dir+"results-"+name+".png"});
 };
 await page.locator(".finalHero").waitFor();await shot("overview");
 await page.locator(".standing").last().scrollIntoViewIfNeeded();await shot("ranking");
 await click("チーム・個人");await page.waitForTimeout(100);await shot('team');await page.getByLabel('グラフ').selectOption('rank');await shot('trend');
 await page.locator("article").last().scrollIntoViewIfNeeded();await shot("player");
 await click("アワード");await page.waitForTimeout(100);await shot('awards');
 await click("リプレイ");await page.locator(".atlas circle").first().waitFor();
 await click("▶ 再生");await click("一時停止");
 await page.getByLabel("再生時刻").fill("1800000");await page.locator('.finish nav').evaluate(el=>el.scrollIntoView());await shot('map');await page.locator('.atlas').click();await click('全域');
 await page.getByText("タイムライン").scrollIntoViewIfNeeded();await shot("timeline");
 await click("写真・共有");await page.getByRole("button",{name:/TEAM BLUE .*LOG UP/}).click();
 await page.getByAltText("写真 1").waitFor();await shot("album");
 await page.locator("canvas").scrollIntoViewIfNeeded();await shot("share");
 const download=page.waitForEvent("download");await click("PNG保存");assert.equal((await download).suggestedFilename(),"yamanote-escape.png");
 await page.getByAltText("写真 1").click();await page.getByLabel("縦横比").selectOption("1350");await page.locator("canvas").scrollIntoViewIfNeeded();await shot("post");
 await click("過去の結果");await page.getByText("ARCHIVE").waitFor();await shot("library");
 for(const mode of ["loading","empty","hunter","waiting","error","admin"]){
  await page.evaluate(m=>{window.mode=m;window.openResults(m)},mode);
  if(mode==="empty"){await click("アワード");await page.getByText("該当する賞はありません。").waitFor();await shot(mode);continue}
  if(mode==="loading"){await page.getByRole("status").waitFor();await shot(mode);continue}
  await page.locator(mode==="hunter"?".finalHero":mode==="waiting"?".finalHero":mode==="error"?"[role=alert]":".desk").waitFor();await shot(mode);
 }
 await page.setViewportSize({width:1366,height:768});
 await page.getByText("表彰順・写真を設定").click();
 await page.getByLabel("発表写真").selectOption("0");await page.waitForTimeout(100);
 await click("表彰式をプレビュー");await shot("opening");await page.keyboard.press("ArrowRight");await shot("ceremony");await page.keyboard.press("ArrowRight");await page.getByAltText("思い出の写真").waitFor();await shot("photo-slide");await page.keyboard.press("ArrowRight");await page.keyboard.press("ArrowRight");await shot("award-slide");
 await page.keyboard.press("Escape");assert.equal(await page.locator(".showtime").count(),0);
 await page.setViewportSize({width:390,height:844});
 for(const mode of ["entry","gps","logup","mission"]){
  await page.evaluate(m=>window.extra(m),mode);
  if(mode==="entry")await page.getByText("過去のリザルト →").waitFor();
  if(mode==="gps"){await click("GPS");await page.locator("dialog[open]").waitFor()}
  if(mode==="logup"||mode==="mission")await page.getByText(/写真と撮影地点は手動削除/).waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({path:dir+"results-"+mode+".png"});
  if(mode==="gps"){await page.locator("dialog[open]").evaluate(d=>d.scrollTop=d.scrollHeight);await page.screenshot({path:dir+"results-gps-bottom.png"})}
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();await server.close()}
