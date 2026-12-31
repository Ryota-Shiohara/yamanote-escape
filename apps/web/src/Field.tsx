import {paint,ProfileCard,type Choice} from "./Profiles";
import type {Card} from "./standings";
import {MapVisit,type useMissions} from "./Missions";
import {boundary,districts} from "../../../functions/src/fieldData";
import {railSource,routeColor,stationPaint,yamanote} from "./railStyle";
import {LayerSheet} from "./LayerSheet";
import {Icon,MapInfo,LineInfo} from "./MapTools";
import {constrainCenter} from "./fieldCamera";
import {fieldStyle} from "./fieldStyle";
import {pinGroups} from "./pinGroups";
import { useEffect, useRef, useState } from "react";
import type {Marker as LocationPin} from "../../../functions/src/visibility";
import { MapArt } from "./Map";
import "maplibre-gl/dist/maplibre-gl.css";

import { loop, tracks, matches, bus, stops, missions, type Place } from "./transport";
// 境界上のピンを避け、全域図では山手線の外の余白に目印を置く。
const guides=new Set(["東京","上野","西日暮里","駒込","池袋","新宿","渋谷","目黒","品川","新橋"]);
const bounds: [[number,number],[number,number]] = [[139.698,35.616],[139.781,35.741]];
export type Pin = { position: number; point?:[number,number]; hunter: boolean; selected: boolean; coarse?: boolean };

