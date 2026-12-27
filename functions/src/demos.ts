import { randomUUID } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { Conflict } from "./game";
import { InvalidDemo, parseSnapshot, type Saved } from "./simulation";

export type DemoInput = { command?: unknown; id?: unknown; revision?: unknown; snapshot?: unknown };
export class Full extends Error {}

// 少人数の運営向け。共有一覧を1文書に収め、削除権限を既定DB全体に追加しない。
export function demoStore(db: Firestore, eventId: string) {
  const ref = db.collection("demoLibraries").doc(eventId);
  return async ({command,id,revision,snapshot}: DemoInput) => {
    if (command==="list") return { items: (await ref.get()).get("items") ?? [] };
    if (command!=="create" && command!=="save" && command!=="remove") throw new InvalidDemo();
    const data = command==="remove" ? null : parseSnapshot(snapshot);
    return db.runTransaction(async tx=>{
      const items: Saved[] = (await tx.get(ref)).get("items") ?? [];
      if (command==="create" && items.length>=30) throw new Full();
      const old = command==="create" ? undefined : items.find(item=>item.id===id);
      if (command!=="create" && (!old || old.revision!==revision)) throw new Conflict();
      const item = data && {id:old?.id ?? randomUUID(), revision:(old?.revision ?? 0)+1,
        updated:Date.now(), snapshot:data};
      const rest = items.filter(row=>row!==old);
      tx.set(ref,{items:item ? [item,...rest] : rest});
      return {item};
    });
  };
}
