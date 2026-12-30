// Discord APIの数値は権限ビット。ロール自体にはサーバー権限を付けない。
const view=1024, send=2048, history=65536, connect=1048576, speak=2097152;
const read=view|history, chat=read|send, talk=chat|connect|speak;
export const required=talk|16|268435456;
export class Problem extends Error {}

// Discordでは同じpositionの場合、IDが小さいロールが上位になる。
export function compareRoles(a,b) {
  if(a.id===b.id)return 0;
  if(a.position!==b.position)return a.position>b.position?1:-1;
  return BigInt(a.id)<BigInt(b.id)?1:-1;
}
function highestRole(roles,member,guild){
  return roles.filter(r=>r.id===guild||member.roles.includes(r.id))
    .reduce((top,role)=>!top||compareRoles(role,top)>0?role:top,null);
}

// ロールIDを確認してから登録する。同名ロールを自動採用すると想定外の人へ閲覧権限が付く。
export function validateRoleBinding({key,id,oldId,roles,member,guild,staff,bot,names,registered}) {
  if(!Object.hasOwn(names,key))throw new Problem("対象ロールが見つかりません "+key);
  if(!/^[1-9]\d{16,19}$/.test(id)||[guild,staff,bot].includes(id)||
    Object.entries(registered).some(([k,v])=>k!==key&&v===id))throw new Problem("使用中または不正なロールIDです。");
  if(oldId && oldId!==id && roles.some(r=>r.id===oldId))
    throw new Problem("登録済みのロールが存在するため変更できません "+key);
  const role=roles.find(r=>r.id===id);
  const top=highestRole(roles,member,guild);
  if(!role||!top||role.name!==names[key]||role.managed||role.permissions!=="0"||compareRoles(role,top)>=0)
    throw new Problem("対象ロールの名前・権限・順序を確認してください "+key);
}

export function layout(plan, numbers={}) {
  const roles={player:"参加者",runner:"逃走者",hunter:"鬼"};
  const rooms=[];
  function group(key,name,access,items) {
    rooms.push({key:"cat_"+key,name,type:4,access});
    for(const [id,title,mode] of items)
      rooms.push({key:id,name:title,type:mode==="vc"?2:0,access,parent:"cat_"+key,locked:mode==="read"});
  }
  group("info","📢 INFORMATION","everyone",[
    ["news","お知らせ","read"],["rules","ルール","read"],["join","参加方法","read"],["emergency","緊急連絡","read"]]);
  group("game","🚃 GAME","player",[
    ["feed","ゲーム速報","read"],["logup","log-up","read"],["mission","ミッション","read"],["result","結果発表","read"],["allVC","全体通話","vc"]]);
  group("community","💬 COMMUNITY","everyone",[["chat","雑談"],["commands","botコマンド"],["chatVC","雑談","vc"]]);
  group("staff","🔧 STAFF","staff",[["staffChat","運営連絡"],["logs","botログ"],["alerts","異常通知"],["staffVC","運営通話","vc"]]);
  function side(key,title,text,voice) {
    group(key,title,key,[[key+"Chat",text],[key+"VC",voice,"vc"]]);
  }
  side("runner","🏃 逃走者本部","逃走者作戦会議","逃走者通話");
  side("hunter","👹 鬼本部","鬼作戦会議","鬼通話");
  const desired=new Map();
  for(const [i,t] of (plan.published??[]).entries()) {
    const key="team_"+t.id;
    numbers[key]??=Object.keys(numbers).length+1;
    const n=String(numbers[key]).padStart(2,"0");
    roles[key]="TEAM "+n;
    side(key,"🟢 TEAM "+n,"team-"+n,"TEAM "+n);
    const hunter=t.hunter||plan.game?.caught.includes(i);
    for(const uid of t.members) desired.set(uid,[key,hunter?"hunter":"runner"]);
  }
  return {roles,rooms,desired,numbers};
}

export function permissions(room,ids) {
  const acl=new Map();
  const add=(id,type,allow,deny=0)=>acl.set(id,{id,type,allow:String(allow),deny:String(deny)});
  const access=room.access;
  const rights=room.locked?read:room.type===0?chat:talk;
  if(access==="everyone") add(ids.everyone,0,rights,room.locked?send:0);
  else {
    add(ids.everyone,0,0,view|(room.locked?send:0));
    add(ids[access],0,rights);
  }
  if(room.locked) add(ids.staff,0,chat);
  add(ids.bot,1,talk);
  return [...acl.values()];
}
export function matches(channel,room,ids) {
  const actual=channel.permission_overwrites??[], expected=permissions(room,ids);
  return channel.type===room.type && (channel.parent_id??null)===(ids[room.parent]??null) &&
    actual.length===expected.length && expected.every(e=>actual.some(a=>
      a.id===e.id && a.type===e.type && a.allow===e.allow && a.deny===e.deny));
}

// 共通VCは用途の近いテキストへ、陣営・チーム・運営VCは同じ閲覧範囲の部屋へ送る。
export function voiceRoutes(rooms,ids,manual,channels) {
  const routes=new Map();
  const blockedRoles=manual.includes("runner")||manual.includes("hunter")?[...manual,"runner","hunter"]:manual;
  for(const voice of rooms.filter(r=>r.type===2)){
    const textKey=voice.key==="allVC"?"feed":voice.key==="chatVC"?"chat":
      voice.key==="staffVC"?"staffChat":voice.key.replace(/VC$/, "Chat");
    const target=rooms.find(r=>r.key===textKey);
    if(!target||target.type!==0||voice.parent!==target.parent||voice.access!==target.access)continue;
    const blocked=[voice.key,target.key,voice.parent,voice.access].some(key=>blockedRoles.includes(key));
    const valid=room=>ids[room.key]&&channels.some(c=>c.id===ids[room.key]&&matches(c,room,ids));
    if(!blocked&&valid(voice)&&valid(target))routes.set(ids[voice.key],{voice,target});
  }
  return routes;
}

