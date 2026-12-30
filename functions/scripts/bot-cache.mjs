import {isDeepStrictEqual} from "node:util";

// 監視に失敗した古い値は使わず、次回購読し直す。定期的に直接読み直して再接続中の遅延を抑える。
export function watch(source,now=Date.now){
  let snapshot,unsub,expires=0,pending,version=0;
  function close(){
    version++;
    unsub?.();
    unsub=undefined;
    snapshot=undefined;
    pending=undefined;
  }
  return {
    close,
    async read(){
      if(!unsub){
        unsub=source.onSnapshot(value=>{
          version++;
          snapshot=value;
          expires=now()+300000;
        },close);
      }
      if(snapshot&&now()<expires)return snapshot;
      if(!pending){
        const start=version;
        pending=source.get().then(value=>{
          if(start===version){snapshot=value;expires=now()+300000;}
          if(!snapshot)throw new Error("購読を再開してください");
          return snapshot;
        }).finally(()=>{pending=undefined;});
      }
      return pending;
    }
  };
}

// 書き込みは配送・権限・進行の変化と生存確認時だけ。残り秒数だけの変化は次の保存にまとめる。
export function changed(before,after,now){
  if(!before?.checked||now-before.checked>=90000)return true;
  const comparable=({checked,remaining,...other})=>other;
  return !isDeepStrictEqual(comparable(before),comparable(after));
}
