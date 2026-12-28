import {useEffect,useState,type ComponentProps} from "react";
import {LogUp} from "./Tabs";
import {LogUpCamera,PhotoPair,type ShotLocation} from "./LiveLogUp";
import {LogUpMap} from "./LogUpMap";

type Props=ComponentProps<typeof LogUp> & {active:boolean;view:number};
type TestPost={team:number;round:number;photos:string[];location:ShotLocation|null};

function TestLocation({location}:{location:ShotLocation}){
  const [open,setOpen]=useState(false);
  return <details onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>撮影地点</summary>
    <p>{location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}（精度 ±{Math.round(location.accuracy)}m）</p>
    {open && <LogUpMap {...location} local/>}
  </details>;
}

export function SoloLogUp({active,view,running,teams,practice}:Props){
  const [test,setTest]=useState(false);
  const [posts,setPosts]=useState<TestPost[]>([]);
  const [current,advance]=useState(0);
  const [round,select]=useState(0);
  const [shooting,setShooting]=useState(false);
  useEffect(()=>{
    if(!active || !running) setShooting(false);
  },[active,running]);

  const visible=posts.filter(post=>post.round===round);
  const sent=visible.some(post=>post.team===view);
  const canShoot=running && view>=0 && round===current && !sent;
  if(!active) return null;
  if(!test) return <>
    <button onClick={()=>{
      setTest(true);
      setShooting(canShoot);
    }}>実機テストを開く</button>
    <LogUp key={view} teams={teams} practice={practice} running={running}/>
  </>;

  const roundName=(index:number)=>`${(14+index)%24}時回`;
  return <section className="live-log-up">
    <h2>LOG UP 実機テスト</h2>
    <p>実際のカメラと位置情報を使います。テスト投稿はこの試合中だけ端末内に保持します。</p>
    <div className="actions-row">
      <label>受付回 <select value={round} onChange={e=>{select(Number(e.target.value));setShooting(false);}}>
        {Array.from({length:current+1},(_,i)=><option key={i} value={i}>{roundName(i)}</option>)}
      </select></label>
      <button disabled={shooting || current>=23} onClick={()=>{
        advance(current+1);
        select(current+1);
      }}>次の時間回へ</button>
    </div>
    {shooting && canShoot ? <LogUpCamera key={view} local close={()=>setShooting(false)} submit={async (photos,location)=>{
      setPosts(existing=>existing.some(post=>post.round===round && post.team===view)?existing:[
        ...existing,{round,team:view,photos:photos.map(photo=>"data:image/jpeg;base64,"+photo),location},
      ]);
      setShooting(false);
    }}/> : <>
      {canShoot && <button className="call" onClick={()=>setShooting(true)}>撮影する</button>}
      {view>=0 && !running && <p>試合の進行中に撮影できます。開始または再開してください。</p>}
      {view<0 && <p>チーム視点に切り替えると撮影できます。</p>}
      {view>=0 && sent && <p>この回は投稿済みです。</p>}
      <h3>{roundName(round)}の投稿</h3>
      {visible.length===0 && <p>この回の投稿はまだありません。</p>}
      {visible.map(post=><article key={post.team}>
        <h4>{teams[post.team]?.name ?? "チーム"}</h4>
        <PhotoPair photos={post.photos}/>
        {post.location?<TestLocation location={post.location}/>:<p>保存した撮影地点はありません。</p>}
      </article>)}
      <button onClick={()=>{setShooting(false);setTest(false);}}>見本画像の練習に戻る</button>
    </>}
  </section>;
}
