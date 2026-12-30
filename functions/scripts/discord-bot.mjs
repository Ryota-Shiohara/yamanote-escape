import {autoOpen} from "../lib/log-up.js";
import {due} from "../lib/log-up-state.js";
import {watch,changed} from "./bot-cache.mjs";
import {createHash,randomUUID} from "node:crypto";
import {initializeApp} from "firebase-admin/app";
import {getFirestore} from "firebase-admin/firestore";
import {firstEvent,applicationId,origin} from "../lib/discord.js";
import {view,current} from "../lib/game.js";
import {eventPayload} from "../lib/discord-embed.js";
import {visits,active,initialRule} from "../lib/missions.js";
import {connect} from "../../services/voice/client.mjs";
import {voiceNoticeUntil} from "../../services/voice/arrival.mjs";
import {layout,matches,reconcile,Problem,validateRoleBinding,voiceRoutes} from "../../services/voice/layout.mjs";
import {commands,authorize,reference} from "../../services/voice/commands.mjs";
import {detect} from "../../services/owntracks/alerts.mjs";
import {prepare,logUp} from "./bot-events.mjs";

const {guildId:guild,operatorRoleId:staff}=firstEvent;
const token=process.env.DISCORD_BOT_TOKEN;
if(!token||process.env.YE_CONFIRM_GUILD!==guild)throw new Error("対象サーバーとBotの起動設定を確認してください");
const db=getFirestore(initializeApp({projectId:"yamanote-escape"}));
const event=db.collection("events").doc(firstEvent.id);
const setup=event.collection("setup"),runtime=setup.doc("discordBot");
const settings=watch(setup.doc("discordConfig")),published=watch(setup.doc("teams"));
const participants=watch(event.collection("participants"));
const rounds=watch(event.collection("logUpRounds").orderBy("hour","desc").limit(1));
let saved,voice,busy=false,timer,lastSync=0,lastRevision,lastUsers,lastWarningCheck=0;
function invalidate(){
  saved=undefined;
  for(const source of [settings,published,participants,rounds])source.close();
}
const owner=randomUUID();
const lock=setup.doc("discordLease");
let leaseUntil=0;
async function renew(){
  leaseUntil=await db.runTransaction(async tx=>{
    const row=await tx.get(lock);
    const now=Date.now();
    if(row.get("until")>now&&row.get("owner")!==owner)throw new Problem("別のBotが稼働中です。");
    if(row.get("owner")!==owner||row.get("until")<=now)invalidate();
    const until=now+90000;
    tx.set(lock,{owner,until});
    return until;
  });
}
function assertLease(){
  if(leaseUntil<=Date.now()+5000)throw new Problem("同期の実行権を再確認しています。");
}
const safe=e=>e instanceof Problem?e.message:"処理に失敗しました。権限・接続と反映済みの差分を確認してください。";

