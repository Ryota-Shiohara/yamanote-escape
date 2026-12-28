export const endpoint="https://asia-northeast1-yamanote-escape.cloudfunctions.net/owntracks/game";
export const traccarServer=endpoint+"/traccar";

// 認証情報を含むため、利用者の操作時だけ生成し、HTTPや永続ストレージには渡さない。
export function setupUri(id:string) {
  const params=new URLSearchParams({
    url:traccarServer,id,accuracy:"medium",interval:"60",distance:"50",
    stop_detection:"true",buffer:"true",wakelock:"false",
  });
  return "org.traccar.client://config?"+params.toString();
}
