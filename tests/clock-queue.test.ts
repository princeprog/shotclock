import test from "node:test";
import assert from "node:assert/strict";
import {
  clockKey,
  project,
  clockText,
  clockIndicators,
  type Command,
} from "../lib/clock-queue.ts";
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
