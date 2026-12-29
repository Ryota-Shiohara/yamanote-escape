import {visits} from "./missions";
// 本番と同じ判定を仮想時計で実行する。端末時刻や実際の参加者は保存しない。
import { advance, current, type Game, type GameEvent } from "./game";

export const scenarios = {
  waiting: "開始前", start: "開始直後", middle: "中盤", last: "最後の逃走チーム",
  close: "捕獲直前", minute: "残り1分", result: "リザルト",
};
export type Scenario = keyof typeof scenarios;
export const speeds = [1, 5, 10, 60];
export const stations = "東京 有楽町 新橋 浜松町 田町 高輪ゲートウェイ 品川 大崎 五反田 目黒 恵比寿 渋谷 原宿 代々木 新宿 新大久保 高田馬場 目白 池袋 大塚 巣鴨 駒込 田端 西日暮里 日暮里 鶯谷 上野 御徒町 秋葉原 神田".split(" ");
// デモ専用の約10m格子。共有文書には端末の測位データを持ち込まない。
export type Cells=(number|null)[];
export function cell([lng,lat]:number[]){
  const x=Math.round((lng-139.67)*10000), y=Math.round((lat-35.59)*10000);
  if(!int(x,1401)||!int(y,1701)) return null;
  return y*1401+x;
}
export function demoPoint(s:Snapshot,i:number):[number,number]|undefined {
  const id=s.cells?.[i];
  if(id==null) return;
  const angle=(s.positions[i]-s.starts[i])*Math.PI; // 山手線2駅分で1周
  return [139.67+(id%1401)/10000+.002*Math.sin(angle),
    35.59+Math.floor(id/1401)/10000+.0015*(1-Math.cos(angle))];
}
export type Setup = { startCells?:Cells; name: string; minutes: number; hunter: number; starts: number[]; scenario: Scenario };
export type Activity = { team: number; elapsed: number; kind: "photo" | typeof visits[number]["kind"] | "park" | "station" };
export type Snapshot = Setup & { cells?:Cells; activity?: Activity[]; game: Game | null; positions: number[]; speed: number; auto: boolean };
export type Saved = { id: string; revision: number; updated: number; snapshot: Snapshot };
export const teamName = (i:number) => "TEAM " + String(i+1).padStart(2,"0");
function sides(s: Setup) {
  return s.starts.map((_,i)=>({ name:teamName(i), members:[], hunter:s.hunter===i }));
}
export const hunter = (s: Snapshot, i: number) => i===s.hunter || !!s.game?.caught.includes(i);
export function simulate(s: Snapshot, command: string, target?: number): Snapshot {
  const game = advance(s.game ?? undefined, sides(s), { command, minutes:s.minutes, target }, 0);
  return { ...s, game };
}
export function skip(s: Snapshot, ms: number): Snapshot {
  const g = s.game;
  if (!g || g.runningSince===null || ms<=0) return s;
  const elapsed = Math.min(Math.floor(ms),g.remaining);
  const game = current(g,elapsed);
  if (!game.end) game.runningSince = 0;
  // 駅間を一定速度で移動する簡易モデル。実際の経路・時刻表は使わない。
  const positions = s.auto ? s.positions.map((p,i)=>
    (p + (i%2 ? -1 : 1)*elapsed/(100000+i*11000) % 30 + 30) % 30) : s.positions;
  return {...s, game, positions};
}
export function prepare({name,minutes,starts,hunter,scenario,startCells}: Setup): Snapshot {
  const base = {name,minutes,starts,hunter,scenario,...(startCells?{startCells,cells:[...startCells]}:{}),positions:[...starts],speed:1,auto:true,game:null};
  if (scenario==="waiting") return base;
  let s = simulate(base,"start");
  const others = starts.map((_,i)=>i).filter(i=>i!==hunter);
  if (scenario==="close") {
    const other=others[0];
    if(s.cells) s.cells[other]=s.cells[hunter];
    s.positions[other]=((s.cells?.[hunter]!=null?starts[other]:starts[hunter])+0.15)%30;
  }
  if (scenario==="middle" || scenario==="last") {
    const count = scenario==="last" ? others.length-1 : Math.max(0,Math.floor(starts.length/2)-1);
    for (const i of others.slice(0,count)) s = simulate(s,"capture",i);
    return skip(s,minutes*(scenario==="last"?50000:30000));
  }
  if (scenario==="minute") return skip(s,(minutes-1)*60000);
  if (scenario==="result") return skip(s,minutes*60000);
  return s;
}

