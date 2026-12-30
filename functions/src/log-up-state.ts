import type {Game} from "./game";

export const hourMs=3600000;
export const hourOf=(now:number)=>Math.floor((now+hourMs/2)/hourMs);
export const roundId=(hour:number)=>String(hour).padStart(8,"0");
type Award={postedAt:number;late:boolean;rescuedAt?:number};
type Round={openedAt:number;closesAt:number;required?:number[];posts:Record<number,Award>};
export type Rules={
  normal:number;late:number;rescue:number;
  missingMinutes:number;minimum:number|number[];afterMinutes:number;mesh:number;missingMesh:number;
};
export type Ledger={rounds:Record<string,Round>;rules:Rules;missions:Record<number,number>};
type Side={hunter:boolean};
export type Plan={published:Side[];game?:Game;log?:Ledger;autoAt?:number};

export function rules(value:Partial<Rules>={}):Rules {
  const number=(v:unknown,max=100000)=>typeof v==="number" && Number.isSafeInteger(v) && v>=0 && v<=max?v:0;
  const targets=value.minimum??[100,200,300,500,600,800,1000];
  const minimum=Array.isArray(targets)?targets.slice(0,24).map(v=>number(v)):number(targets);
  return {
    normal:number(value.normal??50),late:number(value.late??20),rescue:number(value.rescue??50),
    missingMinutes:number(value.missingMinutes??10,1440),minimum,
    afterMinutes:number(value.afterMinutes??60,1440),
    mesh:value.mesh===50 || value.mesh===500 || value.mesh===1000?value.mesh:100,
    missingMesh:value.missingMesh===undefined || value.missingMesh===0?0:value.missingMesh===1000?1000:500,
  };
}

// 最初の対象窓が既に始まっていれば、残りの範囲からのみ抽選する。
export function schedule(now:number,random=Math.random){
  let hour=hourOf(now);
  if(now>hour*hourMs+600000)hour++;
  const start=Math.max(now,hour*hourMs-600000);
  // 15秒周期の確認と通信時間の余裕を残す。
  const latest=Math.max(start,hour*hourMs+570000);
  return start+Math.floor(random()*(latest-start+1));
}

export function due(plan:Plan,now:number){
  const {game,autoAt}=plan;
  return !!game && !game.end && game.runningSince!==null && now<game.runningSince+game.remaining &&
    autoAt!==undefined && now>=autoAt;
}

// 捕獲・終了の書き込み前にも呼び、締切後の陣営変更で判定が変わらないようにする。
export function settle(plan:Plan,now:number,finish=false){
  const {game,log}=plan;
  if(!game || !log)return;
  const end=game.runningSince===null?Infinity:game.runningSince+game.remaining;
  for(const round of Object.values(log.rounds)){
    if(round.required)continue;
    if(now>=round.closesAt && round.closesAt<=end)
      round.required=plan.published.flatMap((s,i)=>s.hunter || game.caught.includes(i)?[]:[i]);
    else if(finish || now>=end)round.required=[];
  }
}

export function points(round:Round,i:number,rule:Rules){
  const post=round.posts[i];
  if(!post || !round.required?.includes(i))return 0;
  return post.rescuedAt!==undefined?rule.rescue:post.late?rule.late:rule.normal;
}

export function status(plan:Plan,i:number,now:number){
  const {game,log}=plan;
  if(!game || !log)return {logPoints:0};
  const rule=log.rules;
  let logPoints=0,until=0;
  for(const round of Object.values(log.rounds)){
    logPoints+=points(round,i,rule);
    const post=round.posts[i];
    if(round.required?.includes(i) && (!post || (post.late && !post.rescuedAt)))
      until=Math.max(until,round.closesAt+rule.missingMinutes*60000);
  }
  if(game.end || game.runningSince===null || now>=game.runningSince+game.remaining ||
    plan.published[i].hunter || game.caught.includes(i))return {logPoints};
  const elapsed=game.duration-game.remaining+Math.max(0,now-game.runningSince);
  const step=Math.floor((elapsed-rule.afterMinutes*60000)/hourMs);
  const targets=rule.minimum;
  const minimum=Array.isArray(targets)?targets[Math.min(step,targets.length-1)]??0:targets;
  const low=step>=0 && logPoints+(log.missions[i]??0)<minimum;
  const mesh=until>now?Math.min(rule.missingMesh,low?rule.mesh:Infinity):rule.mesh;
  return {logPoints,...(low || until>now?{penalty:{mesh,until:until>now?until:0,minimum:low?minimum:0}}:{})};
}
