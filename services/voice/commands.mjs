import {Problem} from "./layout.mjs";
const descriptions={
  setup:"サーバー初期設定",sync:"公開編成の同期",bot:"Botの稼働確認",emergency:"緊急連絡を全体に投稿",
  help:"使い方",game:"ゲーム状況",time:"残り時間",team:"自分のチーム",status:"自分の陣営",
  mission:"受付中のミッション",score:"自チームの承認済みミッション得点",map:"ゲーム画面を開く",rules:"ルールを開く"
};
const actions={setup:["check","preview","bind","apply"],sync:["status","preview","apply","archive"],bot:["status"]};
const labels={bind:"既存のロール・部屋をIDで登録",check:"権限と構成を確認",preview:"変更予定を確認",apply:"変更を反映",status:"現在の状態を確認",archive:"終了後に管理ロールを解除し同期を停止"};
export const commands=Object.entries(descriptions).map(([name,description])=>({
  name,description,options:actions[name]?.map(key=>({type:1,name:key,description:labels[key],...(key==="bind"?{options:[{type:3,name:"key",description:"対象キー",required:true},{type:3,name:"id",description:"既存のDiscord ID",required:true}]}:{})}))??
    (name==="emergency"?[{type:3,name:"message",description:"公開する連絡文（個人情報・位置は不可）",required:true,max_length:500}]:[])
}));
export function authorize(name,member,staff,registered) {
  if(!Object.hasOwn(descriptions,name)||member.user?.bot)throw new Problem("利用できません。");
  if(actions[name]||name==="emergency"){
    if(!member.roles.includes(staff))throw new Problem("運営ロールが必要です。");
  }else if(!registered&&!["help","rules","map"].includes(name))throw new Problem("Webで参加登録してください。");
}
export async function reference(name,{event,plan,uid,state,origin,view,visits,active,initialRule}) {
  if(name==="help")return commands.filter(c=>!actions[c.name]&&c.name!=="emergency").map(c=>"/"+c.name+"　"+c.description).join("\n");
  if(name==="map")return origin;
  if(name==="rules")return state.ids?.rules?"<#"+state.ids.rules+">":"運営にルールを確認してください。";
  const game=view(plan,uid,Date.now());
  const index=game.teams.findIndex(t=>t.mine);
  if(index<0)return "編成の公開をお待ちください。";
  const own=plan.published[index];
  const phase={waiting:"開始前",running:"進行中",paused:"一時停止中",ended:"終了"}[game.phase];
  if(name==="game"||name==="time")return phase+"　残り "+Math.ceil(game.remaining/60000)+" 分";
  if(name==="status")return game.teams[index].hunter?"鬼":"逃走者";
  if(name==="team"){
    const partner=own.members.find(m=>m!==uid);
    const row=await event.collection("participants").doc(partner).get();
    return own.name+"　相方 "+(row.get("name")??"未確認");
  }
  if(name==="score"){
    const rows=await event.collection("missionPosts").where("team","==",own.id).select("pending","points").get();
    return "承認済みミッション　"+rows.docs.reduce((n,r)=>n+(r.get("pending")?0:r.get("points")),0)+" pt";
  }
  if(game.phase!=="running")return "受付時間外です。";
  const rules=(await event.collection("setup").doc("missions").get()).get("rules")??{};
  return visits.filter(m=>active({...initialRule,...rules[m.id]},game.duration-game.remaining)).map(m=>m.name).join("・")||"受付中のミッションはありません。";
}
