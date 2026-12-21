import type { GameTiming, LiveState, LiveView } from "./live-scoring";
import { advance, reading, type Action, type Timers } from "./timers.ts";

export type Command = {
  deviceId: string;
  commandId: string;
  action: Action;
  epoch: number;
  revision: number;
  at: number;
  ms?: number;
  period?: number;
  timeoutId?: string;
  seasonTeamId?: string;
  scorerClaimId?: string;
};
export const clockKey = (user: string, game: string, device: string) =>
  "shotclock:timers:v1:" + user + ":" + game + ":" + device;
export function readCommands(key: string): Command[] {
  try {
    const queue = JSON.parse(localStorage.getItem(key) || "[]");
    if (Array.isArray(queue)) return queue;
  } catch {}
  return [];
}
// Time since a reading arrived. performance.now() can stop while a phone sleeps, which would stamp the first
// command after waking in the past. The wall clock keeps running, so it wins when clearly ahead; commands from
// a device whose time was set forward are refused by the API.
export function sinceReading(receipt: NonNullable<LiveState["receipt"]>) {
  const elapsed = performance.now() - receipt.receivedAt;
  if (receipt.receivedWallAt === undefined) return elapsed;
  const wall = Date.now() - receipt.receivedWallAt;
  return wall > elapsed + 1000 ? wall : elapsed;
}
export function clockTime(game: LiveView) {
  if (!game.timing || !game.receipt) return 0;
  return Math.round(
    game.timing.serverNow +
      sinceReading(game.receipt) +
      Math.min(500, game.receipt.roundTripMs / 2),
  );
}
export function project(base: GameTiming, queue: Command[]): GameTiming {
  return projectCommands(base, queue).state;
}

type ReplayGame = Pick<LiveView, "period" | "linkedTimeout"> & (
  | { role: "timekeeper" }
  | (Pick<LiveState, "role" | "scorer"> & {
      home: Pick<LiveState["home"], "seasonTeamId">;
      away: Pick<LiveState["away"], "seasonTeamId">;
    })
);

// Replay a charge and its timer in the same pass. An acknowledgement may have
// arrived through a poll before the queued command's POST response.
export function projectCommands(base: GameTiming, queue: Command[], game?: ReplayGame) {
  let result = base;
  let linkedTimeout = game?.linkedTimeout;
  const charges = { home: 0, away: 0 };
  for (const command of queue) {
    if (command.epoch !== base.epoch)
      throw new Error("Clock control or period changed.");
    if (command.revision < result.revision) continue;
    if (command.revision !== result.revision)
      throw new Error("Refresh the clock before continuing.");
    if (game && command.period !== undefined && game.period !== command.period)
      throw new Error("The period changed. Check the timeout.");
    if (linkedTimeout?.status === "active" && !reading(result, command.at).timeout)
      linkedTimeout = { ...linkedTimeout, status: "completed" };
    if (game && command.action === "chargeTimeout") {
      if (game.role === "timekeeper" || !command.scorerClaimId ||
          game.scorer?.claimId !== command.scorerClaimId || game.scorer.deviceId !== command.deviceId ||
          game.scorer.userId !== base.operator?.userId)
        throw new Error("Scoring control changed. Check the team timeout.");
      if (linkedTimeout?.status === "pending" || linkedTimeout?.status === "active")
        throw new Error("A team timeout is already pending or active.");
      const side = command.seasonTeamId === game.home.seasonTeamId ? "home" : "away";
      if (!command.seasonTeamId || game[side].seasonTeamId !== command.seasonTeamId)
        throw new Error("Choose a team from this game.");
      linkedTimeout = { id: command.commandId, period: game.period, side, status: "active" };
      charges[side]++;
    } else if (game && (command.action === "confirmTimeout" || command.action === "declineTimeout")) {
      if (linkedTimeout?.status !== "pending" || linkedTimeout.id !== command.timeoutId)
        throw new Error("This timeout request changed. Review the clock.");
      const confirm = command.action === "confirmTimeout";
      if (confirm) charges[linkedTimeout.side]++;
      linkedTimeout = { ...linkedTimeout, status: confirm ? "active" : "cancelled" };
    } else if (command.action === "cancelTimeout" && linkedTimeout?.status === "active") {
      linkedTimeout = { ...linkedTimeout, status: "completed" };
    }
    result = {
      ...result,
      ...advance(result, command.action, command.at, command.ms),
      revision: result.revision + 1,
    };
  }
  return { state: result, linkedTimeout, charges };
}
export function playTime(game: LiveState, user: string, device: string) {
  if (!game.timing || !game.receipt) return null;
  const mine =
    game.timing.operator?.userId === user &&
    game.timing.operator.deviceId === device;
  if (
    !mine &&
    (game.timing.operatorOffline ||
      sinceReading(game.receipt) > 15000)
  )
    return null;
  try {
    const state = mine
      ? projectCommands(game.timing, readCommands(clockKey(user, game.gameId, device)), game).state
      : game.timing;
    return reading(state, clockTime(game)).game;
  } catch {
    return null;
  }
}
export function clockIndicators(
  state: Timers,
  current: ReturnType<typeof reading>,
) {
  const running = current.game > 0 && state.game.since !== null;
  const game = current.timeout
    ? "Timeout"
    : !current.game
      ? "Period over"
      : running
        ? "Running"
        : "Paused";
  const shot = !state.shot
    ? null
    : !current.shot
      ? "Expired"
      : !state.shot.armed
        ? "Held"
        : running && state.shot.since !== null
          ? "Running"
          : "Paused";
  return { game, shot, urgent: shot === "Running" && current.shot! <= 5000 };
}

export function clockText(ms: number, shot = false) {
  const seconds = Math.ceil(ms / 1000);
  if (ms < (shot ? 5000 : 60000)) return (Math.ceil(ms / 100) / 10).toFixed(1);
  if (shot) return String(seconds);
  return (
    String(Math.floor(seconds / 60)).padStart(2, "0") +
    ":" +
    String(seconds % 60).padStart(2, "0")
  );
}
