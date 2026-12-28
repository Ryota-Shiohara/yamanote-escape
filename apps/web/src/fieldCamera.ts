// 東京付近の経度・緯度をメートルに換算し、外に出た中心だけを最寄りの辺に戻す。
export function constrainCenter(lng:number,lat:number,ring:number[][]):[number,number] {
  let inside=false,best=Infinity;
  let nearest:[number,number]=[lng,lat];
  for(let i=1;i<ring.length;i++){
    const [a,b]=ring[i-1],[c,d]=ring[i];
    if((b>lat)!==(d>lat) && lng<a+(c-a)*(lat-b)/(d-b)) inside=!inside;
    const dx=(c-a)*90400,dy=(d-b)*111000;
    const x=(lng-a)*90400,y=(lat-b)*111000;
    const length2=dx*dx+dy*dy;
    if(!length2) continue;
    const t=Math.max(0,Math.min(1,(x*dx+y*dy)/length2));
    const dist=(x-t*dx)**2+(y-t*dy)**2;
    if(dist<best){
      best=dist;
      nearest=[a+t*(c-a),b+t*(d-b)];
    }
  }
  return inside?[lng,lat]:nearest;
}
