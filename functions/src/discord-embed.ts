// イベントの定型文をDiscordの埋め込み表示へ変換する。
// 旧バージョンの送信待ちにも対応し、未知の本文は通常のテキストで送る。
export function eventMessage(text:string,simulation=false,capture?:import("./capture").CaptureDetail) {
  const colors={start:0x1555dd,pause:0xe29a18,capture:0xe45735,correct:0x6f61ba,time:0xe29a18,end:0x34435e,result:0x12865c,logup:0x167e98};
  let title="",color=colors.start,description=text;
  if(text==="ゲームを開始しました。"||text==="ゲーム開始") title="ゲーム開始";
  else if(text==="一時停止しました。安全な場所で待機してください。"||text==="一時停止"){title="一時停止";color=colors.pause;}
  else if(text==="ゲームを再開しました。"||text==="再開")title="ゲーム再開";
  else if(/^(?:TEAM \d{1,2}　鬼に転換しました。|TEAM 0[1-7] 捕獲・鬼に転換)$/.test(text)){
    const team=/^(TEAM \d{1,2})/.exec(text)![1];
    title="🚨 捕獲発生 🚨";color=0xf12d32;
    description="**"+team+" が捕獲されました！**\n鬼に転換します。";
  }
  else if(/^(?:TEAM \d{1,2}　捕獲を訂正しました。|TEAM 0[1-7] 捕獲訂正)$/.test(text)){title="捕獲訂正";color=colors.correct;}
  else if(/^(?:残り約(?:10|5|1)分です。|残り(?:10|5|1)分)$/.test(text)){title="残り時間";color=colors.time;}
  else if(["運営がゲームを終了しました。","全組捕獲。鬼陣営の勝利です。","制限時間が終了しました。","ゲーム終了"].includes(text)){title="ゲーム終了";color=colors.end;}
  else if(/^(?:終了時点　逃走 \d+組 ／ 鬼 \d+組|鬼 [1-7]組 ／ 逃走 [0-7]組)$/.test(text)){title="結果発表";color=colors.result;}
  else if(text==="LOG UP の受付が始まりました。"){title="LOG UP 受付開始";color=colors.logup;}
  if(!title)return {content:simulation?"【ひとりシミュレーション】"+text:text};
  if(simulation&&text===title)description="シミュレーションのイベントです。";
  const fields=capture && title==="🚨 捕獲発生 🚨" ? [
    {name:simulation?"捕獲時刻（シミュレーション操作）":"捕獲時刻（QR読取）",value:new Date(capture.scannedAt+9*3600000).toISOString().slice(0,19).replace("T"," ")+" JST"},
    {name:"捕獲場所",value:capture.place},
  ]:undefined;
  return {embeds:[{title,description,color,...(fields?{fields}:{}),...(simulation?{footer:{text:"ひとりシミュレーション"}}:{})}]};
}

// 明示した参加者ロールだけに通知を許可する。その他のロール・ユーザー・全員メンションは無効。
export function eventPayload(text:string,simulation:boolean,participantRole?:string,capture?:import("./capture").CaptureDetail){
  const ping=/^(?:TEAM \d{1,2}　鬼に転換しました。|TEAM 0[1-7] 捕獲・鬼に転換|LOG UP の受付が始まりました。)$/.test(text);
  if(ping && (!participantRole || !/^[1-9]\d{16,19}$/.test(participantRole)))throw new Error("participant_role_missing");
  return {...eventMessage(text,simulation,capture),...(ping?{content:"<@&"+participantRole+">"}:{}),
    allowed_mentions:ping?{parse:[],roles:[participantRole]}:{parse:[]}};
}