async function run(client,interaction){
  const api=client.rest;
  const name=interaction?.commandName;
  const action=interaction?.options.getSubcommand(false);
  const uid="discord:"+interaction?.user.id;
  const root="/guilds/"+guild;
  if(interaction){
    const member=await api.get(root+"/members/"+interaction.user.id);
    if(member.user.id!==interaction.user.id)throw new Problem("本人確認に失敗しました。");
    authorize(name,member,staff,(await event.collection("participants").doc(uid).get()).exists);
  }
  if(!saved)saved=(await runtime.get()).data()??{ids:{},active:false};
  const state=structuredClone(saved);
  state.ids??={};
  if(!name&&!state.active){voice=null;for(const source of [settings,published,participants,rounds])source.close();return;}

  const [config,teams]=interaction?await db.getAll(setup.doc("discordConfig"),setup.doc("teams")):
    await Promise.all([settings.read(),published.read()]);
  const enabled=config.get("enabled")??["sync"];
  if(!name&&!enabled.includes("sync"))participants.close();
  state.manual=config.get("manual")??[];
  const plan=teams.data()??{published:[],revision:0};
  if(!name && due(plan,Date.now())){assertLease();await autoOpen(event);}
  if(name==="bot")return (state.active?"設定済み":"停止中")+"　"+(state.error||"異常なし")+"　未送信 "+(state.queue?.length??0)+" 件";
  if(name&&!["setup","sync","emergency"].includes(name))
    return reference(name,{event,plan,uid,state,origin,view,visits,active,initialRule});
  const save=async()=>{
    assertLease();
    await runtime.set(state);
    saved=structuredClone(state);
  };
  const structure=layout(plan,{...state.numbers});
  const rooms=structure.rooms;
  if(action==="bind"){
    const key=interaction.options.getString("key",true),id=interaction.options.getString("id",true);
    state.ids??={};
    if(Object.hasOwn(structure.roles,key)){
      const [roles,member]=await Promise.all([api.get(root+"/roles"),api.get(root+"/members/"+applicationId)]);
      validateRoleBinding({key,id,oldId:state.ids[key],roles,member,guild,staff,bot:applicationId,names:structure.roles,registered:state.ids});
    }else{
      if(!/^[1-9]\d{16,19}$/.test(id)||[guild,staff,applicationId,...Object.values(state.ids)].includes(id)||state.ids[key])
        throw new Problem("使用中または不正なIDです。");
      const room=rooms.find(r=>r.key===key);
      const channel=(await api.get(root+"/channels")).find(c=>c.id===id);
      if(!room||!channel||channel.type!==room.type||channel.name!==room.name)
        throw new Problem("部屋の種類・名前・キーを確認してください。");
    }
    state.ids[key]=id;
    state.numbers=structure.numbers;
    await save();
    return "登録しました。/setup check で権限と構成を確認してください。";
  }
  const ids={...state.ids,bot:applicationId,staff,everyone:guild};
  async function send(key,content,nonce,rich=false,capture){
    const room=rooms.find(r=>r.key===key);
    if(!ids[key]||state.manual.includes(key)||state.manual.includes(room.parent)||state.manual.includes(room.access))
      throw new Problem("通知先が未設定または手動管理中です "+key);
    const channel=await api.get("/channels/"+ids[key]);
    if(channel.guild_id!==guild||!matches(channel,room,ids))throw new Problem("通知先の公開範囲を確認してください "+key);
    assertLease();
    await api.post("/channels/"+channel.id+"/messages",{body:{...(rich?eventPayload(content,false,ids.player,capture):{content,allowed_mentions:{parse:[]}}),nonce,enforce_nonce:true}});
  }
  if(name==="emergency"){
    if(!state.active||!enabled.includes(name))throw new Problem("緊急連絡は停止中です。");
    await send(name,"【緊急連絡】"+interaction.options.getString("message",true),interaction.id);
    return "緊急連絡に投稿しました。";
  }
  const now=Date.now();
  const archive=action==="archive";
  if(archive&&(!plan.game||!current(plan.game,now).end))throw new Problem("ゲーム終了後に実行してください。");
  const apply=!name||action==="apply"||archive;
  const members=name?await event.collection("participants").select().get():
    enabled.includes("sync")?await participants.read():null;
  const users=members?.docs.map(d=>d.id)??[];
  const rosterKey=users.join(",");
  if(name||enabled.includes("sync")&&(lastRevision!==plan.revision||lastUsers!==rosterKey||now-lastSync>=120000)){
    const changes=await reconcile({api,guild,staff,bot:applicationId,plan,users,state,apply,archive,save,guard:async()=>{
      assertLease();
      const [latest,settings]=await db.getAll(teams.ref,config.ref);
      const idsNow=(await event.collection("participants").select().get()).docs.map(d=>d.id);
      if(idsNow.join(",")!==rosterKey||latest.get("revision")!==teams.get("revision")||settings.get("revision")!==config.get("revision"))
        throw new Problem("編成または設定が変更されました。再同期してください。");
    }});
    if(apply){
      Object.assign(ids,state.ids);
      state.active=!archive;
      state.checked=Date.now();state.error=false;
      if(archive){voice=null;state.queue=[];}
      if(name||changed(saved,state,Date.now()))await save();
      lastSync=now;lastRevision=plan.revision;lastUsers=rosterKey;
    }
    if(name){
      const counts=new Map();
      for(const c of changes)counts.set(c,(counts.get(c)??0)+1);
      return (archive?"管理ロール解除・同期停止":apply?"反映完了":"変更予定")+"　"+changes.length+" 件\n"+
        [...counts].map(([c,n])=>c+(n>1?" × "+n:"")).join("\n");
    }
  }
  const game=plan.game&&current(plan.game,now);
  voice=null;
  const voiceUntil=voiceNoticeUntil(enabled.includes("voice"),now);
  if(voiceUntil!==null){
    const channels=await api.get(root+"/channels");
    const routes=voiceRoutes(rooms,ids,state.manual,channels);
    voice={guild,routes,until:voiceUntil,send:async({voice:source,target},message)=>{
      assertLease();
      if(Date.now()>=voiceUntil)throw new Problem("通知先の確認期限が切れています。");
      const [from,to]=await Promise.all([api.get("/channels/"+ids[source.key]),api.get("/channels/"+ids[target.key])]);
      if(from.guild_id!==guild||to.guild_id!==guild||!matches(from,source,ids)||!matches(to,target,ids))
        throw new Problem("入室通知先の公開範囲を確認してください。");
      assertLease();
      if(Date.now()>=voiceUntil)throw new Problem("通知先の確認期限が切れています。");
      await api.post("/channels/"+to.id+"/messages",{body:{content:message.content,allowed_mentions:{parse:[]}}});
    }};
  }
  if(game){
    state.numbers=structure.numbers;
    prepare(state,plan,enabled,now);
    if(enabled.includes("logup")&&!game.end)await logUp(rounds,state,now);
    else rounds.close();
    const mode=config.get("detectionMode")??"off";
    const monitor=mode!=="off"&&!game.end&&game.runningSince!==null;
    if(!monitor||state.queue.some(m=>m.room==="alerts")||now-lastWarningCheck>=30000){
      const activeAlerts=monitor?await detect(event,mode,now,state.alerts,async(owner,kind,key)=>{
        const id=owner.slice(8);
        if(!/^discord:[1-9]\d{16,19}$/.test(owner))return;
        const text=kind==="gps"?"GPSの更新が止まっています。端末の設定を確認してください。":
          "ペアとの距離が離れています。安全な場所で合流してください。";
        assertLease();
        await api.get(root+"/members/"+id);
        let failed=false;
        try{await client.users.send(id,{content:text,allowedMentions:{parse:[]}});}catch{failed=true;}
        state.alerts??={};
        state.alerts[owner]=key;
        state.queue.unshift({room:"alerts",owner,warning:key,text:"<@"+id+"> "+text+(failed?"（DM未達）":""),key:randomUUID().replaceAll("-","").slice(0,24),deadline:now+60000});
        await save();
      }):{};
      state.queue=state.queue.filter(m=>m.room!=="alerts"||activeAlerts[m.owner]===m.warning);
      state.alerts=activeAlerts;
      lastWarningCheck=monitor?now:0;
    }
    if(state.queue.length&&changed(saved,state,now))await save();
    const failedRooms=new Set();
    for(const m of [...state.queue]){
      if(failedRooms.has(m.room))continue;
      try{
        if(!m.deadline||m.deadline>Date.now())await send(m.room,m.text,m.key,["feed","result","logup"].includes(m.room),m.capture);
      }catch{failedRooms.add(m.room);continue;}
      state.queue=state.queue.filter(item=>item.key!==m.key);
      await save();
    }
    if(failedRooms.size)throw new Problem("未送信の通知があります。権限と手動設定を確認 "+[...failedRooms].join("、"));
  }
  if(state.error||changed(saved,state,now)){
    state.checked=now;state.error=false;
    await save();
  }
}

