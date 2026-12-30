import { ChannelType } from "discord.js";

// 通知設定が有効な間はゲームの進行状態に関係なく入室を知らせる。
export function voiceNoticeUntil(enabled, now) {
  return enabled ? now + 30000 : null;
}

export function settings(env) {
  const guild = env.DISCORD_GUILD_ID;
  const channels = (env.VOICE_CHANNEL_IDS ?? "").split(",").map(id => id.trim());
  if (![guild, ...channels].every(id => typeof id === "string" && /^[1-9]\d{16,19}$/.test(id))) {
    throw new Error("対象サーバーとボイスチャンネルのIDを確認してください");
  }
  return { guild, channels: new Set(channels) };
}

// 本番では対応するテキストへ送る。従来のテスト用設定ではVC付属チャットへ送る。
export async function announce(config, before, after) {
  if (after.guild.id !== config.guild || !(config.routes?.has(after.channelId) ?? config.channels?.has(after.channelId)) ||
      before.channelId === after.channelId || after.member?.user.bot !== false) return;
  const channel = after.channel;
  if (channel?.type !== ChannelType.GuildVoice || channel.id !== after.channelId ||
      channel.guild.id !== config.guild) return;
  const message={
    content: `🔊 <@${after.id}> さんがボイスチャットに入室しました。`,
    allowedMentions: { parse: [] },
  };
  if(config.routes)await config.send(config.routes.get(after.channelId),message);
  else await channel.send(message);
}
