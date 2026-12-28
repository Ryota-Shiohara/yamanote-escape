import {boundary,districts} from "../../../functions/src/fieldData";
import {pinGroups} from "./pinGroups";
import { useEffect, useRef, useState } from "react";
import type {Marker as LocationPin} from "../../../functions/src/visibility";
import { MapArt } from "./Map";
import "maplibre-gl/dist/maplibre-gl.css";

import { loop, layers, tracks, bus, stops, missions, type Place, type Layer } from "./transport";
const lines = {tracks, bus:bus.map(p=>p.point)};
const bounds: [[number,number],[number,number]] = [[139.698,35.616],[139.781,35.741]];
export type Pin = { position: number; hunter: boolean; selected: boolean; coarse?: boolean };
export type FieldProps = {solo?:boolean;placePoint?:(point:[number,number])=>void;locations?:LocationPin[];pins?: Pin[]; move?: (station: number)=>void};
export function Field({solo,placePoint,locations,pins,move,focus,visible}: FieldProps & {focus?: Place; visible:boolean}) {
  const instance = useRef<import("maplibre-gl").Map | null>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const [show,set] = useState({teams:true,tracks:false,stations:false,bus:false,stops:false,missions:false,boundary:true});
  const [detail,inspect]=useState<LocationPin[]>([]);
  const signature=locations?.map(m=>[m.team,m.member,m.area].join("/")).join(",");
  const [label,highlight] = useState<Place>();
  const points = useRef<{place:Place; marker:import("maplibre-gl").Marker}[]>([]);
  const markers = useRef<import("maplibre-gl").Marker[]>([]);
  const placeRef=useRef(placePoint);
  placeRef.current=placePoint;
  const moveRef = useRef(move);
  moveRef.current = move;
  const count = pins?.length ?? 0;
  const host = useRef<HTMLDivElement>(null);
  const [offline, fallback] = useState(false);
  useEffect(()=>{inspect([]);},[signature,show.teams,visible,offline]);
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
      const padding = count || locations ? {top:54,bottom:88,left:28,right:28} : 26;
      map = new Map({
        container:host.current, bounds, fitBoundsOptions:{padding},
        dragRotate:false, touchPitch:false, maxZoom:17, minZoom:8,
        style:{version:8,sources:{
          gsi:{type:"raster",tileSize:256,tiles:["https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png"],
            attribution:'<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル（淡色地図）</a>'},
          loop:{type:"geojson",data:{type:"LineString",coordinates:boundary}},
        }, layers:[
          {id:"base",type:"raster",source:"gsi"},
          {id:"edge",type:"line",source:"loop",paint:{"line-color":"#fff","line-width":7}},
          {id:"rail",type:"line",source:"loop",paint:{"line-color":"#134bde","line-width":3.5}},
        ]},
      });
      instance.current=map;
      map.touchZoomRotate.disableRotation();
      for(const place of count?[...stops,...missions]:stops) {
        const element=document.createElement("div");
        element.className="poi "+place.layer;
        element.style.display="none";
        element.title=place.name;
        element.onclick=e=>{ if (!moveRef.current) {e.stopPropagation();highlight(place);} };
        const marker = new Marker({element}).setLngLat([place.point[0],place.point[1]]).addTo(map);
        points.current.push({place,marker});
      }
      for (let i=0;i<count;i++) {
        const element = document.createElement("div");
        element.style.display="none";
        element.textContent = String(i+1);
        markers.current.push(new Marker({element}).setLngLat([loop[0][0],loop[0][1]]).addTo(map));
      }
      if(solo) map.on("click",e=>placeRef.current?.([e.lngLat.lng,e.lngLat.lat]));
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
      map.once("load",()=>{
        if (!active || !map) return;
        window.clearTimeout(timer);
        for (const key of ["tracks","bus"] as const) {
          map.addSource(key,{type:"geojson",data:{type:"LineString",coordinates:lines[key]}});
          map.addLayer({id:key,type:"line",source:key,layout:{visibility:"none"},
            paint:{"line-width":4,"line-color":key==="bus"?"#9e4700":"#00775a","line-dasharray":[2,1]}});
        }
        map.addSource("areas",{type:"geojson",data:{type:"FeatureCollection",features:[]}});
        map.addLayer({id:"areas",source:"areas",type:"fill",paint:{
          "fill-color":["case",["get","hunter"],"#111419","#134bde"],"fill-opacity":0.15,
        }});
        map.addLayer({id:"area-edge",source:"areas",type:"line",paint:{
          "line-color":["case",["get","hunter"],"#111419","#134bde"],"line-width":1.8,"line-dasharray":[3,2],
        }});
        loaded(true);
      });
    }
    draw().catch(()=>{ if(active) fallback(true); });
    return ()=>{ active=false; window.clearTimeout(timer); instance.current=null; points.current=[]; markers.current=[]; map?.remove(); };
  },[retry,count]);
  useEffect(()=>{
    if (!focus) return;
    set(old=>({...old,[focus.layer]:true}));
    inspect([]);highlight(focus);
    if (ready) instance.current?.jumpTo({center:[focus.point[0],focus.point[1]],zoom:14});
  },[focus,ready]);
  useEffect(()=>{
    if(visible && ready) instance.current?.resize();
  },[visible,ready]);
  useEffect(()=>{
    if(!ready) return;
    const map=instance.current;
    for(const key of ["edge","rail","tracks","bus"] as const) {
      const enabled=show[key==="edge"||key==="rail"?"boundary":key];
      if (map?.getLayer(key)) map.setLayoutProperty(key,"visibility",enabled?"visible":"none");
    }
    for(const {place,marker} of points.current) {
      const el=marker.getElement();
      el.style.display=show[place.layer]?"":"none";
      el.classList.toggle("focused",place.name===label?.name && place.layer===label.layer);
    }
    for(const marker of markers.current) marker.getElement().style.display=show.teams?"":"none";
  },[show,label,ready]);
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
  useEffect(()=>{
    const map=instance.current;
    if(!map || !ready) return;
    const items=show.teams && !offline && visible ? locations??[] : [];
    const drawn:import("maplibre-gl").Marker[]=[];
    let active=true;
    const source=map.getSource("areas") as import("maplibre-gl").GeoJSONSource|undefined;
    const rects=items.filter(m=>m.radius>0).map(({point:[x,y],radius,hunter})=>{
      const w=radius/Math.SQRT2/90400,h=radius/Math.SQRT2/111000;
      return {type:"Feature" as const,properties:{hunter},geometry:{type:"Polygon" as const,
        coordinates:[[[x-w,y-h],[x+w,y-h],[x+w,y+h],[x-w,y+h],[x-w,y-h]]]}};
    });
    const regions=items.flatMap(m=>m.wards??[]).flatMap(name=>districts[name]??[]);
    for(const ring of regions) rects.push({type:"Feature",properties:{hunter:false},
      geometry:{type:"Polygon",coordinates:[ring]}});
    source?.setData({type:"FeatureCollection",features:rects});
    if(!solo) inspect([]);
    let refresh:()=>void;
    if(items.length) void import("maplibre-gl").then(({Marker})=>{
      if(!active) return;
      refresh=()=>{
        drawn.splice(0).forEach(m=>m.remove());
        for(const group of pinGroups(items,p=>map.project(p))) {
          const item=group[0];
          const element=document.createElement("button");
          element.type="button";
          element.className="gps-marker"+(item.hunter?" hunter":"")+(item.area!=="詳細"?" wide":"");
          element.textContent=group.length>1?(item.hunter?"鬼":"逃")+"×"+group.length:
            item.label+(item.member===undefined?"":"-"+(item.member+1));
          element.setAttribute("aria-label",group.map(m=>"チーム"+m.label+" "+m.area).join("、"));
          element.onclick=e=>{e.stopPropagation();if(placeRef.current){placeRef.current(item.point);return;}inspect(group);highlight(undefined);};
          drawn.push(new Marker({element}).setLngLat(item.point).addTo(map));
        }
      };
      refresh();
      map.on("zoomend",refresh);
    });
    return ()=>{active=false;if(refresh) map.off("zoomend",refresh);drawn.forEach(m=>m.remove());};
  },[locations,show.teams,visible,ready,offline]);
  return <div className="field" hidden={!visible}>
    <div ref={host} style={{position:"absolute",inset:0,visibility:offline?"hidden":"visible"}}/>
    {(offline || !ready) && <MapArt field boundary={show.boundary} pins={show.teams?pins:undefined}/>}
    <div className="key">{offline?"模式図":ready?"山手線（参考境界）":"地図を読込中"}　·　{locations?(offline?"位置表示不可":locations.length?(solo?"模擬GPS・点線は概略":"実GPS・点線は概略"):"共有位置なし"):pins?(pins.some(p=>p.coarse)?"点線は概略（仮）":"架空位置"):"位置共有なし"}</div>
    <button className="layer-btn" aria-haspopup="dialog" onClick={()=>sheet.current?.showModal()}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"/></svg>レイヤー
    </button>
    {!!detail.length && !label && <button className="pin-label gps-info" onClick={()=>inspect([])}>
      {detail.map(m=><span key={m.team+"-"+m.member}>TEAM {m.label}{m.member===undefined?"":"-"+(m.member+1)}　{m.area}</span>)}　閉じる
    </button>}
    {label && show[label.layer] && <button className="pin-label" onClick={()=>highlight(undefined)}>{label.name}　{offline?"表示不可":label.line} ×</button>}
    <dialog className="layers" ref={sheet} aria-label="地図レイヤー">
      <div><strong>地図レイヤー</strong><button onClick={()=>sheet.current?.close()}>閉じる</button></div>
      <p>境界・駅・区は国土数値情報（鉄道2024年・行政区域2025年）を加工。境界は目安です。ピンをタップすると公開範囲を確認できます。</p>
      <p>線は一部区間の概略です。利用できる経路は未確認です。背景地図の表記は残ります。</p>
      {(Object.keys(layers) as Layer[]).map(key=>{
        const reason=(!count && (key==="teams" && !locations || key==="missions"))?"デモのみ":
          offline && (key!=="teams" || !!locations) && key!=="boundary"?"模式図では無効":"";
        return <label key={key}><span>{layers[key]}</span><small>{reason}</small>
          <input type="checkbox" disabled={!!reason} checked={!reason && show[key]}
            onChange={()=>set({...show,[key]:!show[key]})}/></label>;
      })}
    </dialog>
    {offline ? <button onClick={()=>{ loaded(false); fallback(false); reload(retry+1); }}>地図を再読込</button> :
      ready && <button onClick={()=>{inspect([]);highlight(undefined);reset.current();}}>全域を表示</button>}
  </div>;
}
