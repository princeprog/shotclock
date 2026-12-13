import test from "node:test";
import assert from "node:assert/strict";
import {
  clockKey,
  project,
  clockText,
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
test("positive time never displays as zero", () => {
  assert.equal(clockText(1), "0.1");
  assert.equal(clockText(60000), "01:00");
  assert.equal(clockText(5000, true), "5");
});