export async function reconcile({api,guild,bot,staff,plan,users,state,save,apply=false,archive=false,guard=async()=>{}}) {
  const root="/guilds/"+guild;
  const [roles,channels,self]=await Promise.all(["/roles","/channels","/members/"+bot].map(p=>api.get(root+p)));
  const own=roles.filter(r=>r.id===guild||self.roles.includes(r.id));
  const bits=own.reduce((b,r)=>b|Number(r.permissions),0);
  const top=highestRole(roles,self,guild);
  const operator=roles.find(r=>r.id===staff);
  if(!top||!operator||self.roles.includes(staff)||(bits&8)|| (bits&required)!==required || compareRoles(operator,top)<=0)
    throw new Problem("Botの権限と順序を確認してください。運営 ＞ Bot ＞ 生成ロール。管理者権限は外してください。");
  const {rooms,roles:names,desired,numbers}=layout(plan,{...state.numbers});
  const ids={...state.ids,everyone:guild,bot,staff};
  const manual=new Set(state.manual);
  const changes=[];
  const missing=[];
  const managed=new Set([...Object.keys(names),...Object.keys(ids).filter(k=>/^team_[a-z0-9-]+$/.test(k))]);
  // チームの部屋には別のキーを使い、過去に公開したチームのロールも解除対象にする。
  for(const key of managed) {
    if(manual.has(key)) continue;
    const r=roles.find(x=>x.id===ids[key]);
    if(!ids[key] && names[key]) {
      if(roles.some(x=>x.name===names[key]))throw new Problem("「"+names[key]+"」は未登録です。ロールIDと閲覧者を確認し /setup bind key:"+key+" で登録してください。");
      missing.push(key); changes.push("ロール作成 "+names[key]); continue;
    }
    if(!r)throw new Problem("登録済みロールが見つかりません "+key+"。復旧するロールのIDを /setup bind で登録してください。");
    if(r.managed||r.id===guild||r.id===staff)throw new Problem("自動管理できないロールです "+key);
    if(compareRoles(r,top)>=0)throw new Problem("ロールをBotより下へ移動してください "+key);
    if(r.permissions!=="0")throw new Problem("ロールのサーバー権限をすべてOFFにしてください "+key);
    if(names[key] && r.name!==names[key])throw new Problem("ロール名を「"+names[key]+"」に戻してください "+key);
    if(channels.some(c=>c.permission_overwrites?.some(o=>o.id===r.id)&&
      !Object.entries(state.ids??{}).some(([id,value])=>value===c.id&&
        (rooms.some(room=>room.key===id&&room.access===key)||[key+"VC",key+"Chat","cat_"+key].includes(id)))))
      throw new Problem("管理外の部屋にロールが使われています "+key);
  }
  if(manual.has("runner")||manual.has("hunter")){
    for(const key of ["runner","hunter"])manual.add(key);
  }
  const create=[];
  for(const room of rooms) {
    if(manual.has(room.key)||manual.has(room.access)||manual.has(room.parent)) continue;
    const c=channels.find(x=>x.id===ids[room.key]);
    if(!ids[room.key] && !channels.some(x=>x.name===room.name&&x.type===room.type)) {
      create.push(room); changes.push("作成 "+room.name);
    } else if(!c||!matches(c,room,ids)) throw new Problem("同名の部屋または権限差異 "+room.name+" ("+room.key+")");
  }
  const remove=[],grant=[];
  const tracked=[...new Set([...users,...(state.tracked??[])])];
  for(const uid of tracked) {
    if(!/^discord:[1-9]\d{16,19}$/.test(uid)) throw new Problem("名簿を確認してください");
    const path=root+"/members/"+uid.slice(8);
    let member;
    try { member=await api.get(path); } catch(e) { if(e.code===10007) continue; throw e; }
    const want=archive||!users.includes(uid)?[]:["player",...(desired.get(uid)??[])];
    for(const key of managed) {
      if(manual.has(key)) continue;
      const has=member.roles.includes(ids[key]);
      if(has!==want.includes(key)) {
        (has?remove:grant).push({path,key});
        changes.push((has?"解除 ":"付与 ")+(names[key]??"旧チーム"));
      }
    }
  }
  if(!apply) return changes;
  if(!changes.length&&tracked.length===state.tracked?.length)return changes;
  await guard();
  state.numbers=numbers; state.tracked=tracked; state.ids??={};
  await save();
  for(const {path,key} of remove) await api.delete(path+"/roles/"+ids[key]);
  if(archive) return changes.filter(x=>x.startsWith("解除"));
  async function remember(key,value) {
    state.ids[key]=ids[key]=value.id;
    await save();
  }
  for(const key of missing) await remember(key,await api.post(root+"/roles",{body:{name:names[key],permissions:"0"}}));
  for(const room of create) await remember(room.key,await api.post(root+"/channels",{body:{
    name:room.name,type:room.type,parent_id:ids[room.parent],permission_overwrites:permissions(room,ids)
  }}));
  if(grant.length)await guard();
  for(const {path,key} of grant) await api.put(path+"/roles/"+ids[key]);
  return changes;
}
