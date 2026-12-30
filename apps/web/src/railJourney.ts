import {stations} from "../../../functions/src/stations.ts";
import {yamanote} from "./railStyle.ts";

// 運行時刻とは独立した駅間データ。対象区間を確認した路線だけを追加する。
export type RailLine = {name:string; stations:string[]; circular?:boolean};
export type RailLeg = {line:string; stations:string[]};
// 駅順ときっぷの範囲は事業者の資料を照合。境界付近で通過経路が
// 判断しにくい区間や、駅名の異なる徒歩乗換は含めない。
export const journeyLines:RailLine[] = [
  {name:yamanote,stations,circular:true},
  {name:"JR 中央線快速",stations:"神田 御茶ノ水 四ツ谷".split(" ")},
  {name:"JR 中央・総武線各駅停車",stations:"千駄ヶ谷 信濃町 四ツ谷 市ケ谷 飯田橋 水道橋 御茶ノ水".split(" ")},
  {name:"東京メトロ 銀座線",stations:"表参道 外苑前 青山一丁目 赤坂見附 溜池山王 虎ノ門".split(" ")},
  {name:"東京メトロ 丸ノ内線",stations:"池袋 新大塚 茗荷谷 後楽園 本郷三丁目 御茶ノ水 淡路町 大手町 東京".split(" ")},
  {name:"東京メトロ 丸ノ内線",stations:"新宿三丁目 新宿御苑前 四谷三丁目 四ツ谷 赤坂見附 国会議事堂前 霞ケ関".split(" ")},
  {name:"東京メトロ 日比谷線",stations:"広尾 六本木 神谷町 虎ノ門ヒルズ 霞ケ関 日比谷".split(" ")},
  {name:"東京メトロ 東西線",stations:"高田馬場 早稲田 神楽坂 飯田橋 九段下 竹橋 大手町".split(" ")},
  {name:"東京メトロ 千代田線",stations:"明治神宮前 表参道 乃木坂 赤坂 国会議事堂前 霞ケ関 日比谷 二重橋前 大手町 新御茶ノ水 湯島 根津 千駄木".split(" ")},
  {name:"東京メトロ 有楽町線",stations:"東池袋 護国寺 江戸川橋 飯田橋 市ケ谷 麹町 永田町 桜田門 有楽町".split(" ")},
  {name:"東京メトロ 半蔵門線",stations:"表参道 青山一丁目 永田町 半蔵門 九段下 神保町 大手町".split(" ")},
  {name:"東京メトロ 南北線",stations:"白金台 白金高輪 麻布十番 六本木一丁目 溜池山王 永田町 四ツ谷 市ケ谷 飯田橋 後楽園 東大前 本駒込".split(" ")},
  {name:"東京メトロ 副都心線",stations:"雑司が谷 西早稲田 東新宿 新宿三丁目 北参道 明治神宮前 渋谷".split(" ")},
  {name:"都営地下鉄 浅草線",stations:"五反田 高輪台 泉岳寺 三田 大門".split(" ")},
  {name:"都営地下鉄 三田線",stations:"白金台 白金高輪 三田 芝公園 御成門 内幸町 日比谷 大手町 神保町 水道橋 春日 白山 千石".split(" ")},
  {name:"都営地下鉄 新宿線",stations:"新宿三丁目 曙橋 市ケ谷 九段下 神保町 小川町".split(" ")},
  {name:"都営地下鉄 大江戸線",stations:"東新宿 若松河田 牛込柳町 牛込神楽坂 飯田橋 春日 本郷三丁目 上野御徒町".split(" ")},
  {name:"都営地下鉄 大江戸線",stations:"大門 赤羽橋 麻布十番 六本木 青山一丁目 国立競技場".split(" ")},
];
export const journeyStations = [...new Set(journeyLines.flatMap(line=>line.stations))];

// 駅数を優先し、同じ駅数なら乗換の少ない経路を選ぶ。時刻や所要時間は推定しない。
export function findRailJourney(from:string,to:string,lines:RailLine[]=journeyLines):RailLeg[] | null {
  if(!lines.some(l=>l.stations.includes(from)) || !lines.some(l=>l.stations.includes(to))) return null;
  if(from===to) return [];
  type State = {station:string; line:string; stops:number; transfers:number; path:{station:string;line:string}[]};
  const queue:State[]=[{station:from,line:"",stops:0,transfers:0,path:[]}];
  const best=new Map<string,string>();
  while(queue.length){
    queue.sort((a,b)=>a.stops-b.stops || a.transfers-b.transfers);
    const current=queue.shift()!;
    const key=JSON.stringify([current.station,current.line]);
    const score=`${current.stops}:${current.transfers}`;
    if(best.has(key)) continue;
    best.set(key,score);
    if(current.station===to){
      const legs:RailLeg[]=[];
      let previous=from;
      for(const step of current.path){
        let leg=legs.at(-1);
        if(!leg || leg.line!==step.line){leg={line:step.line,stations:[previous]};legs.push(leg);}
        leg.stations.push(step.station);
        previous=step.station;
      }
      return legs;
    }
    for(const line of lines){
      const index=line.stations.indexOf(current.station);
      if(index<0) continue;
      for(const delta of [-1,1]){
        let next=index+delta;
        if(line.circular) next=(next+line.stations.length)%line.stations.length;
        if(next<0 || next>=line.stations.length) continue;
        queue.push({station:line.stations[next],line:line.name,stops:current.stops+1,
          transfers:current.transfers+(current.line && current.line!==line.name?1:0),
          path:[...current.path,{station:line.stations[next],line:line.name}]});
      }
    }
  }
  return null;
}
