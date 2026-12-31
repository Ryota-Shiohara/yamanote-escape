import {buildTimetable} from '../../scripts/build-timetable.mjs';

export async function updateTimetable(seed,save,fetchData=fetch,now=Date.now()){
  const data=await buildTimetable(seed,fetchData,now);
  await save(JSON.stringify(data));
}
