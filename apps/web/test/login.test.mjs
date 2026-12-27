import assert from "node:assert/strict";
import test from "node:test";
import { start, finish, messages, readCallback } from "../src/login.ts";

test("コールバック以外は無視し、重複や欠落のあるパラメーターは拒否する", () => {
  const url = "https://example.invalid/auth/discord/callback?";
  assert.equal(readCallback(new URL("https://example.invalid/?code=demo")), null);
  for (const q of ["code=a", "state=b", "code=a&state=b&code=c", "code=a&state=b&state=c"]) {
    assert.equal(readCallback(new URL(url + q)).error, messages.restart_login);
  }
  assert.equal(readCallback(new URL(url + "error=access_denied")).error, messages.cancelled);
  assert.deepEqual(readCallback(new URL(url + "code=a&state=b&extra=c")), {code:"a", state:"b"});
});

test("開始時の転送先をDiscordの認可画面に限定する", async t => {
  const url = "https://discord.com/oauth2/authorize?state=test";
  const mock = t.mock.method(globalThis, "fetch", async () => Response.json({url}));
  assert.equal(await start(), url);
  for (const wrong of ["https://discord.com.example.invalid/oauth2/authorize","https://discord.com/other"]) {
    mock.mock.mockImplementation(async () => Response.json({url: wrong}));
    await assert.rejects(start());
  }
});

test("認可コードとstateを同一オリジンにPOSTする。未所属は専用表示", async t => {
  const mock = t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "/api/discord");
    assert.equal(init.method, "POST");
    assert.equal(init.redirect, "error");
    assert.equal(init.credentials, "same-origin");
    assert.deepEqual(JSON.parse(init.body), {action:"finish", code:"demo", state:"fixture"});
    return Response.json({ customToken: "test" });
  });
  assert.equal(await finish("demo", "fixture"), "test");
  mock.mock.mockImplementation(async () => Response.json({error:"membership_required"}, {status:403}));
  await assert.rejects(finish("demo","fixture"), {message:messages.membership_required});
});
