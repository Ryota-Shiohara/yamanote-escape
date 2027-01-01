import { collection, connect, credentials, deviceCredentials, nowSeconds } from "./session.js";
import { deadlines, pairEnabled } from "./alerts.mjs";
import { receive } from "./receive.ts";

const db = connect();

export async function ingest(db, auth, body, arrival, clock = nowSeconds, game = false) {
  const event=db.collection("events").doc("ye-001");
  const ref = (game ? event : db).collection(collection).doc(auth.id);
  return db.runTransaction(async tx => {
    const trial = (await tx.get(ref)).data();
    if (!trial || !auth.matches(trial.hash)) return 401;
    const now = clock();
    if (trial.consent !== true || trial.active !== true ||
        !Number.isSafeInteger(trial.start) || !Number.isSafeInteger(trial.end) ||
        arrival < trial.start || now >= trial.end || arrival >= trial.end) return 403;

    let replay;
    let sharing=false,partnerId,mode,otherSince,monitorFrom=0;
    // デモ専用の発行記録だけを試合外で受け付け、公開用スロットは作らない。
    if (game && trial.demoGps===true) {
      if (trial.roomId || trial.share || trial.end-trial.start>7200) return 403;
    } else if (game) {
      let room;
      if(trial.liveEvent===true){
        if(trial.roomId || trial.round!==event.id || trial.share!==true || trial.format!=="mesh" || trial.fine!==500)return 403;
        const setup=event.collection("setup");
        const [plan,registry]=await tx.getAll(setup.doc("teams"),setup.doc("liveGps"));
        if(!plan.get("game"))return 403;
        mode=registry.get("detectionMode")??"off";
        monitorFrom=Math.ceil((registry.get("monitorFrom")??0)/1000);
        room={...plan.data(),devices:registry.get("devices"),gps:true,share:true,round:event.id,format:"mesh",fine:500};
      }else{
        if (!/^[a-f0-9]{32}$/.test(trial.roomId)) return 403;
        room=(await tx.get(event.collection("testGames").doc(trial.roomId))).data();
      }
      if (!room?.gps || !trial.round || room.round!==trial.round || room.devices?.[trial.owner]!==auth.id ||
          !room.published?.some(team=>team.members.includes(trial.owner))) return 403;
      sharing=room.share===true;
      if (sharing && (trial.share!==true || (trial.format??"mesh")!==(room.format??"mesh") || (trial.fine??500)!==(room.fine??500))) return 403;
      const g=room.game;
      if (sharing && (!trial.liveEvent || pairEnabled(mode))) {
        const index=room.published.findIndex(t=>t.members.includes(trial.owner));
        const team=room.published[index];
        if (!team.hunter && !g?.caught?.includes(index)) {
          const other=team.members.find(uid=>uid!==trial.owner);
          if (other) partnerId=room.devices[other];
        }
      }
      const from=g ? room.activeFrom : room.scheduled;
      const until=g ? g.runningSince+g.remaining : from+room.minutes*60000;
      if (g && (g.end || g.runningSince===null) || !Number.isSafeInteger(from) || !Number.isSafeInteger(until) ||
          arrival*1000<from || Math.max(arrival,now)*1000>=until) return 403;
      // 停止中に測位され、再開後に再送された点も破棄する。
      trial.start=Math.max(trial.start,Math.ceil(from/1000));
      if(trial.liveEvent && trial.archiveConsent && room.archive && g?.runningSince!=null) replay={segment:from,offset:g.duration-g.remaining-g.runningSince};
    }
    const previous = trial.latest;
    const outcome = receive(body, trial, arrival, previous?.measuredAt);
    if (outcome.result === "invalid") return 400;
    if (outcome.result !== "accepted") return 200;
    const fix = outcome.fix;
    const received = Math.max(arrival, trial.lastReceived ?? arrival);
    // 端末の測位間隔と公開間隔を分離。各間隔につき最新の公開候補だけを残す。
    const slots={};
    let separatedSince=null;
    const sinceFrom=Math.max(trial.start,monitorFrom);
    if (partnerId) {
      const partner=(await tx.get(event.collection(collection).doc(partnerId))).data();
      const p=partner?.latest;
      // 東京付近での距離の目安。精度円が重なる場合や古い測位で補正しない。
      if (partner?.active && partner.consent && partner.share && partner.round===trial.round && partner.end>now &&
          p && p.measuredAt>=sinceFrom && fix.measuredAt>=sinceFrom && now-Math.min(p.measuredAt,fix.measuredAt)<=180 &&
          Math.hypot((fix.longitude-p.longitude)*90400,(fix.latitude-p.latitude)*111000)>250+fix.accuracy+p.accuracy) {
        separatedSince=trial.partnerId===partnerId && trial.separatedSince>=sinceFrom &&
          now-previous?.measuredAt<=180 ? trial.separatedSince : now;
        if(partner.partnerId===auth.id)otherSince=partner.separatedSince;
      }
    }
    if (sharing) {
      for (const interval of [10,15,30,45,60,120]) {
        const prev=trial.slots?.[interval];
        slots[interval]=!prev || prev.measuredAt<trial.start || arrival-prev.receivedAt>=interval ? fix : prev;
      }
    }
    if(replay && fix.accuracy!=null){
      const t=fix.measuredAt*1000+replay.offset;
      const chunk=event.collection('positionHistory').doc(trial.owner+'_'+Math.floor(t/600000));
      tx.set(chunk,{owner:trial.owner,points:{[Math.floor(t/30000)]:{t,x:fix.longitude,y:fix.latitude,a:fix.accuracy,segment:replay.segment}}},{merge:true});
    }
    tx.update(ref, {
      ...(sharing?{slots,separatedSince,partnerId:partnerId??null}:{}),
      ...(trial.liveEvent?deadlines(mode,fix,separatedSince,otherSince,sinceFrom):{}),
      latest: fix,
      count: trial.count + 1,
      firstBattery: trial.firstBattery ?? fix.battery ?? null,
      lastReceived: received,
      maxGap: Math.max(trial.maxGap, received - (trial.lastReceived ?? received)),
      maxDelay: Math.max(trial.maxDelay, arrival - fix.measuredAt),
    });
    return 200;
  });
}

