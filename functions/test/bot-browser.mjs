// 架空ユーザーのみ。Firebase・Discord・外部アセットへ通信しない。
import {layout} from "../../services/voice/layout.mjs";
import {chromium} from "playwright-core";
import assert from "node:assert/strict";
const base="https://yamanote-escape.web.app";
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
try{
  const page=await browser.newPage({viewport:{width:375,height:800},serviceWorkers:"block"});
  page.setDefaultTimeout(10000);
  let saved,phase="ready";
  const {roles,rooms,numbers}=layout({published:[{id:"abc",members:[],hunter:false}]});
  const resources=[...Object.keys(roles),...rooms.map(room=>room.key)];
  const capture=async suffix=>{
    if(process.env.BOT_SCREENSHOT)await page.screenshot({path:process.env.BOT_SCREENSHOT.replace(".png",suffix+".png")});
  };
  await page.route("**/*",route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    if(url.hostname==="identitytoolkit.googleapis.com"){
      const user={localId:"discord:fixture"};
      return route.fulfill({headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"*"},
        json:path.endsWith("lookup")?{users:[user]}:{...user,idToken:"fixture",refreshToken:"fixture",expiresIn:"3600"}});
    }
    if(url.origin!==base)return route.abort();
    if(path==="/__/firebase/init.json")return route.fulfill({json:{projectId:"yamanote-escape",apiKey:"fixture",appId:"demo"}});
    if(path==="/api/discord")return route.fulfill({json:{customToken:"fixture"}});
    if(path==="/api/roster"){
      const task=req.postDataJSON();
      if(task.action==="status")return route.fulfill({json:{name:"運営テスト",username:"fixture",operator:true,joined:false}});
      if(task.action==="list")return route.fulfill({json:{participants:[{name:"参加者 A",username:"fixture_a"},{name:"参加者 B",username:"fixture_b"}],published:[],draft:null,revision:0}});
      if(task.action!=="discord")return route.abort();
      if(task.command==="save")saved=task;
      return route.fulfill({json:{revision:1,active:phase!=="setup",error:phase==="error",checked:phase==="setup"?0:Date.now(),resources:phase==="setup"?[]:resources,teamNumbers:numbers,manual:["hunter","news"],detectionMode:"off",enabled:["sync","start"],...saved}});
    }
    const file=/^\/assets\/[a-zA-Z0-9_.-]+$/.test(path)?path:"/index.html";
    return route.fulfill({path:process.cwd()+"/apps/web/dist"+file});
  });
  await page.goto(base+"/auth/discord/callback?code=fixture&state=fixture");
  await page.getByText(/運営用の参加者名簿/).click();
  await page.getByText("参加者 A").waitFor();
  await capture("-entry");
  await page.getByRole("button",{name:"Discord 連携設定"}).click();
  const dialog=page.getByRole("dialog",{name:"Discord 連携設定"});
  const tab=name=>dialog.getByRole("button",{name,exact:true}).click();
  const box=name=>dialog.getByRole("checkbox",{name,exact:true});
  const shot=async suffix=>{
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth&&el.querySelector(".ds-body").scrollWidth<=el.querySelector(".ds-body").clientWidth));
    await capture(suffix);
  };
  const body=dialog.locator(".ds-body");
  const scrollTo=async text=>body.evaluate((el,title)=>{
    const target=[...el.querySelectorAll("h3")].find(h=>h.textContent===title);
    if(!target)throw Error(title);
    el.scrollTop+=target.getBoundingClientRect().top-el.getBoundingClientRect().top-6;
  },text);
  await box("GPS 更新停止").waitFor();
  await shot("-off");
  await box("GPS 更新停止").check();
  await box("ペア離脱").check();
  await body.evaluate(el=>el.scrollTop=el.scrollHeight);
  await shot("-editing");
  await tab("通知設定");
  await box("捕獲・訂正").check();
  await shot("-notices");
  await scrollTo("その他の通知");
  await shot("-notices-more");
  await tab("自動管理の対象");
  assert.equal(await box("逃走者・鬼").isChecked(),false);
  assert.ok(await box("逃走者本部の通話").isDisabled());
  await scrollTo("逃走者本部");
  await shot("-manual");
  await box("逃走者・鬼").check();
  assert.ok(await box("逃走者本部の通話").isEnabled());
  assert.ok(await box("TEAM 01").isChecked());
  assert.equal(await box("お知らせ").isChecked(),false);
  await box("お知らせ").check();
  await box("ルール").uncheck();
  await box("案内カテゴリ").uncheck();
  assert.ok(await box("お知らせ").isDisabled());
  await box("案内カテゴリ").check();
  assert.ok(await box("お知らせ").isChecked());
  await dialog.locator(".ds-body").evaluate(el=>el.scrollTop=0);
  await shot("-targets");
  for(const [title,suffix] of [["案内","info"],["ゲーム","game"],["交流","community"],["運営","staff"],["逃走者本部","runner"],["鬼本部","hunter"],["TEAM 01","team"]]){
    await scrollTo(title);
    await shot("-"+suffix);
  }
  await tab("設定を保存");
  await dialog.getByText("設定を保存しました。").waitFor();
  await body.evaluate(el=>el.scrollTop=0);
  await shot("-saved");
  assert.deepEqual(saved.manual,["rules"]);
  assert.equal(saved.detectionMode,"both");
  assert.deepEqual(saved.enabled,["sync","start","capture"]);
  await page.keyboard.press("Escape");
  await dialog.waitFor({state:"hidden"});
  await page.getByRole("button",{name:"Discord 連携設定"}).click();
  await box("GPS 更新停止").waitFor();
  assert.ok(await box("ペア離脱").isChecked());
  await shot("");
  for(phase of ["setup","error"]){
    await tab("再読込");
    await dialog.getByText(phase==="setup"?/自動運用停止中/:/同期・通知エラー/).waitFor();
    await shot("-"+phase);
    if(phase==="setup"){
      await tab("自動管理の対象");
      await shot("-empty");
      await tab("機能設定");
    }
  }
  await page.setViewportSize({width:320,height:600});
  await tab("自動管理の対象");
  assert.equal(await box("ルール").isChecked(),false);
  assert.ok(await dialog.locator(".ds-body").evaluate(el=>el.scrollWidth<=el.clientWidth));
  await tab("閉じる");
  await dialog.waitFor({state:"hidden"});
}finally{await browser.close();}