async function execute(client,i){
  if(busy){if(i)await i.editReply("同期処理中です。少し待って再実行してください。");return;}
  busy=true;
  try{
    assertLease();
    const result=await run(client,i);
    if(i)await i.editReply({content:result.slice(0,1950),allowedMentions:{parse:[]}});
  }catch(e){
    if(i)await i.editReply(safe(e));
    else{
      voice=null;
      if(leaseUntil>Date.now()+5000&&(saved?.error!==safe(e)||Date.now()-saved.checked>=90000)){
        saved=undefined;
        await runtime.set({error:safe(e),checked:Date.now()},{merge:true});
      }
    }
  }finally{busy=false;}
}

try{
  await connect(token,()=>leaseUntil>Date.now()+5000&&voice?.until>Date.now()?voice:null,client=>{
    client.on("interactionCreate",i=>{
      if(!i.isChatInputCommand()||i.guildId!==guild||i.applicationId!==applicationId)return;
      if(process.argv[2]==="register"||leaseUntil<Date.now()+5000)return;
      i.deferReply({flags:64}).then(()=>execute(client,i)).catch(()=>console.error("コマンド応答失敗"));
    });
    client.once("clientReady",async()=>{
      try{
        if(client.user.id!==applicationId)throw new Problem("Botが一致しません。");
        const server=await client.guilds.fetch(guild);
        if(process.argv[2]==="register"){
          for(const command of commands)await server.commands.create(command);
          console.log("コマンド登録完了");
          await client.destroy();return;
        }
        for(let attempt=0;;attempt++){
          try{await renew();break;}catch(e){
            if(!(e instanceof Problem)||attempt>=19)throw e;
            await new Promise(resolve=>setTimeout(resolve,5000));
          }
        }
        const tick=async()=>{
          try{
            if(leaseUntil<=Date.now()+45000)await renew();
            await execute(client);
          }catch{voice=null;console.error("同期の実行権または保存先を確認してください");}
        };
        if(process.env.YE_REGISTER_COMMANDS==="1"){
          const hash=createHash("sha256").update(JSON.stringify(commands)).digest("hex");
          if((await runtime.get()).get("commandsHash")!==hash){
            for(const command of commands){assertLease();await server.commands.create(command);}
            await runtime.set({commandsHash:hash},{merge:true});
            saved=undefined;
          }
        }
        timer=setInterval(tick,15000);
        await tick();
      }catch{clearInterval(timer);invalidate();console.error("Botの初期化に失敗しました");await client.destroy();await db.terminate();process.exitCode=1;}
    });
    for(const signal of ["SIGINT","SIGTERM"])process.once(signal,()=>{clearInterval(timer);invalidate();void client.destroy();void db.terminate();});
  });
}catch{console.error("Discord接続失敗");process.exitCode=1;}