// Traccar Client SDK のフォーム値だけを共通の受信判定に渡す。
function decimal(value) {
  return typeof value === "string" && /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(value)
    ? Number(value) : NaN;
}

export function traccar(body) {
  const { id, lat, lon, timestamp, accuracy, batt } = body ?? {};
  const parts = typeof id === "string" ? id.split(".") : [];
  const auth = parts.length === 2 ? deviceCredentials(parts[0], parts[1]) : undefined;
  const point = {
    _type: "location", lat: decimal(lat), lon: decimal(lon), tst: decimal(timestamp),
    acc: accuracy === undefined ? undefined : decimal(accuracy),
    batt: batt === undefined ? undefined : decimal(batt),
  };
  return { auth, point };
}

export async function owntracks(req, res) {
  res.set("Cache-Control", "no-store");
  if (req.method !== "POST") return res.set("Allow", "POST").status(405).end();
  const form = req.path === "/game/traccar";
  if ((!form && !["/","/game"].includes(req.path)) || req.originalUrl.includes("?")) return res.status(404).end();
  if (req.rawBody?.length > 16384) return res.status(413).end();
  if (form && !req.is("application/x-www-form-urlencoded")) return res.status(415).end();
  const {auth, point} = form ? traccar(req.body) : {auth: credentials(req.get("authorization")), point: req.body};
  if (!auth) {
    if (!form) res.set("WWW-Authenticate", 'Basic realm="OwnTracks"');
    return res.status(401).end();
  }
  if (!form && !req.is("application/json")) return res.status(415).end();
  try {
    const status = await ingest(db, auth, point, nowSeconds(), nowSeconds, form || req.path==="/game");
    if (!form && status === 401) res.set("WWW-Authenticate", 'Basic realm="OwnTracks"');
    return res.status(status).json([]);
  } catch {
    // 例外には本文や識別子が含まれる可能性がある。
    return res.set("Retry-After", "30").status(503).json([]);
  }
}
