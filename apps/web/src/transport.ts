import { stations } from "../../../functions/src/simulation";
// 主要駅を順に結ぶ目安。線路形状による区域判定には使用しない。
export const loop = [
  [139.7671,35.6812],[139.7638,35.6751],[139.7586,35.6662],[139.7571,35.6554],
  [139.7476,35.6457],[139.7407,35.6355],[139.7388,35.6288],[139.7284,35.6197],
  [139.7238,35.6264],[139.7156,35.6339],[139.7101,35.6467],[139.7016,35.658],
  [139.702,35.6702],[139.702,35.6831],[139.7003,35.6909],[139.7002,35.7013],
  [139.7037,35.7123],[139.7063,35.7212],[139.7109,35.7295],[139.728,35.7318],
  [139.7394,35.7335],[139.7469,35.7365],[139.7612,35.7381],[139.7669,35.732],
  [139.7713,35.7281],[139.778,35.7205],[139.777,35.7138],[139.7747,35.7073],
  [139.773,35.6984],[139.7709,35.6917],[139.7671,35.6812],
];

export type Place = { name:string; point:number[]; line:string; layer:"stations"|"stops"|"missions" };
export const rail:Place[] = stations.map((name,i)=>({name,point:loop[i],line:"JR 山手線",layer:"stations"}));
const central:Place[] = [
  {name:"四ツ谷",point:[139.7301,35.686]},
  {name:"市ケ谷",point:[139.7355,35.691]},
  {name:"飯田橋",point:[139.745,35.702]},
  {name:"水道橋",point:[139.754,35.702]},
  {name:"御茶ノ水",point:[139.765,35.700]},
].map(p=>({...p,layer:"stations",line:"JR 中央・総武線各駅停車"}));
// 停留所周辺の参考点。個々の乗り場や通過経路は未確認。
export const bus:Place[] = [
  {name:"大塚駅前",point:loop[19]}, {name:"茗荷谷駅前",point:[139.737,35.717]},
  {name:"春日駅前",point:[139.753,35.709]}, {name:"本郷三丁目駅前",point:[139.760,35.707]},
  {name:"御徒町駅前",point:loop[27]},
].map(p=>({...p,layer:"stops",line:"都営バス 都02"}));
export const stops = [...rail,...central,...bus];
export const missions:Place[] = [
  {name:"日比谷公園",point:[139.756,35.673],line:"公園の入口を探す",layer:"missions"},
  {name:"飯田橋駅",point:central[2].point,line:"駅名標を見つける",layer:"missions"},
];
export const tracks = [loop[14],loop[13],[139.7116,35.6812],
  [139.7205,35.68],...central.map(p=>p.point),loop[28]];
export const layers = {teams:"チーム位置",tracks:"鉄道路線",stations:"駅",bus:"バス路線",stops:"バス停",missions:"ミッション地点",boundary:"フィールド境界"};
export type Layer = keyof typeof layers;
