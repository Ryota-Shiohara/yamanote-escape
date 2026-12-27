import { Client, Events, GatewayIntentBits } from "discord.js";
import { announce, settings } from "./arrival.mjs";

const config = settings(process.env);
if (!process.env.DISCORD_BOT_TOKEN) throw new Error("Botの認証情報が必要です");
const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
});
client.on(Events.Error, () => console.error("Discord接続エラー"));
client.on(Events.VoiceStateUpdate, (before, after) => {
  announce(config, before, after).catch(() => console.error("入室通知を送信できませんでした。送信権限と接続を確認してください"));
});
client.once(Events.ClientReady, () => console.log("入室通知を開始しました"));
for (const signal of ["SIGINT","SIGTERM"]) process.once(signal, () => client.destroy());
try {
  await client.login(process.env.DISCORD_BOT_TOKEN);
} catch {
  console.error("Discordへの接続に失敗しました");
  await client.destroy();
  process.exitCode = 1;
}
