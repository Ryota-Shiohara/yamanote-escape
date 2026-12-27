import { appendFile, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

const project = "projects/yamanote-escape";
const release = project + "/releases/cloud.firestore";
const expected = "7bff2de50c73415a3b12a6783f42ff621b1b04803ffc4e2634e6ba68e5d655f9";

export async function publish({ token, content, apply, request = fetch }) {
  if (!token || createHash("sha256").update(content).digest("hex") !== expected) {
    throw new Error("認証または全拒否ルールの照合に失敗");
  }
  async function api(path, method = "GET", body) {
    const response = await request("https://firebaserules.googleapis.com/v1/" + path, {
      method, redirect: "error", signal: AbortSignal.timeout(30000),
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (path === release && method === "GET" && response.status === 404) return null;
    if (!response.ok) throw new Error(`Rules API ${method} ${response.status}`);
    return response.json();
  }
  function checkedName(name) {
    if (!/^projects\/(?:yamanote-escape|329501088756)\/rulesets\/[\w-]+$/.test(name)) {
      throw new Error("想定外のルールセット");
    }
    return name;
  }
  async function matches(current) {
    if (!current) return false;
    const rules = await api(checkedName(current.rulesetName));
    const files = rules.source.files;
    return files.length === 1 && files[0].content === content;
  }
  const current = await api(release);
  if (await matches(current)) return "unchanged";
  if (!apply) return current ? "replace" : "create";

  const source = { files: [{ name: "firestore.rules", content }] };
  const created = await api(project + "/rulesets", "POST", { source });
  const target = { name: release, rulesetName: checkedName(created.name) };
  if (current) await api(release, "PATCH", { release: target });
  else await api(project + "/releases", "POST", target);
  const active = await api(release);
  if (active?.rulesetName !== target.rulesetName || !await matches(active)) {
    throw new Error("反映後の照合に失敗。再度確認してください");
  }
  return "verified";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { RULES_TOKEN, APPROVED_SHA, GITHUB_SHA, GITHUB_STEP_SUMMARY } = process.env;
  if (!/^[a-f0-9]{40}$/.test(GITHUB_SHA) || (APPROVED_SHA && APPROVED_SHA !== GITHUB_SHA)) {
    throw new Error("承認 SHA が一致しません");
  }
  const result = await publish({
    token: RULES_TOKEN, apply: APPROVED_SHA === GITHUB_SHA,
    content: await readFile(new URL("../firestore.rules", import.meta.url), "utf8"),
  });
  const summary = `Firestore (default) / ${result} / ${GITHUB_SHA}`;
  console.log(summary);
  await appendFile(GITHUB_STEP_SUMMARY, summary + "\n");
}