export function complete(s:Snapshot,team:number,kind:Activity["kind"]):Snapshot {
  const g=s.game;
  const entries=s.activity??[];
  if (!g || g.runningSince===null || !int(team,s.starts.length) ||
      (kind!=="photo" && hunter(s,team)) || entries.some(a=>a.kind===kind && (kind.startsWith("visit-") || a.team===team))) return s;
  return {...s,activity:[...entries,{team,kind,elapsed:g.duration-g.remaining}]};
}

export class InvalidDemo extends Error {}
function check(ok: unknown): asserts ok { if (!ok) throw new InvalidDemo(); }
function int(value: number, limit: number) { return Number.isInteger(value) && value>=0 && value<limit; }

// 保存する項目を限定し、外部から任意の文書や位置情報を書き込ませない。
export function parseSnapshot(input: unknown): Snapshot {
  check(input && typeof input==="object");
  const {name,minutes,hunter,scenario,starts,positions,game,speed,auto} = input as Snapshot;
  check(typeof name==="string" && name.trim() && name.length<=48 && !/[\u0000-\u001f\u202a-\u202e]/u.test(name));
  check(int(minutes,1441) && minutes>0 && typeof scenario==="string" && Object.hasOwn(scenarios,scenario));
  check(Array.isArray(starts) && starts.length>=2 && starts.length<=7 && starts.every(p=>int(p,30)));
  const n = starts.length;
  check(int(hunter,n) && speeds.includes(speed) && typeof auto==="boolean");
  check(Array.isArray(positions) && positions.length===n && positions.every(p=>Number.isFinite(p) && p>=0 && p<30));
  const base:Setup & Pick<Snapshot,"positions"|"speed"|"auto"|"cells"> =
    {name:name.trim(),minutes,hunter,scenario,starts,positions,speed,auto};
  for(const key of ["startCells","cells"] as const){
    const grid=(input as Snapshot)[key];
    if(grid===undefined) continue;
    check(Array.isArray(grid) && grid.length===n && grid.every(v=>v===null || int(v,1401*1701)));
    base[key]=grid;
  }
  if (game===null) {
    check(scenario==="waiting");
    return {...base,game:null};
  }
  check(game && typeof game==="object");
  const {caught,duration,remaining,runningSince,end} = game;
  check(Array.isArray(caught) && caught.length<n && new Set(caught).size===caught.length);
  check(caught.every(i=>int(i,n) && i!==hunter));
  check(duration===minutes*60000 && int(remaining,duration+1));
  check(runningSince===null || runningSince===0);
  check(end===undefined || (runningSince===null && ["time","all","manual"].includes(end)));
  check((remaining===0)===(end==="time") && (caught.length===n-1)===(end==="all"));
  const result: Snapshot = {...base,game:{caught,duration,remaining,runningSince,...(end?{end}:{})}};
  const activity=(input as Snapshot).activity;
  if (activity!==undefined) {
    check(Array.isArray(activity) && activity.length<=(3+visits.length)*n);
    result.activity=activity.map(a=>{
      check(a && int(a.team,n) && int(a.elapsed,duration-remaining+1) && ["photo","park","station",...visits.map(v=>v.kind)].includes(a.kind));
      return {team:a.team,elapsed:a.elapsed,kind:a.kind};
    });
    check(new Set(result.activity.map(a=>a.kind.startsWith("visit-")?a.kind:a.team+":"+a.kind)).size===activity.length);
  }
  if (game.history!==undefined) {
    check(Array.isArray(game.history) && game.history.length<=40);
    result.game!.history=game.history.map((e:GameEvent)=>{
      check(e && int(e.elapsed,duration-remaining+1) && ["start","pause","resume","capture","finish","time","all"].includes(e.kind));
      const row:GameEvent={kind:e.kind,elapsed:e.elapsed};
      if (e.kind==="capture") {
        check(typeof e.target==="number" && int(e.target,n));
        row.target=e.target;
      }
      return row;
    });
  }
  return result;
}

// 視点比較専用の仮の駅区分。本番の座標加工や閲覧制御には使用しない。
export function preview(s: Snapshot, view: number, i: number) {
  const exact = view<0 || i===view || (hunter(s,view) && hunter(s,i));
  const p = s.positions[i];
  const point=demoPoint(s,i);
  if(point){
    if(exact) return {position:p,point,coarse:false,area:"指定地点"};
    const step=hunter(s,i) ? .06 : .015;
    const rounded=point.map(v=>Math.round(v/step)*step) as [number,number];
    return {position:p,point:rounded,coarse:true,area:"概略位置"};
  }
  if (exact) return {position:p,coarse:false,area:stations[Math.round(p)%30]+"付近"};
  const size = hunter(s,i) ? 10 : 3;
  const start = Math.floor(p/size)*size;
  return {position:start+(size-1)/2,coarse:true,area:stations[start]+"〜"+stations[start+size-1]};
}
