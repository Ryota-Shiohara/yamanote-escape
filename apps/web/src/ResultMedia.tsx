import {useState,useEffect,useRef} from "react";
import {boundary,platforms,districts} from "../../../functions/src/fieldData";
import type {Fix} from "../../../functions/src/results";
import {roster} from "./session";
import type {Report} from "./Results";
import {clock} from "./time";
type Props={r:Report;base:{version:number;event:string}};
const xy=([x,y]:number[])=>[200+(x-139.73)*2840,240-(y-35.685)*3500];
const outline=boundary.map(xy).join(" ");
const wards=Object.values(districts).flat().map(r=>r.map(xy).join(" "));
const stations=[...new Map(platforms).entries()].filter(([s])=>["東京","新宿","渋谷","上野","池袋","品川","目黒","秋葉原","田端","飯田橋"].includes(s));
export function Replay({r,base}:Props){
 const [t,seek]=useState(0),[speed,rate]=useState(60),[playing,play]=useState(false);
 const [paths,set]=useState<Record<number,Fix[]>>({}),[filter,choose]=useState("all"),[error,fail]=useState(false),[attempt,retry]=useState(0);
 const [trail,trace]=useState(true);
 const [zoom,scale]=useState(1);
 const [center,focus]=useState([200,240]);
 const view=[center[0]-200/zoom,center[1]-240/zoom,400/zoom,480/zoom].join(" ");
 const indices=r.players.flatMap((p,i)=>p.coverage&&(filter==="all"||filter==="t"+p.team||filter==="p"+i)?[i]:[]);
 useEffect(()=>{
  const c=new AbortController();
  fail(false);
  async function read(){
   for(const index of indices){
    if(paths[index])continue;
    const data=await roster({...base,action:"results",command:"path",index},c.signal);
    if(c.signal.aborted)return;
    set(prev=>({...prev,[index]:data.path}));
   }
  }
  read().catch(()=>{if(!c.signal.aborted)fail(true)});
  return ()=>c.abort();
 },[filter,attempt]);
 useEffect(()=>{
  if(!playing)return;
  const start=performance.now(),from=t;
  const timer=setInterval(()=>{
   const next=from+(performance.now()-start)*speed;
   seek(Math.min(next,r.end));if(next>=r.end)play(false);
  },120);
  return ()=>clearInterval(timer);
 },[speed,playing]);
 const jump=(n:number)=>{play(false);seek(n);document.querySelector('.replay')?.scrollIntoView()};
 return <section className="replay">
  <h2>REPLAY　{clock(t)}</h2>
  <select aria-label="表示対象" value={filter} onChange={e=>choose(e.target.value)}><option value="all">全員</option>
   {r.teams.map(o=><option key={o.i} value={"t"+o.i}>{o.name}</option>)}
   {r.players.map((p,i)=><option key={i} value={"p"+i}>{p.name}</option>)}</select>
  <label><input type="checkbox" checked={trail} onChange={()=>trace(!trail)}/> 軌跡</label>
  <button onClick={()=>{focus([200,240]);scale(1)}}>全域</button> 地図をタップして拡大
  <svg viewBox={view} onClick={e=>{
   const matrix=e.currentTarget.getScreenCTM();
   if(!matrix)return;
   const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
   focus([p.x,p.y]);scale(Math.min(8,zoom*2));
  }} className="atlas" role="img" aria-label="山手線と参加者の推定移動軌跡">
   {wards.map((w,i)=><polyline key={i} points={w} fill="none" stroke="#d1d9e3"/>)}
   <polyline points={outline} stroke='#333f52' strokeWidth={3/zoom} fill="none"/>
   {stations.map(([name,ll])=><text key={name} x={xy(ll)[0]} y={xy(ll)[1]} fontSize={12/zoom} stroke='white' strokeWidth={3/zoom} paintOrder='stroke'>{name}</text>)}
   {r.capturePlaces?.map(({team,x,y})=>{
    const at=r.teams[team].caught;
    if(at===null||Math.abs(at-t)>60000)return null;
    const [cx,cy]=xy([x,y]);
    return <circle key={team} cx={cx} cy={cy} r={13/zoom} stroke="#d74019" strokeWidth={2/zoom} fill="none"><title>{r.teams[team].name} 捕獲</title></circle>
   })}
   {indices.map(i=>{
    const p=r.players[i],team=r.teams[p.team],line=(paths[i]??[]).filter(f=>f.t<=t),last=line.at(-1);
    const color=(at:number)=>team.hunter||team.caught!==null&&at>=team.caught?"#d74019":"#1555dd";
    if(!last)return null;
    const [x,y]=xy([last.x,last.y]);
    return <g key={i}>
     {trail&&["#1555dd","#d74019"].map(col=><path key={col} stroke={col} fill="none" strokeWidth={2/zoom} strokeDasharray="4 2" d={line.map((f,k)=>{
      const q=line[k-1];return !q||q.segment!==f.segment||f.t-q.t>180000||color(f.t)!==col?"":"M"+xy([q.x,q.y])+"L"+xy([f.x,f.y]);
     }).join("")}/>)}
     {t-last.t<180000&&<g opacity={t-last.t>60000?.55:1}><circle cx={x} cy={y} r={6/zoom} stroke='white' strokeWidth={1/zoom} fill={color(t)}/><text x={x+7/zoom} y={y-5/zoom} fontSize={12/zoom} stroke='white' strokeWidth={3/zoom} paintOrder="stroke">{p.name}</text></g>}
    </g>;
   })}
  </svg>
  <small>青＝逃走　橙＝鬼　破線＝推定経路 ／ 国土数値情報を加工</small>
  {!indices.length?<p>有効な測位記録がありません。</p>:error?<button onClick={()=>retry(attempt+1)}>軌跡を再取得</button>:indices.some(i=>!paths[i])&&<p>軌跡を読み込み中…</p>}
  <input aria-label="再生時刻" type="range" min={0} max={r.end} value={t} onChange={e=>{play(false);seek(+e.target.value)}}/>
  <button onClick={()=>{if(t>=r.end)seek(0);play(!playing)}}>{playing?"一時停止":"▶ 再生"}</button>
  <select aria-label="再生速度" value={speed} onChange={e=>rate(+e.target.value)}>{[1,10,30,60,120,300].map(n=><option key={n} value={n}>{n}倍</option>)}</select> ／ {clock(r.end)}
  <h2>あのとき、実は近くにいた</h2>
  {!r.near.length&&"判定できる接近記録はありません。"}
  {r.near.map((e,i)=><button className="standing" key={i} onClick={()=>jump(e.t)}>{clock(e.t)}　{e.label} →</button>)}
  <h2>タイムライン</h2>
  {r.events.map((e,i)=><button className="standing" key={i} onClick={()=>jump(e.t)}>{clock(e.t)}　{e.team!==undefined?r.teams[e.team].name:""} {e.label} {e.delta?e.delta+" pt":""}</button>)}
 </section>;
}
export function Album({r,base,team,pick}:Props&{team:number;pick:(i:number)=>void}){
 const [location,place]=useState<number[]>();
 const [pics,show]=useState<string[]>([]),[selected,select]=useState(""),[note,tell]=useState("");
 const [height,size]=useState(1920),[style,theme]=useState("RESULT"),[withName,name]=useState(false);
 const canvas=useRef<HTMLCanvasElement>(null),active=useRef(new AbortController());
 const o=r.teams[team];
 async function photo(p:Report["photos"][number]){
  active.current.abort();const c=active.current=new AbortController();
  place(undefined);show([]);select("");tell("読み込み中…");
  try{
   const data=await roster({...base,action:"results",command:"photo",team:p.team,visit:p.visit,round:p.round},c.signal);
   if(!c.signal.aborted){if(data.position)place(xy([data.position.longitude,data.position.latitude]));show(data.photos.map((s:string)=>"data:image/jpeg;base64,"+s));tell("")}
  }catch{if(!c.signal.aborted)tell("写真を取得できませんでした。")}
 }
 useEffect(()=>()=>active.current.abort(),[]);
 useEffect(()=>{
  const ctx=canvas.current!.getContext("2d")!;
  ctx.fillStyle=style==="RESULT"?"#104ee0":"#101726";ctx.fillRect(0,0,1080,height);
  ctx.strokeStyle="#ffffff38";ctx.lineWidth=54;ctx.beginPath();ctx.arc(920,370,420,0,Math.PI*2);ctx.stroke();
  function line(text:string,y:number,s:number){ctx.fillStyle="white";ctx.font="900 "+s+"px Arial, sans-serif";ctx.fillText(text,72,y,930)}
  line("YAMANOTE ESCAPE",130,56);
  line(new Date(r.started).toLocaleDateString("ja-JP",{timeZone:"Asia/Tokyo"})+"   /   "+style,220,40);
  line(withName?o.name:"MY JOURNEY",402,108);
  line(o.status||(o.hunter?"HUNTER":o.rank?"RANK  "+o.rank:"FINISH"),595,168);
  line(o.hunter?o.catches.length+" CATCHES":o.score+" PT   /   "+clock(o.caught??r.end),702,60);
  line(r.awards.filter(a=>a.winner===o.name).map(a=>a.title).join(" ・ ")||r.victory,height-205,58);
  line("#YAMANOTEESCAPE",height-92,42);
  if(!selected){
   ctx.beginPath();
   const s=Math.min(1.6,(height-1020)/480);
   for(const ll of boundary){const [x,y]=xy(ll);ctx.lineTo(540+(x-200)*s,760+y*s)}
   ctx.closePath();ctx.strokeStyle="#ffffff88";ctx.lineWidth=10;ctx.stroke();
   for(const [,ll] of stations){const [x,y]=xy(ll);ctx.beginPath();ctx.arc(540+(x-200)*s,760+y*s,11,0,Math.PI*2);ctx.fill()}
  }
  const img=new Image();
  if(selected){img.onload=()=>{const h=height-1030,scale=Math.max(936/img.width,h/img.height);
   ctx.drawImage(img,(img.width-936/scale)/2,(img.height-h/scale)/2,936/scale,h/scale,72,760,936,h)};img.src=selected}
  return ()=>{img.onload=null};
 },[height,style,o,selected,withName]);
 async function save(share:boolean){
  const blob=await new Promise<Blob|null>(ok=>canvas.current!.toBlob(ok));
  if(!blob)return;
  const file=new File([blob],"yamanote-escape.png",{type:"image/png"});
  if(share&&navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]})}catch{}return}
  const a=document.createElement("a");a.download=file.name;a.href=URL.createObjectURL(file);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 }
 return <section><h2>ALBUM</h2>
  {!r.photos.length&&"保存された写真はありません。"}
  {r.photos.map((p,i)=><button key={i} onClick={()=>photo(p)}>{r.teams[p.team].name} ／ {p.round?"LOG UP":"ミッション"} {new Date(p.at).toLocaleTimeString("ja-JP",{timeZone:"Asia/Tokyo"})}</button>)}
  <p role="status">{note}</p>
  {pics.length>0&&<><p>写っている人の許可を得た写真だけを選んでください。再選択で解除します。</p>{pics.map((url,i)=><button key={i} aria-pressed={selected===url} onClick={()=>select(selected===url?"":url)}><img width={180} alt={"写真 "+(i+1)} src={url}/></button>)}</>}
  {location&&<details><summary>撮影地点を確認</summary><svg viewBox="0 0 400 480" className="atlas" aria-label="撮影地点"><polyline points={outline} stroke="#34435e" strokeWidth="3" fill="none"/>{stations.map(([name,ll])=><text key={name} x={xy(ll)[0]} y={xy(ll)[1]}>{name}</text>)}<circle cx={location[0]} cy={location[1]} r={7} fill="#d74019"/></svg>国土数値情報を加工</details>}
  <h2>共有カード</h2><select aria-label="掲載チーム" value={team} onChange={e=>pick(+e.target.value)}>{r.teams.map(t=><option key={t.i} value={t.i}>{t.name}</option>)}</select>
  <select aria-label="縦横比" value={height} onChange={e=>size(+e.target.value)}><option value={1920}>9:16</option><option value={1350}>4:5</option></select>
  <select aria-label="デザイン" value={style} onChange={e=>theme(e.target.value)}><option>RESULT</option><option>MEMORIES</option></select>
  <label><input type="checkbox" checked={withName} onChange={()=>name(!withName)}/> チーム名を掲載</label>
  <canvas ref={canvas} width={1080} height={height} aria-label="共有画像プレビュー"/>
  <button onClick={()=>save(false)}>PNG保存</button><button onClick={()=>save(true)}>共有</button>
 </section>
}
