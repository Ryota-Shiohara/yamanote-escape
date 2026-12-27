// 運営端末からの明示実行専用。Functions の配布物には含めない。
import { pathToFileURL } from "node:url";
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { firstEvent, applicationId } from "../lib/discord.js";

const guild=firstEvent.guildId;
const snowflake=id=>typeof id==="string" && /^[1-9]\d{16,19}$/.test(id);
const check=ok=>{if(!ok) throw new Error("設定・権限・編成を確認してください");};
const view=1024n;
const voice=1048576n|2097152n;
const text=2048n|65536n;
const channelAccess=type=>view|text|(type===2?voice:0n);

export function groups(room) {
  check(/^[a-f0-9]{32}$/.test(room.round) && room.game && Array.isArray(room.game.caught));
  check(room.published.filter(t=>t.hunter===true).length===1 &&
    room.game.caught.every(i=>Number.isInteger(i) && room.published[i]?.hunter===false));
  const seen=new Set(),hunters=[];
  const teams=room.published.map((t,i)=>{
    check(/^(?:[1-9]|1[0-4])$/.test(t.id) && t.members.length>=1 && t.members.length<=2);
    const users=t.members.map(uid=>{
      check(typeof uid==="string" && /^discord:[1-9]\d{16,19}$/.test(uid) && !seen.has(uid));
      seen.add(uid);
      return uid.slice(8);
    });
    if(t.hunter || room.game.caught.includes(i)) hunters.push(...users);
    return {key:"team-"+t.id,users};
  });
  check(teams.length>=2 && new Set(teams.map(t=>t.key)).size===teams.length && hunters.length>0);
  return [...teams,{key:"hunters",users:hunters}];
}

function validatePrivate(channel,role,type) {
  const acl=channel.permission_overwrites;
  check(channel.type===type && Array.isArray(acl));
  const expected=new Map([[guild,0],[role,0],[applicationId,1]]);
  for(const o of acl) {
    check(expected.get(o.id)===o.type && expected.delete(o.id));
    check(BigInt(o.allow??0)===(o.id===guild?0n:channelAccess(type)));
    check(BigInt(o.deny??0)===(o.id===guild?view:0n));
  }
  check(!expected.size);
}

export function expired({fixedUntil,game},now) {
  return !!game.end || (fixedUntil!=null ? now>=fixedUntil :
    game.runningSince!==null && now>=game.runningSince+game.remaining);
}

// ロールIDはこのツールの作成記録だけを信用する。同名衝突や手動変更時は停止。
export async function reconcile(room,registry,manual,request,save,apply=false) {
  const wanted=groups(room);
  const prefix="ye-"+room.round.slice(0,12)+"-";
  const roles=await request("GET","roles");
  const channels=await request("GET","channels");
  const members=new Map();
  for(const id of new Set(wanted.flatMap(g=>g.users))) {
    const m=await request("GET","members/"+id);
    check(m.user?.id===id && !m.user.bot && Array.isArray(m.roles));
    members.set(id,m.roles);
  }
  const keys=new Set(wanted.map(g=>g.key));
  const assigned=new Set();
  for(const table of [manual,registry]) {
    for(const [key,row] of Object.entries(table)) {
      check(keys.has(key) && row && typeof row==="object");
      for(const field of ["voice","text"]) {
        if(table===registry && !Object.hasOwn(row,field)) continue;
        check(snowflake(row[field]) && !assigned.has(row[field]));
        assigned.add(row[field]);
      }
    }
  }
  // 先に全グループを検査し、後半で設定不備が見つかった場合も書き込みを防ぐ。
  async function prepare(apply,registry) {
    const changes=[];
    for(const group of wanted) {
      const {key,users}=group;
      const name=prefix+key;
      if(manual[key]) {
        // 既存チャンネルは運営が権限を管理する。自動変更の対象にしない。
        for(const [kind,type] of [["text",0],["voice",2]]) {
          const id=manual[key][kind];
          check(snowflake(id) && channels.some(c=>c.id===id && c.type===type));
        }
        continue;
      }
      const saved=registry[key]??={};
      if(!saved.role) {
        check(!roles.some(r=>r.name===name));
        changes.push(key+" ロール作成");
        if(apply) {
          const r=await request("POST","roles",{name,permissions:"0",mentionable:false,hoist:false});
          check(snowflake(r.id) && r.name===name && r.permissions==="0");
          roles.push(r);saved.role=r.id;save(registry);
        }
      }
      const role=saved.role;
      if(role) {
        const r=roles.find(r=>r.id===role);
        check(snowflake(role) && role!==guild && role!==firstEvent.operatorRoleId && r?.name===name && !r.managed && r.permissions==="0");
        check(!channels.some(c=>c.id!==saved.text && c.id!==saved.voice &&
          c.permission_overwrites?.some(o=>o.id===role)));
      }
      for(const [kind,type] of [["text",0],["voice",2]]) {
        const title=name+"-"+kind;
        if(!saved[kind]) {
          check(!channels.some(c=>c.name===title));
          changes.push(key+" "+kind+" 作成");
          if(apply) {
            const allow=String(channelAccess(type));
            const channel=await request("POST","channels",{name:title,type,permission_overwrites:[
              {id:guild,type:0,deny:String(view)},
              {id:role,type:0,allow},
              {id:applicationId,type:1,allow},
            ]});
            check(snowflake(channel.id));
            channels.push(channel);saved[kind]=channel.id;save(registry);
          }
        }
        if(saved[kind]) {
          const c=channels.find(c=>c.id===saved[kind]);
          check(c?.name===title);
          validatePrivate(c,role,type);
        }
      }
      const actions=[];
      for(const [id,have] of members) {
        const needed=users.includes(id);
        if(needed!==have.includes(role)) actions.push([needed?"PUT":"DELETE",id]);
      }
      if(actions.length) changes.push(key+" 付与 "+actions.filter(([op])=>op==="PUT").length+" / 解除 "+actions.filter(([op])=>op==="DELETE").length);
      if(apply) for(const [method,id] of actions) await request(method,"members/"+id+"/roles/"+role);
    }
    return changes;
  }
  const plan=await prepare(false,structuredClone(registry));
  return apply?prepare(true,registry):plan;
}

