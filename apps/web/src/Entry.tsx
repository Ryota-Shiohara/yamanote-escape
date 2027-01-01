import {DiscordSettings} from "./DiscordSettings";
import {EventGps} from "./Devices";
import {ProfileEditor} from "./Profiles";
import { useEffect, useState, lazy, Suspense } from "react";
import { Game } from "./Game";
import { Link } from "react-router";

import { MyTeam, TeamEditor, type Person, type Task, type Plan, type Mine } from "./Teams";
const Results=lazy(()=>import('./Results'));
const Rooms = lazy(()=>import("./Rooms"));
const Demo = lazy(()=>import("./Demo"));
type Account = Person & { closed?: boolean; joined: boolean; operator: boolean; team: Mine | null };
type Props = { admin: boolean; logout: () => Promise<void>; busy: boolean; error: string };
const messages = new Map([
  ["closed", "ゲーム開始後は参加登録・編成・改名ができません。"],
  ["conflict", "別の変更がありました。最新の編成を再確認してください。"],
  ["invalid_teams", "チーム名、人数、重複、初期鬼の設定を確認してください。"],
  ["operator_required", "参加者名簿を確認するには、専用サーバーの運営ロールが必要です。"],
  ["membership_required", "第1回のDiscordサーバーへの所属を確認できません。"],
  ["login_required", "ログインの有効期限が切れました。ログアウトして、もう一度ログインしてください。"],
]);

function Identity({ person }: { person: Person }) {
  return <div className="identity">
    <span aria-hidden="true">{Array.from(person.name)[0]}</span>
    <div><strong><bdi>{person.name}</bdi></strong><small>@<bdi>{person.username}</bdi></small></div>
  </div>;
}

