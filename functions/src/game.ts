export class Conflict extends Error {}
export class InvalidGame extends Error {}
export type Command = { command?: unknown; minutes?: unknown; target?: unknown; revision?: unknown };
type Side = { name: string; hunter: boolean; members: string[] };
export type Game = {
  duration: number;
  remaining: number;
  runningSince: number | null;
  caught: number[];
  end?: "manual" | "all" | "time";
};

// 全時刻はサーバーのミリ秒。端末が閉じていても期限以降は必ず終了扱い。
export function current(game: Game, now: number): Game {
  if (game.runningSince === null) return game;
  const remaining = game.remaining - Math.max(0, now - game.runningSince);
  return remaining <= 0
    ? { ...game, remaining: 0, runningSince: null, end: "time" }
    : { ...game, remaining, runningSince: now };
}

export function advance(previous: Game | undefined, sides: Side[], input: Command, now: number): Game {
  const { command, minutes, target } = input;
  if (!previous) {
    if (command !== "start" || sides.length < 2 || sides.filter(s => s.hunter).length !== 1 ||
        typeof minutes !== "number" || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440)
      throw new InvalidGame();
    const duration = minutes * 60000;
    return { duration, remaining: duration, runningSince: now, caught: [] };
  }
  const game = current(previous, now);
  if (game.end) throw new Conflict();
  if (command === "finish") return { ...game, runningSince: null, end: "manual" };
  if (game.runningSince === null) {
    if (command === "resume") return { ...game, runningSince: now };
    throw new InvalidGame();
  }
  if (command === "pause") return { ...game, runningSince: null };
  if (command !== "capture" || typeof target !== "number" || !Number.isInteger(target) ||
      !sides[target] || sides[target].hunter || game.caught.includes(target)) throw new InvalidGame();
  const caught = [...game.caught, target];
  return caught.length === sides.length - 1
    ? { ...game, caught, runningSince: null, end: "all" }
    : { ...game, caught };
}

export function view(plan: { publishedRevision?: number; revision: number; published: Side[]; game?: Game }, uid: string, now: number) {
  const game = plan.game && current(plan.game, now);
  return {
    publishedRevision: plan.publishedRevision, revision: plan.revision, now, duration: game?.duration ?? 0, remaining: game?.remaining ?? 0,
    phase: !game ? "waiting" : game.end ? "ended" : game.runningSince === null ? "paused" : "running",
    end: game?.end ?? null,
    teams: plan.published.map((team, index) => ({
      name: team.name, mine: team.members.includes(uid), hunter: team.hunter || !!game?.caught.includes(index),
    })),
  };
}
