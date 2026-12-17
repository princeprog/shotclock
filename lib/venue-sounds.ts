// Venue signals, synthesized in the browser so they work offline and need no licensed recordings.
// FIBA, NCAA and NFHS rules require two clearly different sounds: the timer's arena horn (end of a
// period or timeout, and the Buzzer button) and a separate shot clock buzzer.
export type Signal = "horn" | "shot";

export const SIGNAL_SECONDS: Record<Signal, number> = { horn: 1.6, shot: 1 };

export function signalFor(clock: "game" | "shot" | "timeout"): Signal {
  return clock === "shot" ? "shot" : "horn";
}

export function playSignal(context: BaseAudioContext, signal: Signal) {
  const start = context.currentTime + 0.005;
  const end = start + SIGNAL_SECONDS[signal];
  if (signal === "horn") horn(context, start, end);
  else buzzer(context, start, end);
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