export function Entry({ admin, logout, busy, error }: Props) {
  const [account, setAccount] = useState<Account>();
  const [plan, setPlan] = useState<Plan>();
  const names = plan?.participants;
  const [rooms,setRooms]=useState(false);
  const [demo, setDemo] = useState(false);
  const [control, setControl] = useState(false);
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const discard = () => !dirty || window.confirm("保存していない編成を破棄しますか？");
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const [issue, setIssue] = useState("");
  const [task, setTask] = useState<Task | null>({action:admin ? "list" : "status"});

  useEffect(() => {
    if (!task) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 18000);
    let active = true;
    setIssue("");
    if (task.action === "list") setPlan(undefined);
    async function run() {
      try {
        const { roster } = await import("./session");
        const data = await roster(task!, controller.signal);
        if (!active) return;
        if (admin) { setDirty(false); if (data.locked) setEditing(false); setPlan(data); }
        else setAccount(data);
      } catch (reason) {
        if (!active) return;
        const message = reason instanceof Error && messages.get(reason.message);
        setIssue(message || (task?.action === "join" ? "登録結果を確認できませんでした。再確認してください。" :
          "情報を取得できませんでした。通信環境を確認して再試行してください。"));
        if (message && reason instanceof Error && reason.message !== "invalid_teams") setPlan(undefined);
        setAccount(undefined);
      } finally {
        clearTimeout(timer);
        if (active) setTask(null);
      }
    }
    void run();
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [task, admin]);

  useEffect(() => {
    if (admin || task || !account?.joined || account.closed || account.team) return;
    const timer = window.setInterval(()=>{
      if (!document.hidden) setTask({action:"status"});
    },30000);
    return ()=>window.clearInterval(timer);
  },[account,admin,task]);

  const [library,openLibrary]=useState(false);
  if(library)return <Suspense fallback='読み込み中…'><Results admin={admin} library back={()=>openLibrary(false)} logout={logout}/></Suspense>;
  const back = () => {
    setRooms(false);
    setDemo(false);
    setControl(false);
    setTask({action:admin ? "list" : "status"});
  };
  if (admin && rooms && plan) return <Suspense fallback="読み込み中…"><Rooms back={back}/></Suspense>;
  if (admin && demo && plan) return <Suspense fallback="読み込み中…"><Demo back={back}/></Suspense>;
  if (admin && control) return <Game admin operator back={back} logout={logout}/>;
  const entry = <div className="entry">
    <div className="entry-bar">
      <Link to="/" onClick={e => { if (!discard()) e.preventDefault(); }} className="wordmark">YAMANOTE <span>ESCAPE</span></Link>
      <button className="text-action" disabled={busy || !!task} onClick={() => { if (discard()) void logout(); }}>ログアウト</button>
    </div>
    <main className="entry-body">
      {account&&<button className='text-action' onClick={()=>openLibrary(true)}>過去のリザルト →</button>}
      <div className="entry-label">第1回　／　{admin ? "運営" : "参加者"}</div>
      <div className="entry-heading">
        <h1>{admin ? (editing ? "チーム編成" : "参加者名簿") : account?.team ? "所属チーム" : "参加登録"}</h1>
        {admin && <button className="text-action" onClick={() => { if (discard()) setTask({action:"list"}); }} disabled={!!task || busy}>名簿を更新</button>}
        {account?.joined && <button className="text-action" onClick={() => setTask({action:"status"})} disabled={!!task || busy}>編成を確認</button>}
      </div>
      {(issue || error) && <p role="alert" className="text-red-800 my-4">{issue || error}</p>}
      {issue && <button disabled={!!task || busy} onClick={() => setTask({action:admin ? "list" : "status"})}>再確認する</button>}
      {task && task.action !== "join" && <p role="status" className="py-6">読み込み中…</p>}
      {admin && plan && names && <>
        {!editing && <button disabled={!!task} onClick={()=>setControl(true)}>ゲーム進行を管理する →</button>}
        {!editing && <button disabled={!!task} className="outline-btn" onClick={()=>setRooms(true)}>複数人テストゲーム →</button>}
        {!editing && <button disabled={!!task} className="outline-btn" onClick={()=>setDemo(true)}>デモ・シミュレーション →</button>}
        {!editing && <DiscordSettings/>}
        {!plan.locked && <button className="text-action" disabled={!!task} onClick={() => { if (discard()) { setDirty(false); setEditing(!editing); } }}>{editing ? "← 名簿に戻る" : "チームを編成する →"}</button>}
        {editing && !plan.locked ? <TeamEditor key={plan.revision} plan={plan} dirty={dirty} setDirty={setDirty} submit={setTask} busy={!!task || busy}/> : <>
        <p className="count" aria-live="polite"><strong>{names.length}</strong> 人が参加登録済み</p>
        {names.length === 0 && <p className="my-6">まだ参加登録はありません。</p>}
        <ol>{names.map((person, i) => <li key={i}>
          <span className="number">{String(i + 1).padStart(2, "0")}</span>
          <Identity person={person}/>
        </li>)}</ol></>}
      </>}
      {!admin && account && <>
        <Identity person={account}/>
        {account.team && <EventGps phase="waiting"/>}
        {account.joined && !account.closed && <ProfileEditor key={account.team?.revision}/>}
        {account.team ? <MyTeam key={account.team.revision} team={account.team} busy={!!task || busy} submit={setTask}/> : account.closed ? <section role="status"><h2>参加受付終了</h2><p>公開された編成に所属していません。運営にお問い合わせください。</p></section> : account.joined ? <section role="status">
          <h2>参加登録済み</h2>
          <p>チームの発表をお待ちください。運営が編成を公開すると、所属チームと相方を確認できます。</p>
        </section> : <>
          <p>「参加する」を押すと、Discordの表示名とユーザー名が運営の参加者名簿に登録され、編成の公開後は相方にも表示されます。ゲーム開始後は表示名とプロフィール画像が参加者に共有されます。</p>
          <p className="mt-3 text-sm">この操作で位置情報は取得しません。</p>
          <button disabled={!!task || busy} onClick={() => setTask({action:"join"})}>{task?.action === "join" ? "登録中…" : "参加する"}</button>
        </>}
      </>}
      {admin ? <Link className="switch" to="/" onClick={e => { if (!discard()) e.preventDefault(); }}>← 参加者画面に戻る</Link> :
        account?.operator && !task && <Link className="switch" to="/admin">運営用の参加者名簿を開く →</Link>}
    </main>
  </div>;
  return !admin && account?.team ? <Game admin={false} operator={account.operator} back={back}
    logout={logout} waiting={entry} publishedRevision={account.team.revision}/> : entry;
}
