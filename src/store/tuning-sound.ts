// The tuning sounds: a light click as the globe's cursor passes a city and a clunk as a station locks. They are made
// here, not shipped as files, and the listener can turn them off in Settings.
import { signal, Sound, Storage } from "nsh";

const KEY = "roveband.tuningSounds";
// The output's own rate: NSH's sound engine runs from the first click until the app quits, and a sound at another
// rate is resampled on every one of its cycles.
const RATE = 48000;

const on = signal(true);
const ready = signal(false);
Storage.getItem(KEY)
  .then((value) => value === "off" && on.set(false))
  .catch(() => {});

export const tuningSoundsOn = () => on();
/** The sounds have loaded: NSH's `Sound` has set the audio session to ambient by then. */
export const tuningSoundsReady = () => ready();
export function setTuningSounds(value: boolean) {
  on.set(value);
  Storage.setItem(KEY, value ? "on" : "off").catch((error) => console.warn("could not keep the tuning sounds:", error));
}

/** 16-bit mono PCM in a WAV file. */
function wav(samples: Float32Array): Uint8Array {
  const out = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, s: string) => [...s].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  out.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, 1, true);
  out.setUint32(24, RATE, true);
  out.setUint32(28, RATE * 2, true);
  out.setUint16(32, 2, true);
  out.setUint16(34, 16, true);
  text(36, "data");
  out.setUint32(40, samples.length * 2, true);
  samples.forEach((v, i) => out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
  return new Uint8Array(out.buffer);
}

const render = (seconds: number, at: (t: number) => number) => {
  const samples = new Float32Array(Math.round(seconds * RATE));
  for (let i = 0; i < samples.length; i++) samples[i] = at(i / RATE);
  return wav(samples);
};

const click = () => render(0.014, (t) => Math.sin(t * Math.PI * 2 * 2600) * Math.exp(-t * 420) * 0.8);

/** A detent falling into place: a click over a short low thump. */
const clunk = () =>
  render(0.11, (t) => Math.sin(t * Math.PI * 2 * 2100) * Math.exp(-t * 500) * 0.5 + Math.sin(t * Math.PI * 2 * 140) * Math.exp(-t * 38) * 0.8);

type Sounds = { click: Sound; clunk: Sound };
let loading: Promise<Sounds | null> | null = null;
const sounds = () =>
  (loading ??= Promise.all([Sound.load(click()), Sound.load(clunk())])
    .then(([c, k]) => {
      ready.set(true);
      return { click: c, clunk: k };
    })
    .catch((error) => {
      console.warn("tuning sounds unavailable:", error);
      return null;
    }));

export const tuningSound = {
  /** The cursor passed a city. */
  tick() {
    if (on()) sounds().then((s) => s?.click.play({ volume: 0.22 }));
  },
  /** A station locked. */
  locked() {
    if (on()) sounds().then((s) => s?.clunk.play({ volume: 0.5 }));
  },
};
