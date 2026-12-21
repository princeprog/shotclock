import test from "node:test";
import assert from "node:assert/strict";
import {
  clockKey,
  clockTime,
  sinceReading,
  project,
  projectCommands,
  clockText,
  clockIndicators,
  type Command,
} from "../lib/clock-queue.ts";
type ReplayGame = NonNullable<Parameters<typeof projectCommands>[2]>;
import { initialTimers, reading } from "../lib/timers.ts";
const base = {
  ...initialTimers(600000, 60, 24, 14),
  operatorOffline: false,
  serverNow: 1000,
  epoch: 3,
  revision: 0,
  operator: null,
  changedAt: 0,
};
const run: Command = {
  deviceId: "A",
  epoch: 3,
  revision: 0,
  commandId: "one",
  at: 1000,
  action: "start",
};
const pause: Command = {
  ...run,
  commandId: "two",
  revision: 1,
  at: 4000,
  action: "pause",
};
test("offline replay is ordered, account scoped and tolerates a lost acknowledgement", () => {
  const pending = project(base, [run, pause]);
  assert.deepEqual(reading(pending, 100000), {
    game: 597000,
    shot: 21000,
    timeout: null,
  });
  assert.deepEqual(project(project(base, [run]), [run, pause]), pending);
  assert.throws(() => project(base, [pause]));
  assert.throws(() => project({ ...base, epoch: 4 }, [run]));
  assert.notEqual(
    clockKey("one", "game", "phone"),
    clockKey("two", "game", "phone"),
  );
});
test("reset and hold replays as one command and survives a game pause", () => {
  const reset: Command = { ...pause, action: "resetAndHold", at: 26000 };
  const held = project(base, [run, reset]);
  assert.equal(held.revision, 2);
  assert.deepEqual(project(held, [reset]), held);
  assert.equal(clockIndicators(held, reading(held, 30000)).shot, "Held");
  const restarted = project(held, [
    { ...pause, revision: 2, at: 30000, commandId: "three" },
    { ...run, revision: 3, at: 31000, commandId: "four" },
  ]);
  assert.deepEqual(reading(restarted, 34000), {
    game: 568000,
    shot: 24000,
    timeout: null,
  });
  const resume: Command = {
    ...run,
    action: "resumeShot",
    revision: 4,
    at: 34000,
    commandId: "five",
  };
  assert.equal(reading(project(restarted, [resume]), 35000).shot, 23000);
  assert.equal(
    reading(project(restarted, [{ ...resume, action: "short" }]), 35000).shot,
    13000,
  );
});

test("positive time never displays as zero", () => {
  assert.equal(clockText(1), "0.1");
  assert.equal(clockText(60000), "01:00");
  assert.equal(clockText(5000, true), "5");
});

test("one offline charge projects both clocks and does not double count a lost acknowledgement", () => {
  const timing = { ...base, operator: { userId: "user", deviceId: "A", name: "Operator", seenAt: null } };
  const game = {
    period: 2, role: "owner", scorer: { ...timing.operator, claimId: "claim" },
    home: { seasonTeamId: "home" }, away: { seasonTeamId: "away" },
  } satisfies ReplayGame;
  const charge: Command = {
    ...pause, action: "chargeTimeout", scorerClaimId: "claim", period: 2, seasonTeamId: "away",
  };
  const result = projectCommands(timing, [run, charge], game);
  assert.deepEqual(result.charges, { home: 0, away: 1 });
  assert.deepEqual(result.linkedTimeout, { id: "two", period: 2, side: "away", status: "active" });
  assert.deepEqual(reading(result.state, 9000), { game: 597000, shot: 21000, timeout: 55000 });
  assert.deepEqual(projectCommands(result.state, [charge], { ...game, linkedTimeout: result.linkedTimeout }).charges, { home: 0, away: 0 });
  assert.throws(() => projectCommands(timing, [run, charge, { ...charge, revision: 2 }], game), /already/);
  assert.throws(() => projectCommands(timing, [run, charge], { ...game, period: 3 }), /period/);
  assert.throws(() => projectCommands(timing, [run, charge], { ...game, scorer: null }), /Scoring/);
  const end: Command = { ...run, action: "cancelTimeout", revision: 2, at: 10000, commandId: "end" };
  assert.equal(projectCommands(timing, [run, charge, end], game).linkedTimeout?.status, "completed");
});

test("only an exact pending request can be confirmed and linked without resetting the countdown", () => {
  const game = { role: "timekeeper", period: 2, linkedTimeout: { id: "request", side: "home", period: 2, status: "pending" } } satisfies ReplayGame;
  const start: Command = { ...run, action: "timeout" };
  const confirm: Command = { ...pause, action: "confirmTimeout", timeoutId: "request", period: 2 };
  const result = projectCommands(base, [start, confirm], game);
  assert.equal(result.state.timeout?.since, start.at);
  assert.equal(result.linkedTimeout?.status, "active");
  assert.equal(result.charges.home, 1);
  assert.throws(() => projectCommands(base, [start, { ...confirm, timeoutId: "wrong" }], game), /changed/);
  const declined = projectCommands(base, [{ ...confirm, action: "declineTimeout", revision: 0 }], game);
  assert.equal(declined.state.timeout, null);
  assert.equal(declined.linkedTimeout?.status, "cancelled");
  assert.equal(declined.charges.home, 0);
});

test("the operator sees what is running, held, or expired independently", () => {
  const live = project(base, [run]);
  const show = (timers: typeof live, at: number) =>
    clockIndicators(timers, reading(timers, at));
  assert.equal(show(base, 1000).game, "Paused");
  assert.equal(show(live, 2000).game, "Running");
  assert.equal(show(live, 20000).urgent, true);
  assert.equal(show(live, 25000).shot, "Expired");
  assert.equal(show(live, 25000).game, "Running");
  assert.equal(show(live, 601000).game, "Period over");
  const held = project(base, [run, { ...pause, action: "holdShot" }]);
  assert.equal(show(held, 6000).shot, "Held");
  assert.equal(show(held, 6000).urgent, false);
  const timeout = project(base, [run, { ...pause, action: "timeout" }]);
  assert.equal(show(timeout, 5000).game, "Timeout");
  assert.equal(show(timeout, 64000).game, "Paused");
  assert.equal(show({ ...live, shot: null }, 6000).shot, null);
});

test("clock time keeps counting through device sleep but ignores the wall clock going back", (t) => {
  let perf = 10_000;
  let wall = 1_700_000_000_000;
  t.mock.method(performance, "now", () => perf);
  t.mock.method(Date, "now", () => wall);
  const receipt = { receivedAt: perf, roundTripMs: 200, receivedWallAt: wall };
  const game = { timing: base, receipt } as unknown as Parameters<typeof clockTime>[0];
  perf += 3000;
  wall += 3400;
  assert.equal(sinceReading(receipt), 3000);
  assert.equal(clockTime(game), base.serverNow + 3000 + 100);
  // performance.now() stood still for most of a minute while the phone slept.
  perf += 2000;
  wall += 60000;
  assert.equal(sinceReading(receipt), 63400);
  assert.equal(clockTime(game), base.serverNow + 63400 + 100);
  wall -= 3_600_000;
  assert.equal(sinceReading(receipt), 5000);
  assert.equal(sinceReading({ receivedAt: receipt.receivedAt, roundTripMs: 200 }), 5000);
});
