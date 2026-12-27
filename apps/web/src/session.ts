import { initializeApp } from "firebase/app";
import { initializeAuth, browserSessionPersistence, signInWithCustomToken, signOut } from "firebase/auth";

// Hosting の予約 URL を使い、Web 設定をビルド成果物に固定しない。
async function initialize() {
  const response = await fetch("/__/firebase/init.json", { redirect: "error", signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error();
  const config = await response.json();
  if (config.projectId !== "yamanote-escape" || !config.apiKey) throw new Error();
  const auth = initializeAuth(initializeApp(config), { persistence: browserSessionPersistence });
  await auth.authStateReady();
  return auth;
}
let pending: ReturnType<typeof initialize> | undefined;
function session() {
  return pending ??= initialize().catch(error => { pending = undefined; throw error; });
}
export async function restore() {
  return (await session()).currentUser?.uid.startsWith("discord:") ?? false;
}
export async function login(token: string) {
  const auth = await session();
  const { user } = await signInWithCustomToken(auth, token);
  if (!user.uid.startsWith("discord:")) {
    await signOut(auth);
    throw new Error();
  }
}
export async function logout() {
  await signOut(await session());
}
