import test from "node:test";
import assert from "node:assert/strict";
import { expiries, playSignal, signalFor, SIGNAL_SECONDS } from "../lib/venue-sounds.ts";
import { initialTimers } from "../lib/timers.ts";

test("the shot clock has its own buzzer; game time and timeouts use the arena horn", () => {
  assert.equal(signalFor("shot"), "shot");
  assert.equal(signalFor("game"), "horn");
  assert.equal(signalFor("timeout"), "horn");
});

test("horns are planned for the moment each running clock reaches zero", () => {
  const stopped = initialTimers(600000, 60, 24, 14);
  assert.deepEqual(expiries(stopped), []);
  const running = { ...stopped, game: { ms: 300000, since: 1000 }, shot: { ...stopped.shot!, ms: 24000, since: 1000 } };
  assert.deepEqual(expiries(running), [{ signal: "horn", at: 301000 }, { signal: "shot", at: 25000 }]);
  // A shot clock that would outlast the game clock stops with it, so only the game horn sounds.
  const late = { ...running, game: { ms: 10000, since: 1000 } };
  assert.deepEqual(expiries(late), [{ signal: "horn", at: 11000 }]);
  const timeout = { ...stopped, timeout: { ms: 60000, since: 5000 } };
  assert.deepEqual(expiries(timeout), [{ signal: "horn", at: 65000 }]);
});

// Records when each oscillator stops, which chains reach the speakers, and disconnections.
function fakeContext(now: number) {
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {} });
  const context = {
    currentTime: now,
    destination: { inputs: 0 },
    stops: [] as number[],
    disconnected: 0,
    createGain: () => node({ gain: param() }),
    createBiquadFilter: () => node({ type: "", frequency: param(), Q: param() }),
    createWaveShaper: () => node({ curve: null }),
    createOscillator: () =>
      node({ type: "", frequency: param(), start() {}, stop: (at: number) => context.stops.push(at) }),
  };
  function node<T extends object>(fields: T) {
    return {
      ...fields,
      connect(target: { inputs?: number }) {
        if (target === context.destination) context.destination.inputs++;
        return target;
      },
      disconnect() {
        context.disconnected++;
      },
    };
  }
  return context;
}

test("each signal stops after its own length, and the shot buzzer is the shorter one", () => {
  for (const signal of ["horn", "shot"] as const) {
    const context = fakeContext(2);
    playSignal(context as unknown as BaseAudioContext, signal);
    assert.ok(context.stops.length > 0);
    for (const at of context.stops) assert.ok(Math.abs(at - (2.005 + SIGNAL_SECONDS[signal])) < 1e-9);
    assert.ok(context.destination.inputs > 0);
  }
  assert.ok(SIGNAL_SECONDS.shot < SIGNAL_SECONDS.horn);
});

test("a scheduled horn can be cancelled before it starts, but never cut short once sounding", () => {
  const context = fakeContext(10);
  const cancel = playSignal(context as unknown as BaseAudioContext, "horn", 15);
  for (const at of context.stops) assert.ok(Math.abs(at - (15.005 + SIGNAL_SECONDS.horn)) < 1e-9);
  assert.equal(cancel(), true);
  assert.equal(context.disconnected, 1);

  const sounding = playSignal(context as unknown as BaseAudioContext, "shot", 12);
  context.currentTime = 12.5;
  assert.equal(sounding(), false);
  assert.equal(context.disconnected, 1);
});
