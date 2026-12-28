import {useEffect,useRef,useState} from "react";
import {boundary} from "../../../functions/src/fieldData";
import {fieldStyle} from "./fieldStyle";
import "maplibre-gl/dist/maplibre-gl.css";

export function LogUpMap({latitude,longitude,local=false}:{latitude:number;longitude:number;local?:boolean}){
  const host=useRef<HTMLDivElement>(null);
  const [failed,fail]=useState(false);
  useEffect(()=>{
    let active=true;
    let map:import("maplibre-gl").Map|undefined;
    void import("maplibre-gl").then(({Map,Marker})=>{
      if(!active || !host.current) return;
      const point:[number,number]=[longitude,latitude];
      const style=fieldStyle(boundary);
      if(local){
        delete style.sources.gsi;
        style.layers=style.layers.filter(layer=>!("source" in layer) || layer.source!=="gsi");
      }
      map=new Map({container:host.current,style,center:point,zoom:local?11:15,
        maxZoom:17,maxPitch:0,attributionControl:{compact:true}});
      map.on("error",()=>{if(active) fail(true);});
      map.on("load",()=>map?.setPaintProperty("outside","fill-opacity",0.28));
      new Marker({color:"#134bde"}).setLngLat(point).addTo(map);
    }).catch(()=>{if(active) fail(true);});
    return ()=>{active=false;map?.remove();};
  },[latitude,longitude,local]);
  return <><div ref={host} className="log-up-map" aria-label="撮影地点の地図" hidden={failed}/>
    {failed && <p>地図を表示できません。<br/>{latitude.toFixed(5)}, {longitude.toFixed(5)}</p>}</>;
}
