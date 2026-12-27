import { useState } from "react";
export type Person = { name: string; username: string };
type Participant = Person & { id: string };
type Team = { id: string; name: string; hunter: boolean; members: string[] };
export type Plan = { locked?: boolean; revision: number; participants: Participant[]; draft: Team[] | null; published: Team[] };
export type Mine = { name: string; hunter: boolean; partner: Person; revision: number };
export type Task = { action: "status" | "join" | "list" | "save" | "publish" | "rename"; name?: string; revision?: number; teams?: Team[] };

export function TeamEditor({ plan, submit, busy, dirty, setDirty }: { dirty: boolean; setDirty: (value: boolean) => void; plan: Plan; submit: (task: Task) => void; busy: boolean }) {
  const [teams, set] = useState(plan.draft ?? plan.published);
  const [confirm, setConfirm] = useState(false);
  const assigned = new Set(teams.flatMap(t => t.members));
  const free = plan.participants.filter(p => !assigned.has(p.id));
  const complete = teams.length > 1 && teams.every(t => t.name.trim() && t.members.length === 2) && teams.some(t => t.hunter);
  const publish = plan.published.length ? "再公開" : "公開";
  function change(next: Team[]) {
    set(next);
    setDirty(true);
    setConfirm(false);
  }
  function add() {
    let n = teams.length + 1;
    const label = () => "TEAM " + String(n).padStart(2, "0");
    while (teams.some(t => t.name === label())) n++;
    change([...teams, { id: crypto.randomUUID(), name: label(), hunter: false, members: [] }]);
  }
  function assign(team: Team, slot: number, value: string) {
    const before = team.members[slot] || "";
    change(teams.map(t => {
      const members = [...t.members];
      const old = members.indexOf(value);
      if (old >= 0) members[old] = before;
      if (t === team) members[slot] = value;
      return { ...t, members: members.filter(Boolean) };
    }));
  }
  return <fieldset disabled={busy} className="editor">
    <div className="editor-meta"><strong>{teams.length} 組　未所属 {free.length} 人</strong>
      <span>{dirty ? "未保存" : plan.draft ? "下書き保存済み" : plan.published.length ? "公開済み" : "未公開"}</span>
    </div>
    {free.length > 0 && <p className="free">{free.map(p=>p.name).join("、")}</p>}
    <p className="hint">2人ずつ選び、初期鬼を1組指定してください。所属済みの人を選ぶと入れ替わります。</p>
    {teams.map((team, i) => <div className="pair" key={team.id}>
      <div className="pair-top">
        <input aria-label={`${i+1}組目のチーム名`} maxLength={64} value={team.name}
          onChange={e => change(teams.map(t => t === team ? {...t, name:e.target.value} : t))}/>
        <label><input type="radio" name="hunter" checked={team.hunter}
          onChange={() => change(teams.map(t => ({ ...t, hunter:t === team })))}/>初期鬼</label>
      </div>
      {[0,1].map(slot => <select key={slot} aria-label={`${i+1}組目の${slot+1}人目`}
        value={team.members[slot] ?? ""} onChange={e => assign(team, slot, e.target.value)}>
        <option value="">メンバーを選択</option>
        {plan.participants.map(p => <option key={p.id} value={p.id}>{p.name}（@{p.username}）{assigned.has(p.id) && !team.members.includes(p.id) ? "・所属済み" : ""}</option>)}
      </select>)}
      <button className="text-action" onClick={() => {
        if (!team.members.length || window.confirm("この組を外して、メンバーを未所属に戻しますか？"))
          change(teams.filter(t => t !== team));
      }}>この組を外す</button>
    </div>)}
    <button className="outline-btn" onClick={add}>＋ チームを追加</button>
    {confirm && <div className="confirm" role="alert">
      {teams.length}組の編成を{publish}します。初期鬼は「{teams.find(t => t.hunter)?.name}」です。
      {free.length > 0 && <>未所属の{free.length}人にはチームが表示されません。</>}
      <button className="text-action" onClick={() => setConfirm(false)}>編集に戻る</button>
    </div>}
    <div className="pair-buttons">
      <button className="outline-btn" disabled={!dirty || teams.some(t => !t.name.trim())}
        onClick={() => submit({action:"save", revision:plan.revision, teams})}>下書き保存</button>
      <button disabled={!complete || (!dirty && !plan.draft)} onClick={() => confirm ?
        submit({action:"publish", revision:plan.revision, teams}) : setConfirm(true)}>
        {confirm ? "確定して" : "編成を"}{publish}</button>
    </div>
    {dirty && <p className="hint">別の画面に移る前に下書きを保存してください。</p>}
  </fieldset>;
}

export function MyTeam({team, submit, busy}: {team: Mine; submit: (task: Task) => void; busy: boolean}) {
  const [editing, edit] = useState(false);
  const [name, setName] = useState(team.name);
  return <section className="mine">
    <strong>{team.hunter ? "初期鬼" : "逃走者"}</strong>
    <h2>{team.name}</h2>
    <p>相方　<bdi>{team.partner.name}</bdi>（@<bdi>{team.partner.username}</bdi>）</p>
    {editing ? <form onSubmit={e => {
      e.preventDefault();
      submit({ action:"rename", name, revision:team.revision });
    }}>
      <label>新しいチーム名<input maxLength={64} value={name} onChange={e => setName(e.target.value)}/></label>
      <button disabled={busy || !name.trim() || name.trim() === team.name}>名前を変更</button>
      <button className="text-action" type="button" onClick={() => edit(false)}>キャンセル</button>
    </form> : <button className="text-action" disabled={busy} onClick={() => edit(true)}>チーム名を変更</button>}
  </section>;
}
