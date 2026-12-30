import test from "node:test";
import assert from "node:assert/strict";
import {standings} from "../src/standings.ts";

test("LOG UP とミッションを合算し、達成件数はミッションだけを数える",()=>{
  const teams=[{logPoints:50},{logPoints:20}];
  const result=standings(teams,undefined,[{teamIndex:1,points:40}]);
  assert.deepEqual(result.map(t=>[t.rank,t.points,t.count]),[[2,50,0],[1,60,1]]);
});

test("承認分だけで同点順位を計算し、鬼と捕獲済みの組は順位対象外",()=>{
  const teams=["海","山","空","川","鬼"].map((name,i)=>({name,hunter:i>=3,mine:i===1}));
  const profiles=teams.map((t,i)=>({...t,initialHunter:i===4,members:[],photo:null,
    captured:i===3?{points:80,count:1}:undefined}));
  const result=standings(teams,profiles,[
    {teamIndex:0,points:50},{teamIndex:0,points:50},{teamIndex:1,points:100},
    {teamIndex:2,points:200,pending:true},{teamIndex:3,points:300}
  ]);
  assert.deepEqual(result.map(t=>t.rank),[1,1,3,0,0]);
  assert.deepEqual(result.map(t=>t.count),[2,1,0,1,0]);
  assert.deepEqual(result.map(t=>t.points),[100,100,0,80,0]);
  assert.equal(result[0].total,3);
});
