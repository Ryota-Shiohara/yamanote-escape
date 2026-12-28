import {boundary,districts} from "../../../functions/src/fieldData";
import {railSource,routeColor,stationPaint,yamanote} from "./railStyle";
import {fieldStyle} from "./fieldStyle";
import {pinGroups} from "./pinGroups";
import { useEffect, useRef, useState } from "react";
import type {Marker as LocationPin} from "../../../functions/src/visibility";
import { MapArt } from "./Map";
import "maplibre-gl/dist/maplibre-gl.css";

import { loop, layers, tracks, routes, matches, bus, stops, missions, type Place, type Layer } from "./transport";
// 境界上のピンを避け、全域図では山手線の外の余白に目印を置く。
const guides=new Set(["池袋","上野","東京","品川","渋谷","新宿"]);
const bounds: [[number,number],[number,number]] = [[139.698,35.616],[139.781,35.741]];
export type Pin = { position: number; point?:[number,number]; hunter: boolean; selected: boolean; coarse?: boolean };
export type FieldProps = {solo?:boolean;placePoint?:(point:[number,number])=>void;locations?:LocationPin[];pins?: Pin[]};
export function Field({solo,placePoint,locations,pins,focus,visible}: FieldProps & {focus?: Place; visible:boolean}) {
  const instance = useRef<import("maplibre-gl").Map | null>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const [show,set] = useState({teams:true,tracks:false,stations:false,bus:false,stops:false,missions:false,boundary:true});
  const [surroundings,reveal]=useState(false);
  const [detail,inspect]=useState<LocationPin[]>([]);
  const signature=locations?.map(m=>[m.team,m.member,m.area].join("/")).join(",");
  const [label,highlight] = useState<Place>();
  const points = useRef<{place:Place; marker:import("maplibre-gl").Marker}[]>([]);
  const markers = useRef<import("maplibre-gl").Marker[]>([]);
  const placeRef=useRef(placePoint);
  placeRef.current=placePoint;
  const [route,choose]=useState("");
  const [zoom,setZoom]=useState(0);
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
      const { Map, Marker } = await import("maplibre-gl");
      if (!active || !host.current) return;
      const padding = count || locations ? {top:54,bottom:88,left:28,right:28} : 26;
      map = new Map({
        container:host.current, bounds, fitBoundsOptions:{padding},
        dragRotate:false, touchPitch:false, maxZoom:17, minZoom:8,
        style:fieldStyle(boundary),
        renderWorldCopies:false,
      });
      instance.current=map;
      map.touchZoomRotate.disableRotation();
      for(const place of count||solo?[...stops,...missions]:stops) {
        const element=document.createElement("div");
        element.className="poi "+place.layer;
        element.style.display="none";
        element.title=place.name;
        element.setAttribute("aria-label",place.name+" "+place.line);
        if(place.layer==="stations") element.dataset.station=place.name;
        element.onclick=e=>{
          e.stopPropagation();
          if(placeRef.current) placeRef.current([place.point[0],place.point[1]]);
          else {inspect([]);highlight(place);}
        };
        const marker = new Marker({element}).setLngLat([place.point[0],place.point[1]]).addTo(map);
        points.current.push({place,marker});
      }
      for (let i=0;i<count;i++) {
        const element = document.createElement("div");
        element.style.display="none";
        element.textContent = String(i+1);
        markers.current.push(new Marker({element}).setLngLat([loop[0][0],loop[0][1]]).addTo(map));
      }
      map.on("click",e=>placeRef.current?.([e.lngLat.lng,e.lngLat.lat]));
      map.on("zoomend",()=>setZoom(map?.getZoom()??0));
      reset.current = ()=>map?.fitBounds(bounds,{padding,duration:0});
      map.on("error",()=>{ if(active) fallback(true); });
      map.once("load",()=>{
        if (!active || !map) return;
        window.clearTimeout(timer);
        map.addSource("tracks",{type:"geojson",data:railSource(tracks,"")});
        for(const id of ["track-edge","tracks"]){
          const edge=id==="track-edge";
          map.addLayer({id,type:"line",source:"tracks",
            layout:{visibility:"none","line-cap":"round","line-join":"round"},
            paint:{
              "line-color":edge?"#fff":["get","color"],
              "line-offset":["interpolate",["linear"],["zoom"],11,["*",1.55,["get","offset"]],15,["*",2.5,["get","offset"]]],
              "line-width":["interpolate",["linear"],["zoom"],11,edge?4:2.2,15,edge?6:4],
            }},"outside");
        }
        map.addSource("bus",{type:"geojson",data:{type:"LineString",coordinates:bus.map(p=>p.point)}});
        map.addLayer({id:"bus",type:"line",source:"bus",layout:{visibility:"none"},
          paint:{"line-width":2.5,"line-color":"#9e4700","line-dasharray":[2,1]}},"outside");
        map.addSource("areas",{type:"geojson",data:{type:"FeatureCollection",features:[]}});
        map.addLayer({id:"areas",source:"areas",type:"fill",paint:{
          "fill-color":["case",["get","hunter"],"#111419","#134bde"],"fill-opacity":0.15,
        }},"outside");
        map.addLayer({id:"area-edge",source:"areas",type:"line",paint:{
          "line-color":["case",["get","hunter"],"#111419","#134bde"],"line-width":1.8,"line-dasharray":[3,2],
        }},"outside");
        setZoom(map.getZoom());loaded(true);
      });
    }
    draw().catch(()=>{ if(active) fallback(true); });
    return ()=>{ active=false; window.clearTimeout(timer); instance.current=null; points.current=[]; markers.current=[]; map?.remove(); };
  },[retry,count]);
  useEffect(()=>{
    if (!focus) return;
    if(!matches(focus,route)) choose("");
    set(old=>({...old,[focus.layer]:true}));
    inspect([]);highlight(focus);
    if (ready) instance.current?.jumpTo({center:[focus.point[0],focus.point[1]],zoom:14});
  },[focus,ready]);
  useEffect(()=>{
    if(visible && ready) instance.current?.resize();
  },[visible,ready]);
  useEffect(()=>{
    const map=instance.current;
    if(!ready || !map?.getLayer("tracks")) return;
    map.getSource<import("maplibre-gl").GeoJSONSource>("tracks")?.setData(railSource(tracks,route));
  },[route,ready]);
  useEffect(()=>{
    if(!ready) return;
    const map=instance.current;
    if(map?.getLayer("outside")) map.setLayoutProperty("outside","visibility",surroundings?"none":"visible");
    const loopVisible=show.tracks && (!route || route===yamanote);
    if(map?.getLayer("rail")) map.setPaintProperty("rail","line-color",loopVisible?routeColor(yamanote):"#134bde");
    for(const key of ["edge","rail","tracks","bus"] as const) {
      const enabled=show[key==="edge"||key==="rail"?"boundary":key] || (loopVisible && (key==="rail" || key==="edge"));
      if (map?.getLayer(key)) map.setLayoutProperty(key,"visibility",enabled?"visible":"none");
    }
    if(map?.getLayer("track-edge")) map.setLayoutProperty("track-edge","visibility",show.tracks?"visible":"none");
    for(const {place,marker} of points.current) {
      const el=marker.getElement();
      if(place.lines){
        el.style.background=stationPaint(place.lines,route);
        el.classList.toggle("interchange",!route && place.lines.length>1);
      }
      const guide=place.layer==="stations" && !show.stations && zoom<13.5 && guides.has(place.name);
      el.classList.toggle("guide",guide);
      el.setAttribute("aria-hidden",String(guide));
      el.style.display=guide || (show[place.layer] && matches(place,route))?"":"none";
      el.classList.toggle("named",zoom>=14 || (!!route && zoom>=12));
      el.classList.toggle("compact",zoom<13 && !route);
      el.classList.toggle("focused",place.name===label?.name && place.layer===label.layer);
    }
    for(const marker of markers.current) marker.getElement().style.display=show.teams?"":"none";
  },[show,label,ready,route,zoom,surroundings]);
  useEffect(()=>{
    if (!ready) return;
    pins?.forEach(({position:p,point,hunter,selected,coarse},i)=>{
      const marker = markers.current[i];
      if (!marker) return;
      const n = Math.floor(p);
      const coord = (k:number)=>loop[n][k]+(loop[n+1][k]-loop[n][k])*(p-n);
      marker.setLngLat(point??[coord(0),coord(1)]);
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
    {(offline || !ready) && <MapArt field mask={!surroundings} boundary={show.boundary} pins={show.teams?pins:undefined}/>}
    <div className="key">{offline?"模式図":ready?"山手線（参考境界）":"地図を読込中"}　·　{locations?(offline?"位置表示不可":locations.length?(solo?"模擬GPS・点線は概略":"実GPS・点線は概略"):"共有位置なし"):pins?(pins.some(p=>p.coarse)?"点線は概略（仮）":"架空位置"):"位置共有なし"}</div>
    {route && (show.stations || show.tracks) && !offline &&
      <button className="rail-filter" style={{borderLeft:"5px solid "+routeColor(route)}} onClick={()=>choose("")}>{route}　×</button>}
    <button className="layer-btn" aria-haspopup="dialog" onClick={()=>sheet.current?.showModal()}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"/></svg>レイヤー
    </button>
    {!!detail.length && !label && <button className="pin-label gps-info" onClick={()=>inspect([])}>
      {detail.map(m=><span key={m.team+"-"+m.member}>TEAM {m.label}{m.member===undefined?"":"-"+(m.member+1)}　{m.area}</span>)}　閉じる
    </button>}
    {label && matches(label,route) && show[label.layer] && <button className="pin-label station-detail" onClick={()=>highlight(undefined)}>{label.name}　{offline?"表示不可":label.lines?label.lines.map(line=>
        <span key={line} className="line-name" style={{borderColor:routeColor(line)}}>{line}</span>):label.line} ×</button>}
    <dialog className="layers" ref={sheet} aria-label="地図レイヤー">
      <div><strong>地図レイヤー</strong><button onClick={()=>sheet.current?.close()}>閉じる</button></div>
      <p>境界・駅・区は国土数値情報（鉄道2024年・行政区域2025年）を加工。境界は目安です。ピンをタップすると公開範囲を確認できます。</p>
      <p>外側を隠しても、範囲外のチームのピンは残ります。</p>
      <label>山手線の外側を表示<input type="checkbox" checked={surroundings} onChange={e=>reveal(e.target.checked)}/></label>
      <select aria-label="駅・鉄道路線の絞り込み" className="transit-search" value={route} disabled={offline} onChange={e=>{
        choose(e.target.value);highlight(undefined);set({...show,stations:true});
      }}>
        <option value="">すべての路線</option>{routes.map(r=><option key={r}>{r}</option>)}
      </select>
      {(Object.keys(layers) as Layer[]).map(key=>{
        const reason=(!count && (key==="teams" && !locations || key==="missions" && !solo))?"デモのみ":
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
