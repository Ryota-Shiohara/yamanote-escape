import assert from "node:assert/strict";
import test from "node:test";
import { begin, finish, firstEvent, applicationId, redirectUri } from "../lib/discord.js";

const id = "100000000000000001";
test("毎回異なるstateと固定のリダイレクト先で最小スコープを要求", () => {
  const { state, url } = begin();
  assert.notEqual(state, begin().state);
  const params = new URL(url).searchParams;
  assert.equal(params.get("client_id"), applicationId);
  assert.equal(params.get("scope"), "identify guilds.members.read");
  assert.equal(params.get("redirect_uri"), redirectUri);
  assert.equal(params.get("state"), state);
});

test("state不一致や不正なコードはDiscordに送信しない", async () => {
  const { state } = begin();
  for (const [cookie, code] of [[undefined, "code"], [begin().state, "code"], [state, ["code"]]]) {
    const result = await finish({ state, code }, cookie, { secret: "fixture" });
    assert.equal(result.status, 400);
  }
});

for (const [label, member, status, showAdmin] of [
  ["一般参加者", { roles: [] }, 200, false],
  ["運営", { user: {id}, roles: [firstEvent.operatorRoleId] }, 200, true],
  ["別ロール", { roles: [firstEvent.guildId] }, 200, false],
  ["未所属", 404, 403], ["レート制限", 429, 503],
  ["本人不一致", { user: {id: "other"}, roles: [] }, 503],
  ["不正なロール", { roles: [1] }, 503],
]) {
  test("Discordログイン " + label, async () => {
    const { state } = begin();
    const minted = [];
    const calls = [];
    const result = await finish({ state, code: "code", roles: [firstEvent.operatorRoleId], guildId: "other" }, state, {
      secret: "fixture",
      request: async (url, init) => {
        calls.push(url);
        if (calls.length === 1) {
          assert.equal(init.method, "POST");
          assert.equal(init.body.get("redirect_uri"), redirectUri);
          return Response.json({ access_token: "fixture" });
        }
        assert.equal(init.headers.Authorization, "Bearer fixture");
        if (calls.length === 2) return Response.json({ id });
        return typeof member === "number" ? new Response(null, {status: member}) : Response.json(member);
      },
      mint: async uid => { minted.push(uid); return "custom"; },
    });
    assert.deepEqual(calls, ["oauth2/token", "users/@me", "users/@me/guilds/" + firstEvent.guildId + "/member"]
      .map(path => "https://discord.com/api/v10/" + path));
    assert.equal(result.status, status);
    assert.deepEqual(minted, status === 200 ? ["discord:" + id] : []);
    if (status === 200) assert.deepEqual(result.body, { customToken: "custom", showAdmin });
    else assert.deepEqual(Object.keys(result.body), ["error"]);
  });
}
