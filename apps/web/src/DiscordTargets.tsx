import type {ReactNode} from "react";

type Group = [string,string,string, ...[string,string,string][]];
const groups:Group[]=[
  ["info","案内","",["news","お知らせ","運営からのお知らせを掲載します。"],["rules","ルール","/rules から案内する部屋です。"],["join","参加方法","イベントの参加手順を掲載します。"],["emergency","緊急連絡","/emergency の投稿先です。"]],
  ["game","ゲーム","player",["feed","ゲーム速報","進行や捕獲、残り時間の通知先です。"],["logup","LOG UP","撮影の受付開始を通知します。"],["mission","ミッション","達成通知の送信先として設定できます。"],["result","結果発表","終了時の陣営別の組数を投稿します。"],["allVC","全体通話","参加者全員で話せる通話です。"]],
  ["community","交流","",["chat","雑談","全員が使えるテキストです。"],["commands","Botコマンド","コマンドを使うための部屋です。"],["chatVC","雑談通話","全員で話せる通話です。"]],
  ["staff","運営","",["staffChat","運営連絡","運営専用のテキストです。"],["logs","Botログ","Botの記録を共有するための部屋です。"],["alerts","異常通知","GPS更新停止やペア離脱を運営に知らせます。"],["staffVC","運営通話","運営だけが使える通話です。"]],
];
function side(key:string,name:string):Group{
  return [key,name,key,[key+"Chat",name+"のテキスト","メンバーだけで作戦を共有できます。"],[key+"VC",name+"の通話","メンバーだけで通話できます。"]];
}
export type TargetData={resources:string[];manual:string[];teamNumbers?:Record<string,number>};
export function DiscordTargets({data,sync,row}:{data:TargetData;sync:boolean;
  row:(keys:string[],name:string,detail:string,blocked?:string)=>ReactNode}){
  const all=new Set(data.resources);
  if(!all.size)return <p className="ds-note">まだ管理対象がありません。Discord で /setup apply を実行後、再読込してください。</p>;
  const teams=Object.entries(data.teamNumbers??{}).sort((a,b)=>a[1]-b[1])
    .map(([key,n])=>[key,"TEAM "+String(n).padStart(2,"0")] as const);
  const sides=["runner","hunter"].filter(k=>all.has(k));
  const paused=(key:string)=>data.manual.includes(key);
  const seen=new Set<string>();
  function item(keys:string[],name:string,detail:string,blocked?:string){
    const found=keys.filter(k=>all.has(k));
    found.forEach(k=>seen.add(k));
    return found.length?row(found,name,detail,blocked):null;
  }
  const sections=[...groups,side("runner","逃走者本部"),side("hunter","鬼本部"),...teams.map(([key,name])=>side(key,name))];
  return <>
    <p className="ds-note">チェックした対象をBotが管理します。外した対象はDiscordで手動管理し、その部屋へのBot通知も停止します。</p>
    {!sync&&<p className="ds-warning">定期同期は停止中です。選択内容は /sync apply での手動実行にも使われます。</p>}
    <h3>ロール</h3>
    {item(["player"],"参加者","参加登録に合わせてゲーム用の閲覧権限を付けます。")}
    {item(sides,"逃走者・鬼","捕獲や訂正に合わせて両陣営のロールを切り替えます。")}
    {teams.map(([key,name])=>item([key],name,"公開編成に合わせて付与し、捕獲後も維持します。"))}
    {sections.map(([key,name,role,...rooms])=>{
      const parent="cat_"+key;
      if(!all.has(parent)&&!rooms.some(([id])=>all.has(id)))return null;
      const blocked=(sides.includes(role)?sides.some(paused):paused(role))?"先に対象のロールを有効にしてください。":undefined;
      return <div key={key}>
        <h3>{name}</h3>
        {item([parent],name+"カテゴリ","配下の部屋をまとめて管理します。",blocked)}
        {rooms.map(([id,title,description])=>item([id],title,description,blocked??(paused(parent)?"先にカテゴリを有効にしてください。":undefined)))}
      </div>;
    })}
    {data.resources.filter(key=>!seen.has(key)).map(key=>item([key],key,"この対象をBotの管理に含めます。"))}
  </>;
}
