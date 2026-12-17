import test from "node:test";
import assert from "node:assert/strict";
import { playSignal, signalFor, SIGNAL_SECONDS } from "../lib/venue-sounds.ts";

test("the shot clock has its own buzzer; game time and timeouts use the arena horn", () => {
  assert.equal(signalFor("shot"), "shot");
  assert.equal(signalFor("game"), "horn");
  assert.equal(signalFor("timeout"), "horn");
});

// Records when each oscillator stops and how many chains reach the speakers.
function fakeContext(now: number) {
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {} });
  const context = {
    currentTime: now,
    destination: { inputs: 0 },
    stops: [] as number[],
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
