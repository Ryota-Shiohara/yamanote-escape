import test from "node:test";
import assert from "node:assert/strict";
import {findTimedJourney} from "../src/timedJourney.ts";

const now=Date.parse("2026-12-30T00:00:00Z");
const calendar=[{service_id:"weekday",start_date:"20261201",end_date:"20270131",wednesday:"1"}];
const data={generatedAt:"2026-12-30T00:00:00Z",stations:["架空A","架空B","架空C"],calendar,exceptions:[],connections:[
  [36000,36600,0,1,"甲線",1,"weekday",0,1],
  [36660,37200,1,2,"甲線",1,"weekday",1,2],
  [36840,37080,1,2,"乙線",2,"weekday",0,1],
  [37080,37380,1,2,"乙線",3,"weekday",0,1],
]};
test("同じ列車に乗り続け、乗換には5分を確保する",()=>{
  const result=findTimedJourney(data,"架空A","架空C","2026-12-30","09:59",now);
  assert.deepEqual(result?.map(l=>[l.line,l.departure,l.arrival]),[["甲線",36000,37200]]);
  assert.equal(findTimedJourney(data,"架空A","架空C","2026-12-30","10:01",now),null);
});
test("休日例外とデータ期限を確認し、不明な場合に案内しない",()=>{
  const holiday={...data,exceptions:[{service_id:"weekday",date:"20261230",exception_type:"2"}]};
  assert.equal(findTimedJourney(holiday,"架空A","架空C","2026-12-30","09:59",now),null);
  assert.ok(findTimedJourney(data,"架空A","架空C","2026-12-30","09:59",now+13*86400000));
  assert.equal(findTimedJourney(data,"架空A","架空C","2026-12-30","09:59",now+15*86400000),null);
  assert.equal(findTimedJourney(data,"架空A","架空C","2027-01-20","09:59",now),null);
});
test("日付をまたぐ便を検索し、未接続の列車を継続乗車としない",()=>{
  const night={...data,connections:[
    [23*3600+58*60,24*3600+2*60,0,1,"甲線",4,"weekday",0,1],
    [24*3600+3*60,24*3600+7*60,1,2,"甲線",4,"weekday",1,2],
  ]};
  assert.deepEqual(findTimedJourney(night,"架空A","架空C","2026-12-30","23:50",now)?.[0].arrival,24*3600+7*60);
  const broken={...night,connections:[night.connections[0],[24*3600+1*60,24*3600+7*60,1,2,"甲線",4,"weekday",1,2]]};
  assert.equal(findTimedJourney(broken,"架空A","架空C","2026-12-30","23:50",now),null);
});