export function voiceConfig(room,registry,manual,checkedAt) {
  if(room.syncRooms!==true || room.voice!==true) return ()=>null;
  const channels=new Set(groups(room).map(({key})=>(manual[key]??registry[key])?.voice));
  check([...channels].every(snowflake));
  return (now=Date.now())=>now>=checkedAt && now-checkedAt<20000 && !expired(room,now)
    ? {guild,channels}:null;
}

async function main() {
  const args=process.argv.slice(2);
  check(args.length===1 && ["plan","apply","watch"].includes(args[0]));
  const id=process.env.YE_TEST_ID;
  const bot=process.env.DISCORD_BOT_TOKEN;
  check(/^[a-f0-9]{32}$/.test(id) && bot && !process.env.CI && !process.env.FIRESTORE_EMULATOR_HOST);
  const apply=args[0]!=="plan";
  if(apply) check(process.env.YE_CONFIRM_GUILD===guild);
  const {initializeApp}=await import("firebase-admin/app");
  const {getFirestore}=await import("firebase-admin/firestore");
  const db=getFirestore(initializeApp({projectId:"yamanote-escape"}));
  const ref=db.doc("events/"+firstEvent.id+"/testGames/"+id);
  const directory=new URL("../../private-event-data/",import.meta.url);
  const manualFile=new URL("channels.json",directory);
  const manual=existsSync(manualFile)?JSON.parse(readFileSync(manualFile,"utf8")):{};
  const request=async(method,path,body)=>{
    const url="https://discord.com/api/v10/guilds/"+guild+"/"+path;
    const response=await fetch(url,{method,headers:{Authorization:"Bot "+bot,"Content-Type":"application/json"},
      body:body?JSON.stringify(body):undefined,redirect:"error",signal:AbortSignal.timeout(9000)});
    if(!response.ok) throw new Error("Discord");
    return response.status===204?null:response.json();
  };
  let activeRound,previous,client,registry;
  let currentVoice=()=>null;
  try {
    do {
      const checkedAt=Date.now();
      const [snap]=await db.getAll(ref,{fieldMask:["syncRooms","voice","round","published","game.caught","game.end","game.runningSince","game.remaining","fixedUntil"]});
      const room=snap.data();
      check(room?.game && (!activeRound || activeRound===room.round));
      if(room.syncRooms!==true) {
        console.log("部屋同期が許可されていないため停止しました");
        break;
      }
      activeRound=room.round;
      groups(room);
      const file=new URL(room.round+".json",directory);
      const save=registry=>{
        mkdirSync(directory,{recursive:true,mode:0o700});
        const tmp=new URL(room.round+".new",directory);
        writeFileSync(tmp,JSON.stringify(registry),{mode:0o600});
        renameSync(tmp,file);
      };
      if(expired(room,Date.now()) && room.game.end!=="all") break;
      const signature=JSON.stringify(groups(room));
      if(signature!==previous) {
        currentVoice=()=>null;
        registry=existsSync(file)?JSON.parse(readFileSync(file,"utf8")):{};
        const actions=await reconcile(room,registry,manual,request,save,apply);
        console.log(apply?"反映済み":"計画のみ",actions);
        previous=signature;
      }
      if(args[0]!=="watch" || expired(room,Date.now())) break;
      currentVoice=voiceConfig(room,registry,manual,checkedAt);
      if(currentVoice() && !client) {
        const {connect}=await import("../../services/voice/client.mjs");
        client=await connect(bot,()=>currentVoice());
      }
      await delay(15000);
    } while(true);
  } finally {
    currentVoice=()=>null;
    await client?.destroy();
    await db.terminate();
  }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  main().catch(()=>{console.error("中断しました。対象、作成記録、権限、接続を確認し、plan で再確認してください。");process.exitCode=1;});
}
