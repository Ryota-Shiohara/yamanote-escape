import { settings } from "./arrival.mjs";
import { connect } from "./client.mjs";

const config = settings(process.env);
if (!process.env.DISCORD_BOT_TOKEN) throw new Error("Botの認証情報が必要です");
try {
  const client=await connect(process.env.DISCORD_BOT_TOKEN,()=>config);
  for (const signal of ["SIGINT","SIGTERM"]) process.once(signal, () => client.destroy());
} catch {
  console.error("Discordへの接続に失敗しました");
  process.exitCode = 1;
}
