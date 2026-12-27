import { useEffect, useRef, useState } from "react";
import { MapArt } from "./Map";
import "maplibre-gl/dist/maplibre-gl.css";

// 主要駅を順に結ぶ目安。線路形状による区域判定には使用しない。
const loop = [
  [139.7671,35.6812],[139.7638,35.6751],[139.7586,35.6662],[139.7571,35.6554],
  [139.7476,35.6457],[139.7407,35.6355],[139.7388,35.6288],[139.7284,35.6197],
  [139.7238,35.6264],[139.7156,35.6339],[139.7101,35.6467],[139.7016,35.658],
  [139.702,35.6702],[139.702,35.6831],[139.7003,35.6909],[139.7002,35.7013],
  [139.7037,35.7123],[139.7063,35.7212],[139.7109,35.7295],[139.728,35.7318],
  [139.7394,35.7335],[139.7469,35.7365],[139.7612,35.7381],[139.7669,35.732],
  [139.7713,35.7281],[139.778,35.7205],[139.777,35.7138],[139.7747,35.7073],
  [139.773,35.6984],[139.7709,35.6917],[139.7671,35.6812],
];
const bounds: [[number,number],[number,number]] = [[139.699,35.619],[139.779,35.739]];
export type Pin = { position: number; hunter: boolean; selected: boolean; coarse?: boolean };
export function Field({pins,move}: { pins?: Pin[]; move?: (station: number)=>void } = {}) {
  const markers = useRef<import("maplibre-gl").Marker[]>([]);
  const moveRef = useRef(move);
  moveRef.current = move;
  const count = pins?.length ?? 0;
  const host = useRef<HTMLDivElement>(null);
  const [offline, fallback] = useState(false);
  const [retry, reload] = useState(0);
  const [ready, loaded] = useState(false);
  const reset = useRef(()=>{});
  useEffect(()=>{
    let map: import("maplibre-gl").Map | undefined;
    let active = true;
    const timer = window.setTimeout(()=>fallback(true),15000);
    async function draw() {
      const { Map, Marker, LngLat } = await import("maplibre-gl");
      if (!active || !host.current) return;
      const padding = count ? {top:68,bottom:62,left:32,right:32} : 26;
      map = new Map({
        container:host.current, bounds, fitBoundsOptions:{padding},
        dragRotate:false, touchPitch:false, maxZoom:17, minZoom:8,
        style:{version:8,sources:{
          gsi:{type:"raster",tileSize:256,tiles:["https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png"],
            attribution:'<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル（淡色地図）</a>'},
          loop:{type:"geojson",data:{type:"LineString",coordinates:loop}},
        }, layers:[
          {id:"base",type:"raster",source:"gsi"},
          {id:"edge",type:"line",source:"loop",paint:{"line-color":"#fff","line-width":7}},
          {id:"rail",type:"line",source:"loop",paint:{"line-color":"#134bde","line-width":3.5}},
        ]},
      });
      map.touchZoomRotate.disableRotation();
      for (let i=0;i<count;i++) {
        const element = document.createElement("div");
        element.textContent = String(i+1);
        markers.current.push(new Marker({element}).setLngLat([loop[0][0],loop[0][1]]).addTo(map));
      }
      if (count) map.on("click",e=>{
        let nearest = 0;
        let distance = Infinity;
        loop.slice(0,30).forEach(([lng,lat],i)=>{
          const d = e.lngLat.distanceTo(new LngLat(lng,lat));
          if (d<distance) { distance=d; nearest=i; }
        });
        moveRef.current?.(nearest);
      });
      reset.current = ()=>map?.fitBounds(bounds,{padding,duration:0});
      map.on("error",()=>{ if(active) fallback(true); });
      map.once("load",()=>{ window.clearTimeout(timer); if(active) loaded(true); });
    }
    draw().catch(()=>{ if(active) fallback(true); });
    return ()=>{ active=false; window.clearTimeout(timer); markers.current=[]; map?.remove(); };
  },[retry,count]);
  useEffect(()=>{
    if (!ready) return;
    pins?.forEach(({position:p,hunter,selected,coarse},i)=>{
      const marker = markers.current[i];
      if (!marker) return;
      const n = Math.floor(p);
      const coord = (k:number)=>loop[n][k]+(loop[n+1][k]-loop[n][k])*(p-n);
      marker.setLngLat([coord(0),coord(1)]);
      const el = marker.getElement();
      el.className = "maplibregl-marker demo-pin"+(hunter?" hunter":"")+(selected?" selected":"")+(coarse?" coarse":"");
      el.setAttribute("aria-label","チーム"+(i+1)+(hunter?" 鬼":" 逃走者")+(coarse?" 概略":""));
    });
  },[pins,ready]);
  return <div className="field">
    <div ref={host} style={{position:"absolute",inset:0,visibility:offline?"hidden":"visible"}}/>
    {(offline || !ready) && <MapArt field pins={pins}/>}
    <div className="key">{offline?"模式図":ready?"山手線（駅間は概略）":"地図を読込中"}　·　{pins?(pins.some(p=>p.coarse)?"点線は概略（仮）":"架空位置"):"位置共有なし"}</div>
    {offline ? <button onClick={()=>{ loaded(false); fallback(false); reload(retry+1); }}>地図を再読込</button> :
      ready && <button onClick={()=>reset.current()}>全域を表示</button>}
  </div>;
}
