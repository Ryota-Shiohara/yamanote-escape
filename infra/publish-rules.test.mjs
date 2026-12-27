import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { publish } from "./publish-rules.mjs";

const content = await readFile(new URL("../firestore.rules", import.meta.url), "utf8");
const base = "https://firebaserules.googleapis.com/v1/projects/yamanote-escape";
const release = "projects/yamanote-escape/releases/cloud.firestore";
const rulesetName = "projects/yamanote-escape/rulesets/fixture";
const current = { name: release, rulesetName };
const rules = text => ({ source: { files: [{ name: "firestore.rules", content: text }] } });

function fixture(...responses) {
  const calls = [];
  return {
    calls,
    run: (apply, text = content) => publish({
      apply, content: text, token: "fixture",
      request: async (url, options) => {
        assert.equal(options.redirect, "error");
        assert.ok(url.startsWith(base + "/"));
        calls.push([options.method, url.slice(base.length), options.body && JSON.parse(options.body)]);
        const next = responses.shift();
        assert.notEqual(next, undefined);
        return typeof next === "number" ? new Response(null, { status: next }) : Response.json(next);
      },
    }),
  };
}

test("確認時は書き込まず既存状態を判定する", async () => {
  for (const [status, ...data] of [["create", 404], ["replace", current, rules("old")], ["unchanged", current, rules(content)]]) {
    const api = fixture(...data);
    assert.equal(await api.run(false), status);
    assert.ok(api.calls.every(([method]) => method === "GET"));
  }
});

test("承認時に作成または更新し、反映後の内容まで照合する", async () => {
  for (const update of [false, true]) {
    const api = fixture(...(update ? [current, rules("old")] : [404]), { name: rulesetName }, current, current, rules(content));
    assert.equal(await api.run(true), "verified");
    assert.deepEqual(api.calls.filter(([method]) => method !== "GET"), [
      ["POST", "/rulesets", rules(content)],
      update ? ["PATCH", "/releases/cloud.firestore", { release: current }] : ["POST", "/releases", current],
    ]);
  }
});

test("適用済みなら承認しても新しい世代を作らない", async () => {
  const api = fixture(current, rules(content));
  assert.equal(await api.run(true), "unchanged");
  assert.equal(api.calls.length, 2);
});

test("権限エラー、別プロジェクト、全拒否以外、反映不一致なら停止する", async () => {
  await assert.rejects(fixture(403).run(true), /403/);
  await assert.rejects(fixture({rulesetName: "projects/other/rulesets/fixture"}).run(true), /想定外/);
  await assert.rejects(fixture().run(true, "other"), /照合/);
  await assert.rejects(fixture(404, {name: rulesetName}, current, current, rules("old")).run(true), /反映後/);
});
