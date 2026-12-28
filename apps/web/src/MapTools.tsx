import type {ReactNode} from "react";
import {routeColor} from "./railStyle";
import {rail,bus} from "./transport";
import "./mapTools.css";

const icons={
  layers:"M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5",
  train:"M5 15V6Q5 3 8 3H16Q19 3 19 6V15Q19 18 16 18H8Q5 18 5 15Z M5 11H19 M12 3V11 M8 14.5H8.2 M16 14.5H16.2 M8 18L5 21 M16 18L19 21",
  fit:"M4 9V4H9 M15 4H20V9 M20 15V20H15 M9 20H4V15 M9 12A3 3 0 1 0 15 12A3 3 0 1 0 9 12",
  close:"M6 6L18 18 M18 6L6 18",
  filter:"M3 4H21L14 12V19L10 21V12Z",
  reset:"M3 4H16L10 11V17L7 19V11Z M15 14L21 20 M21 14L15 20",
  retry:"M3 11A9 9 0 1 1 5 18 M3 4V11H10",
};
export function Icon({name}:{name:keyof typeof icons}){
  return <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]}/></svg>;
}

export function MapInfo({children,close}:{children:ReactNode;close:()=>void}){
  return <section className="pin-label" aria-label="地図の詳細">
    <div>{children}</div>
    <button aria-label="詳細を閉じる" onClick={close}><Icon name="close"/></button>
  </section>;
}
export function LineInfo({names,select}:{names:string[];select:(name:string)=>void}){
  return <div className="route-info">{names.map(name=>{
    const isBus=name===bus[0].line;
    const places=isBus?bus:rail.filter(p=>p.lines?.includes(name));
    return <div key={name}>
      <div style={{borderColor:isBus?"#9e4700":routeColor(name)}}>
        <strong>{name}</strong>
        <details><summary>地図掲載の{isBus?"バス停":"駅"}　{places.length}件</summary>
          <p>（順不同）{places.map(p=>p.name).join("・")}</p>
        </details>
      </div>
      {!isBus && <button aria-label={name+"に絞り込む"} onClick={()=>select(name)}><Icon name="filter"/></button>}
    </div>;
  })}</div>;
}
