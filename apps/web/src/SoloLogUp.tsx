import {useRef} from "react";
import type {Solo} from "../../../functions/src/solo";
import {LogUpPanel,type LogUpFeed,type ShotLocation} from "./LiveLogUp";

type StoredPost={photos:string[];location:ShotLocation|null;late:boolean};
type StoredRound={id:string;hour:number;closesAt:number;posts:Map<string,StoredPost>};

const startTime=Date.parse("2026-01-01T14:00:00+09:00");
const hourMs=3600000;

export function SoloLogUp({active,view,simulation,refresh}:{active:boolean;view:number;simulation:Solo;refresh:()=>void}){
  const rounds=useRef(new Map<string,StoredRound>());
  if(!active) return null;

  const now=()=>startTime+simulation.now*1000;
  const team=String(view);
  const operator=view<0;
  function canSubmit(round:StoredRound,at:number){
    return !operator && simulation.running && !simulation.game?.end &&
      (at<round.closesAt || round.id===[...rounds.current.keys()].at(-1));
  }
  const feed:LogUpFeed={configured:true,teams:simulation.teams.map(({name},i)=>({id:String(i),name})),rounds:[...rounds.current.values()].reverse().map(round=>({
    id:round.id,hour:round.hour,closesAt:round.closesAt,
    canPost:canSubmit(round,now()) && !round.posts.has(team),
    posts:[...round.posts].map(([id,post])=>({
      team:id,name:simulation.teams[Number(id)].name,late:post.late,location:operator || id===team?post.location:null,
    })),
  }))};

  return <LogUpPanel key={view} feed={feed} running={simulation.running} simulatedNow={now()} localMap
    openRound={operator?async()=>{
      if(!simulation.running || simulation.game?.end) throw new Error("log_up_closed");
      const openedAt=now();
      const hour=Math.floor((openedAt+hourMs/2)/hourMs);
      const id=String(hour);
      if(rounds.current.has(id)) throw new Error("round_exists");
      rounds.current.set(id,{id,hour,closesAt:openedAt+180000,posts:new Map()});
      simulation.note("LOG UP の受付が始まりました。","logup");
      refresh();
    }:undefined}
    loadPhotos={async(id,author)=>{
      const post=rounds.current.get(id)?.posts.get(author);
      if(!post) throw new Error("photo_expired");
      return post.photos;
    }}
    submit={async(id,photos,location)=>{
      const round=rounds.current.get(id);
      const at=now();
      if(!round || !canSubmit(round,at)) throw new Error("log_up_closed");
      if(round.posts.has(team)) throw new Error("already_posted");
      round.posts.set(team,{photos,location,late:at>=round.closesAt});
      refresh();
    }}/>;
}
