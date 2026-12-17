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
export function clockTime(game: LiveView) {
  if (!game.timing || !game.receipt) return 0;
  const { receivedAt, roundTripMs } = game.receipt;
  return Math.round(
    game.timing.serverNow +
      performance.now() -
      receivedAt +
      Math.min(500, roundTripMs / 2),
  );
}
export function project(base: GameTiming, queue: Command[]): GameTiming {
  let result = base;
  for (const command of queue) {
    if (command.epoch !== base.epoch)
      throw new Error("Clock control or period changed.");
    if (command.revision < result.revision) continue;
    if (command.revision !== result.revision)
      throw new Error("Refresh the clock before continuing.");
    result = {
      ...result,
      ...advance(result, command.action, command.at, command.ms),
      revision: result.revision + 1,
    };
  }
  return result;
}
export function playTime(game: LiveState, user: string, device: string) {
  if (!game.timing || !game.receipt) return null;
  const mine =
    game.timing.operator?.userId === user &&
    game.timing.operator.deviceId === device;
  if (
    !mine &&
    (game.timing.operatorOffline ||
      performance.now() - game.receipt.receivedAt > 15000)
  )
    return null;
  try {
    const state = mine
      ? project(game.timing, readCommands(clockKey(user, game.gameId, device)))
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
