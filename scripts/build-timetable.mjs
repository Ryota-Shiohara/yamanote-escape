import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {convertTimetables,makeCalendar} from '../apps/web/src/timetableConvert.ts';

const seed=JSON.parse(await readFile('apps/web/public/data/rail-timetable.json','utf8'));
const base='https://raw.githubusercontent.com/nagix/mini-tokyo-3d/master/data/train-timetables/';
async function json(url,limit){
  const response=await fetch(url,{signal:AbortSignal.timeout(30000)});
  if(!response.ok) throw new Error(`取得失敗: ${response.status} ${url}`);
  const text=await response.text();
  if(text.length>limit) throw new Error('時刻データのサイズが上限を超えています');
  return JSON.parse(text);
}
const now=Date.now();
const holidays=await json('https://holidays-jp.github.io/api/v1/date.json',1_000_000);
const feeds={};
const routes=Object.values(seed.sourceRoutes);
for(let i=0;i<routes.length;i+=4){
  await Promise.all(routes.slice(i,i+4).map(async route=>{
    const file=route.replaceAll('-','').replace('.','-').toLowerCase()+'.json';
    feeds[route]=await json(base+file,12_000_000);
  }));
}
const timetable={...convertTimetables(seed,feeds,now),...makeCalendar(holidays,now)};
await mkdir('timetable-site',{recursive:true});
await writeFile('timetable-site/rail-timetable.json',JSON.stringify(timetable));
await copyFile('apps/web/public/data/LICENSE-timetable.txt','timetable-site/LICENSE-timetable.txt');
await writeFile('timetable-site/index.html','<!doctype html><html lang="ja"><meta charset="utf-8"><title>時刻データ</title><p>ゲーム向けの参考時刻データです。</p></html>');
