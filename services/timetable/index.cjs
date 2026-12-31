const {onRequest}=require('firebase-functions/v2/https');
const {initializeApp}=require('firebase-admin/app');
const {getStorage}=require('firebase-admin/storage');
const {readFile}=require('node:fs/promises');
const path=require('node:path');

initializeApp();
exports.timetableUpdate=onRequest({region:'asia-northeast1',timeoutSeconds:300,memory:'512MiB',maxInstances:1,concurrency:1,invoker:'private'},async(req,res)=>{
  if(req.method!=='POST') {res.set('Allow','POST').status(405).end();return;}
  try {
    const {updateTimetable}=await import('./services/timetable/update.mjs');
    const seed=JSON.parse(await readFile(path.join(__dirname,'apps/web/public/data/rail-timetable.json'),'utf8'));
    // 全データの検証後に単一オブジェクトを上書きする。失敗時は前回の配布を残す。
    await updateTimetable(seed,body=>getStorage().bucket('yamanote-escape-timetable').file('rail-timetable.json').save(body,{
      resumable:false,contentType:'application/json',metadata:{cacheControl:'public, max-age=3600'}
    }));
    res.status(200).send('更新しました');
  } catch(error) {
    console.error('時刻データの更新に失敗',error);
    res.status(500).send('更新に失敗しました');
  }
});
