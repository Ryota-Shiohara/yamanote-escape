import { randomBytes } from "node:crypto";

// Discord の Snowflake は JavaScript の安全な整数範囲を超える。
export const applicationId = "1586687521025433623";
export const firstEvent = {
  id: "ye-001",
  teamSize: 2,
  guildId: "1586686527625236583",
  operatorRoleId: "1586686747788709999",
} as const;
export const origin = "https://yamanote-escape.web.app";
export const redirectUri = origin + "/auth/discord/callback";
const api = "https://discord.com/api/v10";

export function begin() {
  const state = randomBytes(32).toString("base64url");
  const params = new URLSearchParams({
    client_id: applicationId, response_type: "code", redirect_uri: redirectUri,
    scope: "identify guilds.members.read", state,
  });
  return { state, url: "https://discord.com/oauth2/authorize?" + params };
}

type Input = { state?: unknown; code?: unknown };
type Dependencies = {
  secret: string;
  request: typeof fetch;
  mint: (uid: string) => Promise<string>;
};

export async function finish(input: Input, cookie: string | undefined, deps: Dependencies) {
  if (!cookie || !/^[\w-]{43}$/.test(cookie) || input.state !== cookie ||
      typeof input.code !== "string" || !/^[\w.-]{1,512}$/.test(input.code)) {
    return { status: 400, body: { error: "restart_login" } };
  }
  const unavailable = { status: 503, body: { error: "login_unavailable" } };
  if (!deps.secret) return unavailable;
  try {
    const signal = AbortSignal.timeout(10000);
    const options = { signal, redirect: "error" as const };
    const exchange = await deps.request(api + "/oauth2/token", {
      ...options, method: "POST",
      body: new URLSearchParams({
        client_id: applicationId, client_secret: deps.secret, grant_type: "authorization_code",
        code: input.code, redirect_uri: redirectUri,
      }),
    });
    if (exchange.status === 400) return { status: 400, body: { error: "restart_login" } };
    if (!exchange.ok) return unavailable;
    const token = await exchange.json();
    if (typeof token.access_token !== "string" || !token.access_token) return unavailable;
    const get = (path: string) => deps.request(api + path, {
      ...options, headers: { Authorization: "Bearer " + token.access_token },
    });
    const me = await get("/users/@me");
    if (!me.ok) return unavailable;
    const { id } = await me.json();
    if (typeof id !== "string" || !/^[1-9]\d{16,19}$/.test(id)) return unavailable;
    const membership = await get("/users/@me/guilds/" + firstEvent.guildId + "/member");
    if (membership.status === 404) return { status: 403, body: { error: "membership_required" } };
    if (!membership.ok) return unavailable;
    const member = await membership.json();
    if ((member.user !== undefined && member.user.id !== id) ||
        !Array.isArray(member.roles) || !member.roles.every((role: unknown) => typeof role === "string")) {
      return unavailable;
    }
    // 表示用の判定。失効後まで有効になり得る管理権限をトークンに埋め込まない。
    const showAdmin = member.roles.includes(firstEvent.operatorRoleId);
    const customToken = await deps.mint("discord:" + id);
    return { status: 200, body: { customToken, showAdmin } };
  } catch {
    // Discord の応答・認可コード・SDK 例外には秘密値が含まれ得る。
    return unavailable;
  }
}
