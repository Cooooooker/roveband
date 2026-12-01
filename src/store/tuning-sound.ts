// The tuning sounds: a light click as the globe's cursor passes a city, a soft hiss of static while a finger sweeps
// the globe with a station playing (the station dips under it), and a clunk as a station locks. They are made here,
// not shipped as files, and the listener can turn them off in Settings.
import { signal, Sound, Storage } from "nsh";
import { duckVolume, isPlaying } from "./player";

const KEY = "roveband.tuningSounds";
const RATE = 22050;

const on = signal(true);
Storage.getItem(KEY)
  .then((value) => value === "off" && on.set(false))
  .catch(() => {});

export const tuningSoundsOn = () => on();
export function setTuningSounds(value: boolean) {
  on.set(value);
  if (!value) tuningSound.sweep(false);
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

const render = (seconds: number, at: (t: number, i: number) => number) => {
  const samples = new Float32Array(Math.round(seconds * RATE));
  for (let i = 0; i < samples.length; i++) samples[i] = at(i / RATE, i);
  return wav(samples);
};

/** Shortwave static: low-passed noise with a slow swell and the odd crackle, faded at both ends to loop softly. */
function hiss(): Uint8Array {
  let low = 0;
  const seconds = 1.6;
  return render(seconds, (t) => {
    low += 0.18 * (Math.random() * 2 - 1 - low);
    const crackle = Math.random() < 0.0015 ? (Math.random() - 0.5) * 1.2 : 0;
    const swell = 0.75 + 0.25 * Math.sin(t * Math.PI * 2 * 0.7);
    const edge = Math.min(1, t / 0.15, (seconds - t) / 0.15);
    return (low * 0.9 + crackle) * swell * edge * 0.6;
  });
}

const click = () => render(0.014, (t) => Math.sin(t * Math.PI * 2 * 2600) * Math.exp(-t * 420) * 0.8);

/** A detent falling into place: a click over a short low thump. */
const clunk = () =>
  render(0.11, (t) => Math.sin(t * Math.PI * 2 * 2100) * Math.exp(-t * 500) * 0.5 + Math.sin(t * Math.PI * 2 * 140) * Math.exp(-t * 38) * 0.8);

type Sounds = { hiss: Sound; click: Sound; clunk: Sound };
let loading: Promise<Sounds | null> | null = null;
const sounds = () =>
  (loading ??= Promise.all([Sound.load(hiss()), Sound.load(click()), Sound.load(clunk())])
    .then(([h, c, k]) => ({ hiss: h, click: c, clunk: k }))
    .catch((error) => {
      console.warn("tuning sounds unavailable:", error);
      return null;
    }));

let sweeping = false;
let hissTimer: ReturnType<typeof setInterval> | undefined;

export const tuningSound = {
  /** The cursor passed a city. */
  tick() {
    if (on()) sounds().then((s) => s?.click.play({ volume: 0.22 }));
  },
  /** A station locked. */
  locked() {
    if (on()) sounds().then((s) => s?.clunk.play({ volume: 0.5 }));
  },
  /** A finger starts or stops sweeping the globe: static under a dipped station while one plays. */
  sweep(active: boolean) {
    clearInterval(hissTimer);
    sweeping = active && on() && isPlaying();
    duckVolume(sweeping);
    sounds().then((s) => {
      if (!s) return;
      if (!sweeping) return s.hiss.stop();
      s.hiss.play({ volume: 0.16 });
      hissTimer = setInterval(() => sweeping && s.hiss.play({ volume: 0.16 }), Math.max(400, s.hiss.duration * 1000 - 150));
    });
  },
};
