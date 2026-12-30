import {useEffect,useRef,useState} from "react";
import {roster} from "./session";
import type {Portrait,Profile,ProfileTask} from "../../../functions/src/profiles";
import type {Card} from "./standings";
import "./profiles.css";

type Scope={room?:string;round?:string};
type Settings={personal:string|null;team:string|null;assignment:string|null};
const send=(task:Omit<ProfileTask,"action">)=>roster({action:"profile",...task},AbortSignal.timeout(20000));
const src=(photo:string)=>"data:image/jpeg;base64,"+photo;

async function crop(file:File){
  const image=await createImageBitmap(file);
  try{
    const canvas=document.createElement("canvas"),side=Math.min(image.width,image.height);
    canvas.width=canvas.height=160;
    const ctx=canvas.getContext("2d")!;
    ctx.fillStyle="white";ctx.fillRect(0,0,160,160);
    ctx.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,160,160);
    for(const quality of [.85,.68,.5,.35]){
      const photo=canvas.toDataURL("image/jpeg",quality).split(",")[1];
      if(photo.length<=22000)return photo;
    }
    throw new Error();
  }finally{image.close();}
}

export function ProfileEditor({room,round}:Scope){
  const [data,set]=useState<Settings>();
  const [busy,lock]=useState(false);
  const [error,warn]=useState("");
  const [loadFailed,showReload]=useState(false);
  const [version,reload]=useState(0);
  useEffect(()=>{
    let active=true;
    send({room,round}).then(d=>{if(active && !d.profiles){set(d);showReload(false);}},()=>{if(active){warn("画像を取得できませんでした。");showReload(true);}});
    return ()=>{active=false;};
  },[room,round,version]);
  async function change(edit:"personal"|"team",file?:File){
    if(!data || busy)return;
    lock(true);warn("");showReload(false);
    try{
      const photo=file?await crop(file):null;
      await send({room,round,edit,photo,assignment:data.assignment??undefined});
      set({...data,[edit]:photo});
    }catch{warn("画像を保存できませんでした。画像形式・編成・開始状況を確認してください。");showReload(false);}
    finally{lock(false);}
  }
  return <section className="portrait-editor">
    <h3>プロフィール画像</h3>
    <p>中央を正方形に切り抜きます。名前と画像はゲーム参加者に表示され、開始後は固定されます。個人画像は次回も引き継ぎます。</p>
    {data && (["personal","team"] as const).map(kind=>{
      if(kind==="team" && !data.assignment)return <p className="portrait-note" key={kind}>編成公開後にチーム画像を設定できます。</p>;
      const photo=data[kind],title=kind==="team"?"チーム":"自分";
      return <div className="portrait-setting" key={kind}>
        <div className="portrait-summary">
          <span className="portrait-avatar">{photo?<img src={src(photo)} alt=""/>:<span aria-hidden="true">＋</span>}</span>
          <span className="portrait-description"><strong>{title}の画像</strong><small>{photo?"設定済み":"未設定"}</small></span>
        </div>
        <div className="portrait-actions">
          <label className="portrait-select">
            <input className="portrait-file-input" disabled={busy} type="file" accept="image/*" aria-label={`${title}の画像を${photo?"変更":"選択"}`} onChange={e=>{
              const file=e.target.files?.[0];e.target.value="";if(file)void change(kind,file);
            }}/>
            <span>{photo?"画像を変更":"画像を選択"}</span>
          </label>
          {photo && <button className="portrait-remove" type="button" disabled={busy} onClick={()=>{if(confirm(title+"の画像を削除しますか？"))void change(kind);}}>削除</button>}
        </div>
      </div>;
    })}
    {error && <p className="portrait-error" role="alert">{error}</p>}
    {loadFailed && <button className="portrait-retry" type="button" disabled={busy} onClick={()=>{warn("");reload(version+1);}}>画像設定を再取得</button>}
  </section>;
}

export function useProfiles(enabled:boolean,scope:Scope|undefined,version:string){
  const [data,set]=useState<Profile[]>();
  const {room,round}=scope??{};
  useEffect(()=>{
    set(undefined);
    if(!enabled)return;
    let stopped=false,timer:number;
    function load(){
      send({room,round}).then(d=>{if(!stopped && d.profiles)set(d.profiles);},()=>{
        if(!stopped)timer=window.setTimeout(load,20000);
      });
    }
    load();
    return ()=>{stopped=true;clearTimeout(timer);};
  },[enabled,room,round,version]);
  return data;
}
function faces(t:Card,member?:number):Portrait[]{
  if(member!==undefined && t.members[member])return [t.members[member]];
  return t.photo || !t.members.length?[t]:t.members;
}
const initial=(p:Portrait)=>Array.from(p.name.replace(/^TEAM /,""))[0]??"？";
export function paint(element:HTMLElement,t:Card,member?:number,count=1){
  element.classList.add("portrait-pin");
  element.replaceChildren();
  for(const p of faces(t,member)){
    const part=document.createElement("span");
    if(p.photo){
      const image=document.createElement("img");image.alt="";image.src=src(p.photo);part.append(image);
    }else part.textContent=initial(p);
    element.append(part);
  }
  if(count>1){
    const badge=document.createElement("b");badge.textContent=String(count);element.append(badge);
  }
}
export function Face({team,member}:{team:Card;member?:number}){
  return <span className="portrait">{faces(team,member).map((p,i)=><span key={i}>{p.photo?<img alt="" src={src(p.photo)}/>:initial(p)}</span>)}</span>;
}

export type Choice={label?:string;team:number;member?:number;area?:string};
export function ProfileCard({cards,choices,close}:{cards:Card[];choices:Choice[];close:()=>void}){
  const [expanded,expand]=useState(false);
  const [index,select]=useState(0);
  const y=useRef(0);
  const choice=choices[index]??choices[0],t=cards[choice.team];
  if(!t)return null;
  const player=choice.member===undefined?undefined:t.members[choice.member];
  return <div className="profile-card" onTouchStart={e=>y.current=e.touches[0].clientY}
    onTouchEnd={e=>{const dy=e.changedTouches[0].clientY-y.current;if(dy< -32)expand(true);else if(dy>32){if(expanded)expand(false);else close();}}}>
    <button className="grip" aria-label={expanded?"詳細をたたむ":"詳細を開く"} aria-expanded={expanded} onClick={()=>expand(!expanded)}/>
    <div className="portrait-row">
      <Face team={t} member={choice.member}/>
      <div><strong>{player?.name??t.name}</strong><small>{t.hunter?"鬼":"逃走中"}{player?" ・ "+t.name:""}</small></div>
      {!t.initialHunter && <b>{t.captured && <small>捕獲時</small>}{t.points.toLocaleString()} pt</b>}
    </div>
    <div className="portrait-members">
      {player && <Face team={t}/>}
      {t.members.map((p,i)=><span key={i}><Face team={t} member={i}/>{p.name}</span>)}
    </div>
    {expanded && <div className="portrait-stats">
      {!t.initialHunter && <><span>暫定順位 <b>{t.rank?t.rank+"位 / "+t.total+"組":"対象外"}</b></span>
        <span>{t.captured?"捕獲時の":""}達成数 <b>{t.count}件</b></span></>}
      <small>{choice.area??t.area}</small>
    </div>}
    {choices.length>1 && <button onClick={()=>select((index+1)%choices.length)}>次のアイコン　{index+1} / {choices.length}</button>}
  </div>;
}

