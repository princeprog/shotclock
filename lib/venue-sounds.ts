// Venue signals, synthesized in the browser so they work offline and need no licensed recordings.
// FIBA, NCAA and NFHS rules require two clearly different sounds: the timer's arena horn (end of a
// period or timeout, and the Buzzer button) and a separate shot clock buzzer.
import type { Timers } from "./timers";

export type Signal = "horn" | "shot";

export const SIGNAL_SECONDS: Record<Signal, number> = { horn: 1.6, shot: 1 };

export function signalFor(clock: "game" | "shot" | "timeout"): Signal {
  return clock === "shot" ? "shot" : "horn";
}

// When each running clock reaches zero, in server time. A shot clock that would outlast the game clock
// never sounds, because it stops with the game; when both end together, only the game horn sounds.
export function expiries(state: Timers): { signal: Signal; at: number }[] {
  const end = (timer: { ms: number; since: number | null } | null) => (timer?.since != null && timer.ms > 0 ? timer.since + timer.ms : null);
  const game = end(state.game);
  const shot = end(state.shot);
  const timeout = end(state.timeout);
  return [
    ...(game !== null ? [{ signal: signalFor("game"), at: game }] : []),
    ...(shot !== null && (game === null || shot < game) ? [{ signal: signalFor("shot"), at: shot }] : []),
    ...(timeout !== null ? [{ signal: signalFor("timeout"), at: timeout }] : []),
  ];
}

// One audio context per tab. It outlives the clock pages, so moving between the scoring console and clock
// control keeps sound on. Browsers only start audio after a tap, hence enableVenueAudio.
let shared: AudioContext | null = null;
let wasRunning = false;
let lost = false;
const listeners = new Set<() => void>();
export const venueAudio = () => shared;
export const venueAudioRunning = () => shared?.state === "running";
// True after the browser paused sound that was on, for example when an iPad locks, until it is enabled again.
export const venueAudioLost = () => lost;
export function subscribeVenueAudio(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export async function enableVenueAudio() {
  if (!shared) {
    const context = new AudioContext();
    shared = context;
    context.addEventListener("statechange", () => {
      const running = context.state === "running";
      lost = wasRunning && !running;
      wasRunning = running;
      listeners.forEach((listener) => listener());
    });
  }
  await shared.resume();
}

// Plays a signal at `at` on the context's clock, or now. The returned cancel silences it only if it has not
// started, so a horn already sounding is never cut short; it reports whether the signal was silenced.
export function playSignal(context: BaseAudioContext, signal: Signal, at = context.currentTime) {
  const start = Math.max(at, context.currentTime) + 0.005;
  const end = start + SIGNAL_SECONDS[signal];
  const out = signal === "horn" ? horn(context, start, end) : buzzer(context, start, end);
  return () => {
    if (context.currentTime >= start) return false;
    out.disconnect();
    return true;
  };
}

// A long, harsh arena horn: a low chord driven into soft clipping, like an overdriven horn speaker.
function horn(context: BaseAudioContext, start: number, end: number) {
  const out = envelope(context, start, end, 0.03, 0.12, 0.24);
  const lowpass = context.createBiquadFilter();
  lowpass.type = "lowpass";
  lowpass.frequency.value = 2000;
  lowpass.Q.value = 0.9;
  const drive = context.createWaveShaper();
  drive.curve = softClip(2.5);
  drive.connect(lowpass).connect(out);
  // A detuned pair beats for body; the fifth above gives the chord its horn colour.
  const voices: [OscillatorType, number, number][] = [
    ["sawtooth", 233, 0.5],
    ["square", 234.4, 0.35],
    ["sawtooth", 349.5, 0.3],
  ];
  for (const [type, frequency, level] of voices)
    voice(context, type, frequency, level, drive, start, end);
  return out;
}

// The shot clock buzzer: a mains-frequency rattle through a small diaphragm. Higher and drier than
// the horn, and it stops dead.
function buzzer(context: BaseAudioContext, start: number, end: number) {
  const out = envelope(context, start, end, 0.005, 0.015, 0.8);
  const rattle = context.createWaveShaper();
  rattle.curve = softClip(6);
  const body = context.createBiquadFilter();
  body.type = "bandpass";
  body.frequency.value = 2000;
  body.Q.value = 2.5;
  const edge = context.createBiquadFilter();
  edge.type = "highpass";
  edge.frequency.value = 300;
  const edgeLevel = context.createGain();
  edgeLevel.gain.value = 0.15;
  rattle.connect(body).connect(out);
  rattle.connect(edge).connect(edgeLevel).connect(out);
  voice(context, "sawtooth", 120, 1, rattle, start, end);
  return out;
}

function voice(
  context: BaseAudioContext,
  type: OscillatorType,
  frequency: number,
  level: number,
  destination: AudioNode,
  start: number,
  end: number,
) {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  gain.gain.value = level;
  oscillator.connect(gain).connect(destination);
  oscillator.start(start);
  oscillator.stop(end);
}

// Short ramps at each end avoid clicks without softening the blast.
function envelope(
  context: BaseAudioContext,
  start: number,
  end: number,
  attack: number,
  release: number,
  level: number,
) {
  const gain = context.createGain();
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(level, start + attack);
  gain.gain.setValueAtTime(level, end - release);
  gain.gain.linearRampToValueAtTime(0, end);
  gain.connect(context.destination);
  return gain;
}

function softClip(drive: number) {
  const curve = new Float32Array(1024);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    curve[i] = Math.tanh(drive * x) / Math.tanh(drive);
  }
  return curve;
}
