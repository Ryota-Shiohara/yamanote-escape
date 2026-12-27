export const callbackPath = "/auth/discord/callback";
export const messages = {
  restart_login: "認証の有効期限が切れたか、リンクが無効です。もう一度ログインしてください。",
  membership_required: "第1回の専用Discordサーバーに参加してから、もう一度ログインしてください。",
  cancelled: "Discordでの認証をキャンセルしました。",
  unavailable: "ログインできませんでした。通信環境を確認して、もう一度お試しください。",
};

export function readCallback(url: URL) {
  if (url.pathname !== callbackPath) return null;
  const params = url.searchParams;
  if (params.has("error")) return { error: params.get("error") === "access_denied" ? messages.cancelled : messages.unavailable };
  const [code] = params.getAll("code");
  const [state] = params.getAll("state");
  if (!code || !state || params.getAll("code").length !== 1 || params.getAll("state").length !== 1)
    return { error: messages.restart_login };
  return { code, state };
}

async function exchange(data: object) {
  const response = await fetch("/api/discord", {
    method: "POST", headers: { "Content-Type": "application/json" },
    credentials: "same-origin", redirect: "error", cache: "no-store",
    body: JSON.stringify(data), signal: AbortSignal.timeout(20000),
  });
  const body = await response.json();
  if (!response.ok) {
    if (body.error === "membership_required") throw new Error(messages.membership_required);
    if (body.error === "restart_login") throw new Error(messages.restart_login);
    throw new Error(messages.unavailable);
  }
  return body;
}

export async function start() {
  const { url } = await exchange({ action: "start" });
  const target = new URL(url);
  if (target.origin !== "https://discord.com" || target.pathname !== "/oauth2/authorize")
    throw new Error(messages.unavailable);
  return target.href;
}

export async function finish(code: string, state: string) {
  const { customToken } = await exchange({ action: "finish", code, state });
  if (typeof customToken !== "string" || !customToken) throw new Error(messages.unavailable);
  return customToken;
}
