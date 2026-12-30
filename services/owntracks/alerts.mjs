// 本番専用。秒単位。受信時に次回判定期限を測位と一緒に保存する。
const stale = 180, grace = 120;
export const gpsEnabled = mode => mode === "gps" || mode === "both";
export const pairEnabled = mode => mode === "pair" || mode === "both";

export function deadlines(mode, fix, since, otherSince, from) {
  const gpsAt = gpsEnabled(mode) ? fix.measuredAt + stale + 1 : null;
  const pairAt = pairEnabled(mode) && since >= from && otherSince >= from
    ? Math.max(since, otherSince) + grace : null;
  return {
    gpsAt, pairAt,
    alertAt: gpsAt && pairAt ? Math.min(gpsAt, pairAt) : gpsAt ?? pairAt,
  };
}

// 期限経過だけでは異常と断定しない。開始・再開・捕獲・設定変更と同意撤回を同じスナップショットで照合する。
// 位置、端末の認証情報、電池、精度は取得しない。
const fields = ["owner","active","consent","share","round","liveEvent","format","fine","end","start",
  "gpsAt","pairAt","separatedSince","partnerId","latest.measuredAt"];
function valid(row, uid, event, now) {
  return row?.owner===uid && row.liveEvent===true && row.round===event.id &&
    row.active===true && row.consent===true && row.share===true && row.format==="mesh" && row.fine===500 &&
    row.start<=now && row.end>now;
}

export async function inspectDeadlines(event, mode, nowMs) {
  if (!gpsEnabled(mode) && !pairEnabled(mode)) return [];
  const now=Math.floor(nowMs/1000);
  const devices=event.collection("owntracksTrials");
  const setup=event.collection("setup");
  const query=devices.where("alertAt",">=",1).where("alertAt","<=",now).select(...fields);
  return event.firestore.runTransaction(async tx=>{
    const due=await tx.get(query);
    if(due.empty)return [];
    const [teams,registry]=await tx.getAll(setup.doc("teams"),setup.doc("liveGps"));
    const game=teams.get("game");
    if(!game || game.end || game.runningSince===null || nowMs>=game.runningSince+game.remaining ||
        registry.get("detectionMode")!==mode)return [];
    const from=Math.ceil(Math.max(teams.get("activeFrom"),registry.get("monitorFrom")??0)/1000);
    if(!Number.isSafeInteger(from)||now<from)return [];
    const ids=registry.get("devices")??{};
    const sides=teams.get("published")??[];
    const rows=new Map(due.docs.map(doc=>[doc.id,doc.data()]));
    const result=new Map();
    for(const doc of due.docs){
      const row=rows.get(doc.id),uid=row.owner;
      const index=sides.findIndex(t=>t.members.includes(uid));
      if(index<0||ids[uid]!==doc.id||!valid(row,uid,event,now))continue;
      const side=sides[index];
      if(gpsEnabled(mode)&&row.gpsAt>0&&now>=Math.max(row.gpsAt,from+stale+1)){
        result.set(uid,{uid,kind:"gps",since:Math.max(row.gpsAt,from+stale+1)});
        continue;
      }
      if(!pairEnabled(mode)||side.hunter||game.caught.includes(index)||!row.pairAt||row.pairAt>now)continue;
      const other=side.members.find(id=>id!==uid),key=ids[other];
      if(!key||row.partnerId!==key)continue;
      if(!rows.has(key)){
        const [peer]=await tx.getAll(devices.doc(key),{fieldMask:fields});
        rows.set(key,peer.data());
      }
      const peer=rows.get(key);
      if(!valid(peer,other,event,now)||peer.partnerId!==doc.id)continue;
      if(![row,peer].every(r=>r.separatedSince>=from && r.latest?.measuredAt>=from &&
          now-r.latest.measuredAt<=stale))continue;
      const since=Math.max(row.separatedSince,peer.separatedSince);
      if(now-since<grace)continue;
      for(const member of side.members)result.set(member,{uid:member,kind:"pair",since});
    }
    return [...result.values()];
  },{readOnly:true});
}

// 継続中の同じ異常は再通知せず、復帰後の再発は別の事象として扱う。
export async function detect(event,mode,now,previous,notify){
  const active={};
  for(const alarm of await inspectDeadlines(event,mode,now)){
    const key=alarm.kind==="gps"?"gps":"pair-"+alarm.since;
    if(previous?.[alarm.uid]!==key)await notify(alarm.uid,alarm.kind,key);
    active[alarm.uid]=key;
  }
  return active;
}