export type FieldProps = {cards?:Card[];missionModel?:ReturnType<typeof useMissions>;solo?:boolean;placePoint?:(point:[number,number])=>void;locations?:LocationPin[];pins?: Pin[]};
export function Field({cards,missionModel,solo,placePoint,locations,pins,focus,visible,directions}: FieldProps & {focus?: Place; visible:boolean; directions?:(place:Place)=>void}) {
  const instance = useRef<import("maplibre-gl").Map | null>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const [show,set] = useState({teams:true,tracks:false,stations:false,bus:false,stops:false,missions:false,boundary:true});
  const [surroundings,reveal]=useState(false);
  const [buildings,showBuildings]=useState(true);
  const [lines,lineInfo]=useState<string[]>([]);
  const compass=useRef<SVGSVGElement>(null);
  const [detail,inspect]=useState<Choice[]>([]);
  const selected:Choice[]=detail.flatMap<Choice>(d=>locations?locations.filter(m=>m.team===d.team && m.member===d.member):[d]);
  useEffect(()=>{if(detail.length && !selected.length)inspect([]);},[detail.length,selected.length]);
  const portraits=useRef(cards);
  portraits.current=cards;
  const portraitKey=cards?.map(t=>[t.name,t.hunter,t.members.length]).join("|");
  const [label,highlight] = useState<Place>();
  function clearInfo(){inspect([]);highlight(undefined);lineInfo([]);}
  function filterRail(name:string){
    clearInfo();choose(name);
    set(old=>({...old,stations:true,tracks:true}));
  }
  const points = useRef<{place:Place; marker:import("maplibre-gl").Marker}[]>([]);
  const markers = useRef<import("maplibre-gl").Marker[]>([]);
  const placeRef=useRef(placePoint);
  placeRef.current=placePoint;
  const [route,choose]=useState("");
  const [zoom,setZoom]=useState(0);
  const count = pins?.length ?? 0;
  const host = useRef<HTMLDivElement>(null);
  const [offline, fallback] = useState(false);
  useEffect(()=>{inspect([]);},[show.teams,visible,offline]);
  const [retry, reload] = useState(0);
  const [ready, loaded] = useState(false);
  const reset = useRef(()=>{});
  useEffect(()=>{
    let map: import("maplibre-gl").Map | undefined;
    let active = true;
    const timer = window.setTimeout(()=>fallback(true),15000);
    async function draw() {
      const { Map, Marker, ScaleControl, LngLat } = await import("maplibre-gl");
      if (!active || !host.current) return;
      const padding=()=>{
        const h=host.current?.clientHeight??0;
        return {top:Math.min(32,h*.09),bottom:Math.min(86,h*.22),left:28,right:28};
      };
      map = new Map({
        container:host.current, bounds, fitBoundsOptions:{padding:padding()},
        dragRotate:true, touchPitch:false, pitchWithRotate:false, maxPitch:0, maxZoom:17,
        style:fieldStyle(boundary),
        transformCameraUpdate:({center})=>({
          center:new LngLat(...constrainCenter(center.lng,center.lat,boundary)),
        }),
        attributionControl:{compact:true},renderWorldCopies:false,
      });
      instance.current=map;
      // 全域表示と縮小限界は同じカメラを使い、非表示のタブでは再計算しない。
      function fitField(resetView:boolean){
        if(!map || !host.current?.clientHeight || host.current.clientWidth<=56) return;
        const full=map.getZoom()<=map.getMinZoom()+0.001;
        const view=map.cameraForBounds(bounds,{padding:padding(),bearing:0});
        if(!view) return;
        map.setMinZoom(view.zoom);
        if(resetView || (full && map.getBearing()===0)) map.jumpTo(view);
      }
      fitField(true);
      reset.current=()=>fitField(true);
      map.on("resize",()=>fitField(false));
      map.addControl(new ScaleControl({unit:"metric",maxWidth:84}),"bottom-left");
      map.on("rotate",()=>{
        if(map && compass.current) compass.current.style.transform="rotate("+(-map.getBearing())+"deg)";
      });
      for(const place of [...stops,...missions]) {
        const element=document.createElement("div");
        element.className="poi "+place.layer;
        element.style.display="none";
        element.title=place.name;
        element.setAttribute("aria-label",place.name+" "+place.line);
        if(place.layer==="stations") element.dataset.station=place.name;
        element.onclick=e=>{
          e.stopPropagation();
          if(placeRef.current) placeRef.current([place.point[0],place.point[1]]);
          else {clearInfo();highlight(place);}
        };
        const marker = new Marker({element}).setLngLat([place.point[0],place.point[1]]).addTo(map);
        points.current.push({place,marker});
      }
      for (let i=0;i<count;i++) {
        const element = document.createElement("button");
        element.style.display="none";
        element.textContent = String(i+1);
        markers.current.push(new Marker({element}).setLngLat([loop[0][0],loop[0][1]]).addTo(map));
      }
      map.on("click",e=>{
        clearInfo();
        if(placeRef.current){placeRef.current([e.lngLat.lng,e.lngLat.lat]);return;}
        if(!map?.getLayer("tracks")) return;
        const {x,y}=e.point;
        const masked=map.getPaintProperty("outside","fill-opacity")===1 &&
          map.queryRenderedFeatures(e.point,{layers:["outside"]}).length>0;
        const hits=map.queryRenderedFeatures([[x-7,y-7],[x+7,y+7]],{
          layers:masked?["rail"]:["tracks","rail","bus"],
        });
        lineInfo([...new Set(hits.map(f=>f.layer.id==="rail"?yamanote:f.layer.id==="bus"?bus[0].line:String(f.properties.route)))]);
      });
      map.on("zoomend",()=>setZoom(map?.getZoom()??0));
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
    clearInfo();highlight(focus);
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
    const map=instance.current;
    if(!ready || !map) return;
    const labels=points.current.filter(p=>p.place.lines?.includes(yamanote))
      .sort((a,b)=>Number(guides.has(b.place.name))-Number(guides.has(a.place.name)));
    function arrange(){
      if(!map) return;
      const {clientWidth:width,clientHeight:height}=map.getContainer();
      const placed:{x:number;y:number;w:number}[]=[];
      for(const {place,marker} of labels){
        const el=marker.getElement();
        el.classList.remove("outer-name");
        if((route && show.stations && route!==yamanote) || map.getZoom()>=14 ||
          (!guides.has(place.name) && map.getZoom()<map.getMinZoom()+0.65)) continue;
        // 駅は東京から時計回り。前後の駅を結ぶ線の左側が環の外側。
        const i=loop.indexOf(place.point);
        const at=(n:number)=>map.project([loop[n][0],loop[n][1]]);
        const a=at((i+29)%30),b=at((i+1)%30),p=at(i);
        const angle=Math.atan2(b.y-a.y,b.x-a.x)-Math.PI/2;
        const w=place.name.length*6.5+3;
        // 隣の駅名・方位磁針・下部ボタンを避け、外向きに近い候補から選ぶ。
        const offsets=guides.has(place.name)?[0,-.3,.3,-.6,.6,-.9,.9]:[0];
        let found=false;
        for(const offset of offsets){
          const dx=Math.cos(angle+offset)*(24+w);
          // 横長の全域表示でも北端の駒込を画面内に収める。
          const dy=Math.max(Math.sin(angle+offset)*32,12-p.y);
          const x=p.x+dx,y=p.y+dy;
          if(p.y<0 || x<w || x>width-w || y>height-40) continue;
          if(y<68 && x+w>width-60) continue;
          if(y>height-96 && (x-w<112 || x+w>width-60)) continue;
          if(placed.some(q=>Math.abs(q.x-x)<w+q.w && Math.abs(q.y-y)<19)) continue;
          placed.push({x,y,w});
          el.style.setProperty("--dx",dx+"px");
          el.style.setProperty("--dy",dy+"px");
          found=true;
          break;
        }
        if(!found) continue;
        el.classList.add("outer-name");
      }
    }
    arrange();
    map.on("rotate",arrange);
    map.on("moveend",arrange);
    map.on("resize",arrange);
    return ()=>{map.off("rotate",arrange);map.off("moveend",arrange);map.off("resize",arrange);};
  },[ready,zoom,route,show.stations]);
  useEffect(()=>{
    if(!ready) return;
    const map=instance.current;
    if(map?.getLayer("outside")){
      map.setPaintProperty("outside","fill-color",surroundings?"#7389ab":"#cfd8e1");
      map.setPaintProperty("outside","fill-opacity",surroundings?0.29:1);
      map.setLayoutProperty("buildings","visibility",buildings?"visible":"none");
    }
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
        el.style.background=show.stations?stationPaint(place.lines,route):"";
        el.classList.toggle("interchange",!route && place.lines.length>1);
      }
      const mission=place.layer==="missions"?missionModel?.places.get(place.name):undefined;
      if(mission){
        el.classList.toggle("completed",!!mission.entry);
        el.setAttribute("aria-label",place.name+(mission.entry?" 達成済み":" 未達成"));
      }
      const station=show[place.layer] && matches(place,route) && (place.layer!=="missions" || !!mission);
      const landmark=place.lines?.includes(yamanote) && guides.has(place.name);
      const guide=place.lines?.includes(yamanote) && (!show.stations || !route || route===yamanote) && zoom<14;
      const dot=landmark && !show.stations;
      el.classList.toggle("landmark",!!dot);
      el.classList.toggle("guide",!!(guide || dot) && !station);
      el.setAttribute("aria-hidden",String(!station));
      el.style.display=guide || dot || station?"":"none";
      el.classList.toggle("named",!!station && !guide && (zoom>=14 || (!!route && zoom>=12)));
      el.classList.toggle("compact",zoom<13 && !route);
      el.classList.toggle("focused",place.name===label?.name && place.layer===label.layer);
    }
    for(const marker of markers.current) marker.getElement().style.display=show.teams?"":"none";
  },[show,label,ready,route,zoom,surroundings,buildings,missionModel?.places]);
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
      const t=portraits.current?.[i];
      el.setAttribute("aria-label",(t?.name??"チーム"+(i+1))+(hunter?" 鬼":" 逃走者")+(coarse?" 概略":""));
      if(t){
        const choices=t.hunter && t.members.length?t.members.map((_,member)=>({team:i,member})):[{team:i}];
        paint(el,t,t.hunter?0:undefined,choices.length);
        el.onclick=e=>{
          e.stopPropagation();
          if(placeRef.current){placeRef.current(marker.getLngLat().toArray());return;}
          clearInfo();inspect(choices);
        };
      }
    });
  },[pins,ready,portraitKey]);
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
          const t=portraits.current?.[item.team];
          if(t){
            paint(element,t,item.member,group.length);
            element.setAttribute("aria-label",group.map(m=>{
              const team=portraits.current?.[m.team];
              return (m.member===undefined?team?.name:team?.members[m.member]?.name??team?.name)+" "+m.area;
            }).join("、"));
          }
          element.onclick=e=>{e.stopPropagation();if(placeRef.current){placeRef.current(item.point);return;}clearInfo();inspect(group);};
          drawn.push(new Marker({element}).setLngLat(item.point).addTo(map));
        }
      };
      refresh();
      map.on("zoomend",refresh);
    });
    return ()=>{active=false;if(refresh) map.off("zoomend",refresh);drawn.forEach(m=>m.remove());};
  },[locations,show.teams,visible,ready,offline,portraitKey]);
  return <div className="field" hidden={!visible}>
    <div ref={host} style={{position:"absolute",inset:0,visibility:offline?"hidden":"visible"}}/>
    {(offline || !ready) && <MapArt field mask={!surroundings} boundary={show.boundary} pins={show.teams?pins:undefined}/>}
    {(offline || !ready) && <div className="field-status" role="status">{offline?"模式図・位置表示に制限あり":"地図を読込中"}</div>}
    {!offline && ready && <button className="compass" title="北を上に戻す" aria-label="北を上に戻す" onClick={()=>instance.current?.resetNorth()}>
      <svg ref={compass} width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
        <path fill="#df3548" d="M14 1L20 15L14 12L8 15Z"/><path fill="#475a74" d="M14 27L8 15L14 12L20 15Z"/>
      </svg>
    </button>}
    <div className="map-tools">
      <button aria-label="レイヤー" title="レイヤー" aria-haspopup="dialog" onClick={()=>sheet.current?.showModal()}><Icon name="layers"/></button>
      <button aria-label="鉄道路線と駅" title="鉄道路線と駅" disabled={offline || !ready} aria-pressed={show.tracks && show.stations}
        onClick={()=>{
          clearInfo();
          const enabled=!(show.tracks && show.stations);
          set({...show,tracks:enabled,stations:enabled});
        }}><Icon name="train"/></button>
      <button aria-label="ミッション地点" title="ミッション地点" disabled={offline || !ready} aria-pressed={show.missions}
        onClick={()=>{clearInfo();set(old=>({...old,missions:!old.missions}));}}><Icon name="missions"/></button>
      {route && (show.stations || show.tracks) && !offline &&
        <button title={route+"の絞り込みを解除"} aria-label={route+"の絞り込みを解除"} style={{color:routeColor(route)}}
          onClick={()=>filterRail("")}><Icon name="reset"/></button>}
      {offline ? <button aria-label="地図を再読込" onClick={()=>{clearInfo();loaded(false);fallback(false);reload(retry+1);}}><Icon name="retry"/></button> :
        <button aria-label="全域を表示" title="全域を表示" disabled={!ready} onClick={()=>{clearInfo();reset.current();}}><Icon name="fit"/></button>}
    </div>
    {!offline && lines.length>0 && <MapInfo close={clearInfo}><LineInfo names={lines} select={filterRail}/></MapInfo>}
    {!!selected.length && !label && cards && <MapInfo close={clearInfo}><ProfileCard close={clearInfo} key={selected.map(m=>m.team+"-"+m.member).join(",")} cards={cards} choices={selected}/></MapInfo>}
    {!!selected.length && !label && !cards && <MapInfo close={clearInfo}><div className="gps-info">
      {selected.map(m=><span key={m.team+"-"+m.member}>TEAM {m.label}{m.member===undefined?"":"-"+(m.member+1)}　{m.area}</span>)}
    </div></MapInfo>}
    {label?.layer==="missions" && show.missions && !offline && missionModel?.places.has(label.name) &&
      <MapInfo close={clearInfo}><MapVisit model={missionModel} name={label.name}/></MapInfo>}
    {label && label.layer!=="missions" && matches(label,route) && show[label.layer] && <MapInfo close={clearInfo}><div className="station-detail">
      <strong>{label.name}</strong>{offline?"表示不可":label.lines?label.lines.map(line=>
        <span key={line} className="line-name" style={{borderColor:routeColor(line)}}>{line}</span>):label.line}
      {label.layer==="stations" && directions && <button className="directions-button" onClick={()=>directions(label)}>行き方</button>}
    </div></MapInfo>}
    <LayerSheet sheet={sheet} route={route} filter={filterRail} offline={offline}
      values={{...show,surroundings,buildings}} pins={!!count} locations={!!locations} solo={!!solo}
      toggle={key=>{
        if(key==="surroundings"){lineInfo([]);reveal(!surroundings);}
        else if(key==="buildings") showBuildings(!buildings);
        else {clearInfo();set({...show,[key]:!show[key]});}
      }}/>
  </div>;
}
