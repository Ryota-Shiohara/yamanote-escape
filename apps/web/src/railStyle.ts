// 各社の路線色を基に、明るい背景で読めるよう明度を調整。
const colors:Record<string,string>={
  "山手線":"#80b621","中央線":"#ed5818","総武線":"#e6b000",
  "銀座線":"#f39700","丸ノ内線":"#e60012","日比谷線":"#798d9c","東西線":"#009bbf",
  "千代田線":"#009944","有楽町線":"#b59a54","半蔵門線":"#8771bd","南北線":"#00a99a",
  "副都心線":"#9c5e31","浅草線":"#e85272","三田線":"#0068b7","新宿線":"#63a535","大江戸線":"#b6007a",
};
export const routeColor=(route:string)=>{
  if(route==="JR 中央線快速") return colors["中央線"];
  if(route==="JR 中央・総武線各駅停車") return colors["総武線"];
  return colors[route.split(" ")[1]]??"#00775a";
};
export const yamanote="JR 山手線";

export function stationPaint(lines:string[],selected:string){
  if(selected || lines.length<2) return routeColor(selected||lines[0]);
  const slices=lines.map((line,i)=>routeColor(line)+" "+i*100/lines.length+"% "+(i+1)*100/lines.length+"%");
  return "radial-gradient(circle,white 0 30%,transparent 34%),conic-gradient("+slices.join(",")+")";
}

type Section={route:string;coordinates:number[][];offset:number};
const near=(a:number[],b:number[])=>Math.hypot((a[0]-b[0])*90400,(a[1]-b[1])*111000)<50;

// 両端が約50m以内で並走する区間は向きを合わせ、元の位置関係を保って左右に分ける。
function separate(a:Section,b:Section){
  if(a.route===b.route || a.offset || b.offset) return;
  const p=a.coordinates[0],q=a.coordinates.at(-1)!;
  const r=b.coordinates[0],s=b.coordinates.at(-1)!;
  const reversed=near(p,s) && near(q,r);
  if(!reversed && !(near(p,r) && near(q,s))) return;
  // 一致する区間で座標の加算誤差による左右反転を防ぐ。
  const [u,v]=reversed?[s,r]:[r,s];
  const delta=(i:number)=>(u[i]-p[i])+(v[i]-q[i]);
  const side=(q[0]-p[0])*delta(1)-(q[1]-p[1])*delta(0);
  a.offset=side<0?-1:1;
  b.offset=reversed?a.offset:-a.offset;
}

export function railSource(tracks:Record<string,number[][][]>,selected:string){
  // 山手線はマスクより上の境界線で描画する。
  const parts:Section[]=Object.entries(tracks)
    .filter(([name])=>name!==yamanote && (!selected || selected===name))
    .flatMap(([route,lines])=>lines.map(coordinates=>({route,coordinates,offset:0})));
  if(!selected) for(let i=0;i<parts.length;i++){
    for(let j=i+1;j<parts.length;j++) separate(parts[i],parts[j]);
  }
  return {type:"FeatureCollection" as const,features:parts.map(({route,coordinates,offset})=>({
    type:"Feature" as const,properties:{route,color:routeColor(route),offset},
    geometry:{type:"LineString" as const,coordinates},
  }))};
}
