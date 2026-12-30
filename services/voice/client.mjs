import { Client, Events, GatewayIntentBits } from "discord.js";
import { announce } from "./arrival.mjs";

export async function connect(token,getConfig,configure=()=>{}) {
  const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
  });
  client.on(Events.Error, () => console.error("Discord接続エラー"));
  client.on(Events.VoiceStateUpdate, (before, after) => {
    const config=getConfig();
    if(config) announce(config, before, after).catch(() => console.error("入室通知を送信できませんでした。送信権限と接続を確認してください"));
  });
  client.once(Events.ClientReady, () => console.log("入室通知を開始しました"));
  configure(client);
  try {
    await client.login(token);
    return client;
  } catch (error) {
    await client.destroy();
    throw error;
  }
}
