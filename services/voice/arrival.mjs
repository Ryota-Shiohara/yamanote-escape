import { ChannelType } from "discord.js";

// 開始前と進行中に通知する。一時停止中と終了後は停止する。
export function voiceNoticeUntil(enabled, game, now) {
  if (!enabled || game?.end || (game && game.runningSince === null)) return null;
  return now + (game ? Math.min(game.remaining, 30000) : 30000);
}

export function settings(env) {
  const guild = env.DISCORD_GUILD_ID;
  const channels = (env.VOICE_CHANNEL_IDS ?? "").split(",").map(id => id.trim());
  if (![guild, ...channels].every(id => typeof id === "string" && /^[1-9]\d{16,19}$/.test(id))) {
    throw new Error("対象サーバーとボイスチャンネルのIDを確認してください");
  }
  return { guild, channels: new Set(channels) };
}

// 入室したVCの付属チャット以外には送信しない。メンションの通知も無効にする。
export async function announce(config, before, after) {
  if (after.guild.id !== config.guild || !config.channels.has(after.channelId) ||
      before.channelId === after.channelId || after.member?.user.bot !== false) return;
  const channel = after.channel;
  if (channel?.type !== ChannelType.GuildVoice || channel.id !== after.channelId ||
      channel.guild.id !== config.guild) return;
  await channel.send({
    content: `🔊 <@${after.id}> さんが入室しました。`,
    allowedMentions: { parse: [] },
  });
}
