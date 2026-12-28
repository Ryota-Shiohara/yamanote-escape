import type {ReactNode} from "react";
import {routeColor} from "./railStyle";
import {rail,bus} from "./transport";
import "./mapTools.css";

const icons={
  buildings:"M2 21H22 M4 21V10H10 M10 21V3H17V21 M17 8H21V21 M13 7H14 M13 11H14 M13 15H14 M7 14V15",
  teams:"M14 20V18Q14 14 8 14T2 18V20 M8 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8 M16 5a3 3 0 0 1 0 6 M17 14Q22 14 22 19",
  missions:"M5 22V4C10 0 15 9 21 4V15C15 20 10 11 5 15",
  boundary:"M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16 M12 2V6 M12 18V22 M2 12H6 M18 12H22 M12 11v2",
  tracks:"M7 3V21 M17 3V21 M3 7H21 M3 17H21",
  bus:"M4 17V6Q4 3 8 3H16Q20 3 20 6V17Q20 19 18 19H6Q4 19 4 17 M4 7H20 M4 13H20 M7 16H8 M16 16H17 M7 19V21 M17 19V21",
  stops:"M12 2a6 6 0 1 0 0 12a6 6 0 1 0 0-12 M12 14V21 M6 21H18",
  down:"M6 9L12 15L18 9",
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
