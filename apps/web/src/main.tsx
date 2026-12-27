import { createRoot } from "react-dom/client";
import { useEffect, useState, lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route } from "react-router";
import { Entry } from "./Entry";
import { MapArt } from "./Map";
import { callbackPath, readCallback, start, finish, messages } from "./login";
import "./style.css";

const Rooms = lazy(()=>import("./Rooms"));
const invite = /^#test=([a-f0-9]{32})$/.exec(location.hash)?.[1];
function pendingInvite() {
  try {
    if (invite) sessionStorage.setItem("ye-test",invite);
    return invite || (callback ? sessionStorage.getItem("ye-test") : null);
  } catch { return invite; }
}
const callback = readCallback(new URL(location.href));
const initialRoom=pendingInvite();
if (callback) history.replaceState(null, "", "/");
const hosted = location.hostname === "yamanote-escape.web.app";
const session = () => import("./session");

function Brand() {
  return <header className="flex items-center justify-between">
    <div className="flex items-center gap-2 font-bold">
      <svg width="39" height="29" viewBox="0 0 42 32" fill="none" aria-hidden="true">
        <path d="M1 10h14M5 16h7m-9 6h7" stroke="#134bde" strokeWidth="3.5"/>
        <path fill="#134bde" fillRule="evenodd" d="M31 1c9 0 13 9 8 16L16 31l1-18C19 6 24 1 31 1Zm-2 6a5.6 5.6 0 1 0 0 11.2A5.6 5.6 0 1 0 29 7"/>
      </svg>
      矢上祭実行委員会 IT局
    </div>
    <span className="edition">第1回</span>
  </header>;
}

function Discord() {
  return <svg width="26" height="22" viewBox="0 0 26 22" fill="currentColor" aria-hidden="true">
    <path fillRule="evenodd" d="M6 2.5 10 1l.8 2a20 20 0 0 1 4.4 0l.8-2 4 1.5c3.5 4.3 5 9.7 5 14.5l-6 3.5-1.6-2.4 2.1-1.2-.5-.6a15 15 0 0 1-12 0l-.5.6 2.1 1.2L7 20.5 1 17c0-4.8 1.5-10.2 5-14.5ZM9 9a2.2 2.6 0 1 0 0 5.2A2.2 2.6 0 1 0 9 9Zm8 0a2.2 2.6 0 1 0 0 5.2A2.2 2.6 0 1 0 17 9Z"/>
  </svg>;
}

function Login({ admin = false }: { admin?: boolean }) {
  const [busy, setBusy] = useState(Boolean(callback || hosted));
  const [room,setRoom]=useState(initialRoom);
  const [signed, setSigned] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const reset = (event: PageTransitionEvent) => {
      if (event.persisted) location.reload();
    };
    window.addEventListener("pageshow", reset);
    async function resume() {
      if (callback) {
        if ("error" in callback) throw new Error(callback.error);
        const token = await finish(callback.code, callback.state);
        await (await session()).login(token);
        if (initialRoom) history.replaceState(null,"","/#test="+initialRoom);
        setSigned(true);
      } else if (hosted) {
        setSigned(await (await session()).restore());
      }
    }
    resume().catch(report).finally(() => setBusy(false));
    return () => window.removeEventListener("pageshow", reset);
  }, []);
  function report(reason: unknown) {
    const known: string[] = Object.values(messages);
    setError(reason instanceof Error && known.includes(reason.message) ? reason.message : messages.unavailable);
  }
  async function act() {
    setError("");
    setBusy(true);
    try {
      if (!signed) {
        location.assign(await start());
        return;
      }
      await (await session()).logout();
      setSigned(false);
    } catch (reason) {
      report(reason);
    }
    setBusy(false);
  }
  if (signed && room) return <Suspense fallback="読み込み中…"><Rooms invite={room} back={()=>{
    try { sessionStorage.removeItem("ye-test"); } catch { /* 保存不可 */ }
    history.replaceState(null,"","/");
    setRoom(null);
  }}/></Suspense>;
  if (signed) return <Entry key={admin ? "admin" : "player"} admin={admin} logout={act} busy={busy} error={error}/>;
  return <main>
    <Brand/>
    <section className="title">
      <h1>YAMANOTE<br/><span>ESCAPE</span></h1>
      <p>山手線の内側で、逃げ切れ。</p>
    </section>
    <MapArt/>
    <section className="actions">
      {room && <strong>テストゲームへの招待</strong>}
      <p>第1回の専用サーバーに参加している<br className="wide"/>アカウントでログインしてください。</p>
      {error && <p role="alert" className="mt-3 text-red-800">{error}</p>}
      <button type="button" onClick={act} disabled={busy} aria-busy={busy}>
        <Discord/>
        {busy ? "処理中…" : "Discordでログイン"}
        <svg className="arrow" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 12H21M13 4l8 8-8 8"/></svg>
      </button>
      <details>
        <summary>ログインで取得する情報</summary>
        <p>DiscordのユーザーIDと専用サーバーへの所属、運営ロールの有無を確認します。ログインだけで参加登録や位置情報の取得は行いません。</p>
      </details>
    </section>
  </main>;
}

createRoot(document.getElementById("root")!).render(
  <BrowserRouter><Routes>
    <Route path="/" element={<Login/>}/>
    <Route path="/admin" element={<Login admin/>}/>
    <Route path={callbackPath} element={<Login/>}/>
    <Route path="*" element={<a className="block p-8 underline" href="/">ログイン画面へ戻る</a>}/>
  </Routes></BrowserRouter>
);
