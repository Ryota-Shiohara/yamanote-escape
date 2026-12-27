import { useEffect, useState } from "react";
import { Link } from "react-router";

type Person = { name: string; username: string };
type Account = Person & { joined: boolean; operator: boolean };
type Props = { admin: boolean; logout: () => Promise<void>; busy: boolean; error: string };
const messages = new Map([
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
  const [names, setNames] = useState<Person[]>();
  const [issue, setIssue] = useState("");
  const [task, setTask] = useState<"status" | "list" | "join" | null>(admin ? "list" : "status");

  useEffect(() => {
    if (!task) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 18000);
    let active = true;
    setIssue("");
    if (admin) setNames(undefined);
    async function run() {
      try {
        const { roster } = await import("./session");
        const data = await roster(task!, controller.signal);
        if (!active) return;
        if (admin) setNames(data.participants);
        else setAccount(data);
      } catch (reason) {
        if (!active) return;
        const message = reason instanceof Error && messages.get(reason.message);
        setIssue(message || (task === "join" ? "登録結果を確認できませんでした。再確認してください。" :
          "情報を取得できませんでした。通信環境を確認して再試行してください。"));
        setAccount(undefined);
      } finally {
        clearTimeout(timer);
        if (active) setTask(null);
      }
    }
    void run();
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [task, admin]);

  return <div className="entry">
    <div className="entry-bar">
      <Link to="/" className="wordmark">YAMANOTE <span>ESCAPE</span></Link>
      <button className="text-action" disabled={busy || !!task} onClick={logout}>ログアウト</button>
    </div>
    <main className="entry-body">
      <div className="entry-label">第1回　／　{admin ? "運営" : "参加者"}</div>
      <div className="entry-heading">
        <h1>{admin ? "参加者名簿" : "参加登録"}</h1>
        {admin && <button className="text-action" onClick={() => setTask("list")} disabled={!!task || busy}>名簿を更新</button>}
      </div>
      {(issue || error) && <p role="alert" className="text-red-800 my-4">{issue || error}</p>}
      {issue && <button disabled={!!task || busy} onClick={() => setTask(admin ? "list" : "status")}>再確認する</button>}
      {task && task !== "join" && <p role="status" className="py-6">読み込み中…</p>}
      {admin && names && <>
        <p className="count" aria-live="polite"><strong>{names.length}</strong> 人が参加登録済み</p>
        {names.length === 0 && <p className="my-6">まだ参加登録はありません。</p>}
        <ol>{names.map((person, i) => <li key={i}>
          <span className="number">{String(i + 1).padStart(2, "0")}</span>
          <Identity person={person}/>
        </li>)}</ol>
      </>}
      {!admin && account && <>
        <Identity person={account}/>
        {account.joined ? <section role="status">
          <h2>参加登録済み</h2>
          <p>チームの発表をお待ちください。運営が編成を公開すると、所属チームと相方を確認できます。</p>
        </section> : <>
          <p>「参加する」を押すと、Discordの表示名とユーザー名が運営の参加者名簿に登録されます。</p>
          <p className="mt-3 text-sm">この操作で位置情報は取得しません。</p>
          <button disabled={!!task || busy} onClick={() => setTask("join")}>{task === "join" ? "登録中…" : "参加する"}</button>
        </>}
      </>}
      {admin ? <Link className="switch" to="/">← 参加者画面に戻る</Link> :
        account?.operator && !task && <Link className="switch" to="/admin">運営用の参加者名簿を開く →</Link>}
    </main>
  </div>;
}
