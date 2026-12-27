import type {Marker} from "../../../functions/src/visibility";

// 距離判定は公開済みの点の画面座標だけを使う。
export function pinGroups(items:Marker[],project:(point:Marker["point"])=>{x:number;y:number}) {
  const groups:Marker[][]=[];
  for(const pin of items){
    const point=project(pin.point);
    const group=groups.find(([other])=>{
      if(other.hunter!==pin.hunter) return false;
      const p=project(other.point);
      return Math.hypot(point.x-p.x,point.y-p.y)<36;
    });
    if(group) group.push(pin);
    else groups.push([pin]);
  }
  return groups;
}
