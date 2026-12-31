import test from "node:test";
import assert from "node:assert/strict";
import {convertTimetables,makeCalendar} from "../src/timetableConvert.ts";

const line={name:"架空線",stations:["架空A","架空B","架空C"]};
const seed={generatedAt:"2026-12-30T00:00:00Z",stations:line.stations,calendar:[],exceptions:[],connections:[],
  stopIds:{a:"架空A",b:"架空B",c:"架空C",x:"範囲外"},sourceRoutes:{"架空線":"demo.line"}};
const train=(id,stops,type="Local")=>({id:`demo.line.${id}.Weekday`,r:"demo.line",y:type,tt:stops.map((s,i)=>({s,d:`10:0${i}`}))});
test("更新時に対象駅間だけを残し、有料列車と範囲外経由を除く",()=>{
  const feeds={"demo.line":[train("forward",["a","b","c"]),train("back",["c","b","a"]),
    train("paid",["a","b","c"],"TokyoMetro.S-TRAIN"),train("outside",["a","x","b"])]};
  const result=convertTimetables(seed,feeds,Date.parse("2026-12-30T00:00:00Z"),[line]);
  assert.equal(result.connections.length,4);
  assert(result.connections.every(c=>c[0]>=36000 && c[0]<36000+180));
  assert.equal(result.retrieved,true);
});
test("更新データに必要な駅間が欠ける場合は古いデータを置き換えない",()=>{
  assert.throws(()=>convertTimetables(seed,{"demo.line":[train("partial",["a","b"])]},Date.now(),[line]),/不足/);
});
test("年をまたぐ祝日を休日ダイヤにし、対象年がない場合は更新しない",()=>{
  const holidays={"2026-01-01":"元日","2026-11-03":"文化の日","2027-01-01":"元日","2027-11-03":"文化の日"};
  const result=makeCalendar(holidays,Date.parse("2026-12-30T00:00:00Z"));
  assert.equal(result.calendar[0].end_date,"20270114");
  assert(result.exceptions.some(e=>e.date==="20270101" && e.service_id==="Weekday" && e.exception_type==="2"));
  assert(result.exceptions.some(e=>e.date==="20270101" && e.service_id==="SaturdayHoliday" && e.exception_type==="1"));
  assert.throws(()=>makeCalendar({"2026-01-01":"元日"},Date.parse("2026-12-30T00:00:00Z")),/祝日/);
});
