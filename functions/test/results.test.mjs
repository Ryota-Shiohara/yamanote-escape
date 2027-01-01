import test from "node:test";
import assert from "node:assert/strict";
import {summarize,track,encounters} from "../lib/results.js";
import {rules} from "../lib/log-up-state.js";
import {prepare} from "../scripts/bot-events.mjs";
function fixture(end="time",caught=[],flags={}){
 const published=["鬼","青","白","緑"].map((name,i)=>({id:String(i),hunter:!i,name,members:["p"+i]}));
 const game={duration:600000,remaining:0,end,runningSince:null,caught};
 const log={rules:rules(),missions:{1:100,2:150,3:150},rounds:{a:{openedAt:0,closesAt:100,required:[1,2,3],posts:{1:{postedAt:50,late:false}}}}};
 return summarize({published,started:0,game,log},[{at:0,t:0,kind:"start"},...caught.map((team,i)=>({kind:"capture",at:120000+i,t:120000+i,team,by:i?caught[0]:0})),{kind:end==='manual'?'finish':end,at:600000,t:600000}],{},{},flags);
}
test("同点時はミッション優先、なお同点なら同順位",()=>{
 const s=fixture();
 assert.deepEqual(s.teams.map(t=>t.rank),[0,3,1,1]);
 assert.equal(s.awards.filter(a=>a.title==="MISSION MASTER").length,2);
 assert(!s.awards.some(a=>a.title==="LONG RUNNER"));
});
test("単独逃げ切り、全組捕獲、転換後の捕獲、手動終了、離脱、失格",()=>{
 assert.deepEqual(fixture("time",[2,3]).teams.map(t=>t.rank),[0,1,3,2]);
 const all=fixture("all",[1,2,3]);
 assert.equal(all.victory,"鬼陣営の勝利");
 assert.equal(all.teams[3].rank,1);
 assert(all.awards.some(a=>a.title==="SECOND WIND"));
 assert(fixture("manual").teams.every(t=>!t.rank));
 assert.equal(fixture("time",[],{1:"DNF",2:"DQ"}).teams[3].rank,1);
 assert.equal(fixture("time",[1,2],{3:"DNF"}).victory,"記録のみ");
});
test("測位異常、停止区間、乗換駅、役割境界、接近の統合",()=>{
 const fixes=Array.from({length:6},(_,i)=>({t:i*30000,x:139.759773,y:35.665386,a:10,segment:1}));
 const stats=track([...fixes,{...fixes[0],x:140,t:2000},{...fixes[1],a:150,t:45000}],180000,30000);
 assert.equal(stats.metres,0);assert.equal(stats.stations.length,1);assert.equal(stats.path.length,6);
 const jump={...fixes[1],x:139.761};
 assert.equal(track([fixes[0],{...jump,segment:2}],60000,15000).metres,0);
 const movement=track([fixes[0],jump],60000,15000);
 assert(Math.abs(movement.metres-2*movement.escape)<=1);
 const players=[{team:0,name:"A"},{team:1,name:"B"}];
 assert.equal(encounters([fixes,fixes],players,[0,90000]).length,1);
 assert.equal(encounters([fixes,fixes],players,[0,0]).length,0);
});
test("発表前はDiscordに勝敗を送らず、公開版ごとに一度だけ通知",()=>{
 const state={numbers:{}},plan={archive:true,published:[],game:{end:"all",caught:[],runningSince:null,history:[{kind:"all",elapsed:1}]}};
 const run=()=>prepare(state,plan,["end","result"],1);
 run();assert.deepEqual(state.queue.map(m=>m.text),["ゲーム終了"]);
 plan.release={version:1,victory:"鬼陣営の勝利"};run();run();
 assert.equal(state.queue.filter(m=>m.room==="result").length,1);
});
