import {Conflict,InvalidGame,type Game} from "./game";
import {nearestStation} from "./field";

export type ScanInput={code?:unknown;scannedAt?:unknown;latitude?:unknown;longitude?:unknown};
export type CaptureDetail={scannedAt:number;place:string};
type Plan={
  game?:Game;activeFrom?:number;codes?:string[];
  published:{hunter:boolean;members:string[]}[];
};

// 読取時刻は通知用。進行と締切の判定は advance がサーバー時刻で行う。
export function scanCapture(plan:Plan,uid:string,input:ScanInput,now:number){
  const {code,scannedAt,latitude,longitude}=input;
  const {game,published}=plan;
  if(!game || game.end || game.runningSince===null)throw new Conflict();
  const hunter=published.findIndex(t=>t.members.includes(uid));
  const target=typeof code==="string" ? plan.codes?.indexOf(code)??-1 : -1;
  if(hunter<0 || !(published[hunter].hunter || game.caught.includes(hunter)) ||
    target<0 || !published[target] || published[target].hunter || game.caught.includes(target))
    throw new InvalidGame();
  if(typeof scannedAt!=="number" || !Number.isSafeInteger(scannedAt) ||
    scannedAt<(plan.activeFrom??game.runningSince)-5000 || scannedAt>now+5000)throw new InvalidGame();
  let place="場所不明";
  if(typeof latitude==="number" && Math.abs(latitude)<=90 &&
     typeof longitude==="number" && Math.abs(longitude)<=180){
    const station=nearestStation({latitude,longitude});
    place=station+"駅周辺\n緯度 "+latitude.toFixed(6)+"　経度 "+longitude.toFixed(6);
  }
  return {target,detail:{scannedAt,place}};
}
