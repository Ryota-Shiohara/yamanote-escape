import {randomBytes} from "node:crypto";
import {current} from "../lib/game.js";
import {enqueue,progress} from "../lib/notices.js";

export function prepare(state,plan,enabled,now){
  if(!plan.game)return;
  const game=current(plan.game,now);
  const history=game.history??[];
  const previous=state.history??[];
  let overlap=Math.min(previous.length,history.length);
  while(overlap && JSON.stringify(previous.slice(-overlap))!==JSON.stringify(history.slice(0,overlap)))overlap--;
  const events=history.slice(overlap);
  const d={kinds:enabled,messages:[],remaining:state.remaining??game.duration};
  enqueue(d,events,plan.published.map((_,i)=>({name:"TEAM "+state.numbers["team_"+plan.published[i].id]})),plan.captures);
  progress(d,game,events,plan.published.length,now);
  state.history=history;
  state.remaining=game.remaining;
  state.queue??=[];
  for(const m of d.messages){
    const text=m.text.replace(/^【テスト】/,"");
    state.queue.push({key:m.key,text,room:text.startsWith("終了時点")?"result":"feed",deadline:m.deadline??0,...(m.capture?{capture:m.capture}:{})});
  }
  state.queue=state.queue.filter(m=>!m.deadline||(m.deadline>now&&!game.end&&game.runningSince!==null&&(m.room!=="logup"||enabled.includes("logup"))&&(m.room!=="feed"||enabled.includes("timeLeft")))).slice(-40);
}

export async function logUp(rounds,state,now){
  const round=(await rounds.read()).docs[0];
  if(round && round.get("closesAt")>now && state.logRound!==round.id){
    state.logRound=round.id;
    state.queue.push({key:randomBytes(12).toString("hex"),text:"LOG UP の受付が始まりました。",room:"logup",deadline:round.get("closesAt")});
  }
}
