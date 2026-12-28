import {interchanges,sections,loop} from "./transitData";
import { stations } from "../../../functions/src/simulation";
import {boundary} from "../../../functions/src/fieldData";
export {loop};

export type Place = { name:string; point:number[]; line:string; layer:"stations"|"stops"|"missions"; lines?:string[]; edge?:boolean };
const names=[...stations,...Object.keys(interchanges).filter(name=>!stations.includes(name)).sort((a,b)=>a.localeCompare(b,"ja"))];
export const rail:Place[] = names.map((name,i)=>{
  const [point,other,inside]=interchanges[name]??[null,[],false];
  const lines=i<30?["JR 山手線",...other]:other;
  return {name,point:i<30?loop[i]:point,lines,line:lines.join(" ／ "),layer:"stations",edge:i<30||!inside};
});
export const routes=["JR 山手線",...Object.keys(sections)];
export const tracks={"JR 山手線":[boundary],...sections} as Record<string,number[][][]>;
const colors:Record<string,string>={
  "山手線":"#668f10","中央線":"#d64d06","総武線":"#a47800",
  "銀座線":"#d87600","丸ノ内線":"#dc2020","日比谷線":"#566d80","東西線":"#0089b2",
  "千代田線":"#008560","有楽町線":"#937829","半蔵門線":"#7053ba","南北線":"#008b85",
  "副都心線":"#9c582b","浅草線":"#d34160","三田線":"#006ab9","新宿線":"#558b18","大江戸線":"#b10060",
};
export const routeColor=(route:string)=>colors[route.split(" ")[1]]??"#00775a";
export function matches(place:Place,route:string){
  return !route || place.layer!=="stations" || place.lines?.includes(route);
}
export const normalize=(s:string)=>s.normalize("NFKC").replace(/\s|地下鉄/g,"").replace(/[ヶケが]/g,"ケ").toLowerCase();
// 停留所周辺の参考点。個々の乗り場や通過経路は未確認。
export const bus:Place[] = [
  {name:"大塚駅前",point:loop[19]}, {name:"茗荷谷駅前",point:[139.737,35.717]},
  {name:"春日駅前",point:[139.753,35.709]}, {name:"本郷三丁目駅前",point:[139.760,35.707]},
  {name:"御徒町駅前",point:loop[27]},
].map(p=>({...p,layer:"stops",line:"都営バス 都02"}));
export const stops = [...rail,...bus];
export const missions:Place[] = [
  {name:"日比谷公園",point:[139.756,35.673],line:"公園の入口を探す",layer:"missions"},
  {name:"飯田橋駅",point:interchanges["飯田橋"][0],line:"駅名標を見つける",layer:"missions"},
];
export const layers = {teams:"チーム位置",tracks:"鉄道路線",stations:"駅",bus:"バス路線",stops:"バス停",missions:"ミッション地点",boundary:"フィールド境界"};
export type Layer = keyof typeof layers;
