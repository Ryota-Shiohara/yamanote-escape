// 駅の代表点への直線距離による目安。乗り場や徒歩経路は考慮しない。
export function nearestRail(point:readonly number[],stations:readonly {name:string;point:number[]}[]):string | undefined {
  if(point.length<2 || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) return;
  let nearest:string|undefined, best=Infinity;
  const scale=Math.cos(point[1]*Math.PI/180);
  for(const station of stations){
    const distance=Math.hypot((station.point[0]-point[0])*scale,station.point[1]-point[1]);
    if(distance<best){best=distance;nearest=station.name;}
  }
  return nearest;
}
