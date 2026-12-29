// 既存の地点番号を保持する。座標は経度、緯度の順。現地確認前の仮の撮影位置。
const places:[number,string,string,number,number][]=[
  [1,"護国寺","道路側から仁王門",139.7267,35.7208],
  [2,"大隈講堂","時計塔",139.7215,35.7089],
  [3,"不忍池","池越しの弁天堂",139.7713,35.7101],
  [4,"聖橋","橋と神田川",139.7651,35.6996],
  [5,"迎賓館赤坂離宮","敷地外から正門",139.7298,35.6827],
  [6,"皇居外苑","楠木正成像",139.7584,35.6778],
  [7,"国立競技場","軒が重なる競技場の外観",139.7134,35.6793],
  [8,"慶應義塾大学三田キャンパス","敷地外から東門",139.743,35.649],
  [9,"六本木ヒルズ","巨大なクモの彫刻「ママン」",139.7295,35.6606],
  [10,"有栖川宮記念公園","有栖川宮熾仁親王騎馬像",139.7256,35.6523],
  [11,"芝公園4号地","木立越しの東京タワー",139.75,35.6603],
  [12,"東京駅丸の内駅前広場","赤レンガの丸の内駅舎",139.7653,35.6816],
  [13,"東京大学本郷キャンパス","伊藤国際学術研究センターのレンガの外壁",139.7605,35.7102],
  [14,"MoN Takanawa","屋外かららせん状の外観",139.7418,35.6397],
  [15,"IKE・SUNPARK","芝生広場とサンシャイン60",139.7224,35.7277],
  [16,"神田明神","隨神門",139.7687,35.702],
  [17,"東京ドーム","22ゲートとドームの屋根",139.7517,35.7045],
  [18,"アートヴィレッジ大崎","グローイング・ガーデナーの長い赤い帽子",139.72709,35.62202],
  [19,"六義園","園外から染井門",139.7465,35.735],
  [20,"花園神社","赤い鳥居",139.7056,35.6933],
  [21,"旧小笠原伯爵邸","敷地外から洋館の外観",139.7175,35.6984],
];
export const visits=places.map(([id,name,line,x,y])=>({
  id,name,line,point:[x,y],layer:"missions" as const,kind:`visit-${id}` as const,
}));
export type VisitRule={radius:number;points:number;limit:number;drop:number;start:number;until:number};
export const initialRule:VisitRule={radius:100,points:100,limit:0,drop:0,start:0,until:0};
export function active(rule:VisitRule,elapsed:number){
  return rule.start>=0 && elapsed>=rule.start && (!rule.until || elapsed<rule.until);
}
export function reward(rule:VisitRule,count:number){
  return rule.limit && count>=rule.limit?0:Math.max(1,rule.points-count*rule.drop);
}
export function distance(point:number[],pos:{longitude:number;latitude:number}){
  return Math.hypot((point[0]-pos.longitude)*90400,(point[1]-pos.latitude)*111000);
}
