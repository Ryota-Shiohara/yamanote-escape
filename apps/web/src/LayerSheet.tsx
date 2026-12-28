import {useRef,type RefObject} from "react";
import {Icon} from "./MapTools";
import {layers,routes} from "./transport";
import "./layerSheet.css";

const names={...layers,surroundings:"山手線の外側を表示",buildings:"建物の形状"};
type Key=keyof typeof names;
const groups=[
  ["地図の基本",["surroundings","buildings"]],
  ["チーム・ゲーム情報",["teams","missions","boundary"]],
  ["交通ネットワーク",["tracks","stations","bus","stops"]],
] as const;
type Props={
  sheet:RefObject<HTMLDialogElement|null>;route:string;filter:(route:string)=>void;
  offline:boolean;pins:boolean;locations:boolean;solo:boolean;
  values:Record<Key,boolean>;toggle:(key:Key)=>void;
};
export function LayerSheet({sheet,route,filter,offline,pins,locations,solo,values,toggle}:Props){
  const start=useRef<number|null>(null);
  const descriptions={
    surroundings:"山手線の外側も薄い色で表示",buildings:"拡大したときに建物の輪郭を表示",
    teams:(solo?"模擬GPS":locations?"実GPS":"架空位置")+"・点線はおおよその位置",
    missions:"ミッションの対象地点を表示",boundary:"山手線に沿った境界の目安を表示",
    tracks:"JR・東京メトロ・都営地下鉄の路線を表示",stations:"鉄道の駅を表示",
    bus:"バスの運行経路を表示",stops:"バスの停留所を表示",
  };
  function reason(key:Key){
    if(!pins && ((key==="teams" && !locations) || (key==="missions" && !solo))) return "デモのみ";
    if(offline && key!=="surroundings" && key!=="boundary" && (key!=="teams" || locations)) return "模式図では無効";
    return "";
  }
  return <dialog className="layers" ref={sheet} aria-label="地図レイヤー"
    onClose={e=>{e.currentTarget.scrollTop=0;}}
    onClick={e=>{
      const r=e.currentTarget.getBoundingClientRect();
      if(e.target===e.currentTarget && (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom)) sheet.current?.close();
    }}>
    <div className="layer-head" onPointerDown={e=>{
      if((e.target as Element).closest("button")) return;
      start.current=e.clientY;e.currentTarget.setPointerCapture(e.pointerId);
    }} onPointerCancel={()=>{start.current=null;}} onPointerUp={e=>{
      if(start.current!==null && e.clientY-start.current>48) sheet.current?.close();
      start.current=null;
    }}>
      <i><Icon name="layers"/></i>
      <div><h2>地図レイヤー</h2><p>地図に表示する情報を選択できます</p></div>
      <button aria-label="閉じる" onClick={()=>sheet.current?.close()}><Icon name="close"/></button>
    </div>
    <div className="layer-route">
      <Icon name="train"/>
      <select aria-label="駅・鉄道路線の絞り込み" value={route} disabled={offline} onChange={e=>filter(e.target.value)}>
        <option value="">すべての路線</option>{routes.map(r=><option key={r}>{r}</option>)}
      </select>
      <Icon name="down"/>
    </div>
    {groups.map(([title,keys])=><fieldset key={title}>
      <legend>{title}</legend>
      {keys.map(key=>{
        const disabled=reason(key);
        const badge=disabled || (key==="buildings"?"拡大時のみ":"");
        return <label key={key}>
          <i><Icon name={key==="surroundings" || key==="stations"?"train":key}/></i>
          <span><strong>{names[key]}</strong>{badge && <em>{badge}</em>}<small>{descriptions[key]}</small></span>
          <input type="checkbox" aria-label={names[key]} disabled={!!disabled} checked={!disabled && values[key]} onChange={()=>toggle(key)}/>
        </label>;
      })}
    </fieldset>)}
  </dialog>;
}
