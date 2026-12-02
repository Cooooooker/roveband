// A second connection to the playing stream: what the visualizer draws and the station's now-playing title.
// The platform player gives no samples, so the same stream is read again and analyzed here. It doubles the
// stream's data while it runs.
import { batch, effect, lifecycle, signal, untracked } from "nsh";
import { type Slice, StreamAnalyzer, type StreamFormat } from "../audio/stream-analyzer";
import type { Station } from "../data/stations";
import { currentStation, heardSeconds, isPlaying, playbackStatus, sleepTimerMinutes, streamRequestedAt, trackEnded } from "./player";

export const BAND_COUNT = 48;
/** Seconds of slices kept behind the playhead, for the level history. */
const KEEP_SECONDS = 8;
/** Waits before connecting again after a drop, so a failing server is not hammered. */
const RETRY_MS = 5000;

const title = signal<string | null>(null);
const format = signal<StreamFormat | null>(null);

export const nowPlaying = () => title();

// Decoding the spectrum is most of the tap's cost, and only a spectrum on screen shows it: without one the tap reads
// the title alone.
const watchers = signal(0);
/** A spectrum on screen asks for the bands until the returned function is called. */
export function watchSpectrum(): () => void {
  watchers.update((n) => n + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    watchers.update((n) => n - 1);
  };
}
export const streamFormat = () => format();

interface Tap {
  station: Station;
  /** When it asked for the stream, to line its stream time up with the player's. */
  requestedAt: number;
  slices: Slice[];
  abort: AbortController;
  closed: boolean;
}

let tap: Tap | null = null;

function heardAt(t: Tap): number {
  return heardSeconds() - (t.requestedAt - streamRequestedAt()) / 1000;
}

/** Index of the slice playing at stream time `at`, or -1. Slices are in order and the playhead moves forward. */
function sliceAt(list: Slice[], at: number, from = list.length - 1): number {
  for (let i = Math.min(from, list.length - 1); i >= 0; i--) {
    if (list[i].at <= at) return list[i].at + list[i].duration >= at - 0.25 ? i : -1;
  }
  return -1;
}

/** The slice the listener hears now. */
export function heardSlice(): Slice | null {
  const t = tap;
  if (!t) return null;
  const i = sliceAt(t.slices, heardAt(t));
  return i < 0 ? null : t.slices[i];
}

/**
 * The loudest of each band over the last `window` seconds up to what is heard, into `out`; false when no slice with
 * bands covers it (before the stream's first slice, or a codec without bands). A frame spans about two MP3 granules:
 * taking their peak keeps a drum hit that falls between frames.
 */
export function heardBands(out: Float32Array, window: number): boolean {
  const t = tap;
  if (!t) return false;
  const now = heardAt(t);
  const list = t.slices;
  let any = false;
  out.fill(-80);
  for (let i = sliceAt(list, now); i >= 0 && list[i].at + list[i].duration > now - window; i--) {
    const bands = list[i].bands;
    if (!bands) return false;
    for (let k = 0; k < out.length; k++) if (bands[k] > out[k]) out[k] = bands[k];
    any = true;
  }
  return any;
}

/** Levels (dBFS, both channels averaged) every `step` seconds up to what is heard, oldest first. */
export function heardLevels(out: Float32Array, step: number): boolean {
  const t = tap;
  if (!t) return false;
  const now = heardAt(t);
  let i = t.slices.length - 1;
  let any = false;
  for (let k = out.length - 1; k >= 0; k--) {
    i = sliceAt(t.slices, now - (out.length - 1 - k) * step, i);
    const s = i >= 0 ? t.slices[i] : null;
    out[k] = s ? (s.level[0] + s.level[1]) / 2 : -80;
    if (s) any = true;
    if (i < 0) i = t.slices.length - 1;
  }
  return any;
}

// ICY metadata: `StreamTitle='Artist - Title';` every icy-metaint bytes of audio.
const decoder = new TextDecoder("utf-8");
function readTitle(block: Uint8Array): string | null {
  const text = decoder.decode(block).replace(/\0+$/, "");
  const match = /StreamTitle='(.*?)(?:';|'$|$)/s.exec(text);
  // Some stations leave an empty field behind a separator: "Early - Eva Walker - ".
  const value = match?.[1]?.replace(/^[\s\-–|]+|[\s\-–|]+$/g, "");
  return value || null;
}

function setTitle(t: Tap, value: string | null) {
  if (t.closed || value === title()) return;
  const had = title();
  title.set(value);
  if (had && value) trackEnded();
}

/** Reads the stream until it ends or is stopped; false when the server refused it (no retry then). */
async function run(t: Tap): Promise<boolean> {
  const analyzer = new StreamAnalyzer(BAND_COUNT);
  let response: Response;
  try {
    response = await fetch(t.station.stream, { headers: { "Icy-MetaData": "1" }, signal: t.abort.signal });
  } catch (error) {
    if (!t.closed) console.warn(`tap ${t.station.name}: ${(error as Error).message}`);
    return true;
  }
  let metaint = Number(response.headers.get("icy-metaint")) || 0;
  const reader = response.body?.getReader();
  // Some servers allow one connection per listener: the spectrum then stays at rest, the player is unaffected.
  if (!response.ok || !reader) {
    console.warn(`tap ${t.station.name}: HTTP ${response.status}`);
    reader?.cancel().catch(() => {});
    return false;
  }
  // Bytes left until the next metadata length byte; then the block being collected.
  let audioLeft = metaint;
  let meta: Uint8Array | null = null;
  let metaFill = 0;
  let metaLength = -1;
  const strip = (chunk: Uint8Array): Uint8Array => {
    const audio: Uint8Array[] = [];
    let i = 0;
    while (i < chunk.length) {
      if (audioLeft > 0) {
        const n = Math.min(audioLeft, chunk.length - i);
        audio.push(chunk.subarray(i, i + n));
        audioLeft -= n;
        i += n;
      } else if (metaLength < 0) {
        metaLength = chunk[i++] * 16;
        if (metaLength === 0) {
          metaLength = -1;
          audioLeft = metaint;
        } else {
          meta = new Uint8Array(metaLength);
          metaFill = 0;
        }
      } else {
        const n = Math.min(metaLength - metaFill, chunk.length - i);
        meta!.set(chunk.subarray(i, i + n), metaFill);
        metaFill += n;
        i += n;
        if (metaFill === metaLength) {
          setTitle(t, readTitle(meta!));
          meta = null;
          metaLength = -1;
          audioLeft = metaint;
        }
      }
    }
    return audio.length === 1 ? audio[0] : concat(audio);
  };
  const feed = (chunk: Uint8Array) => {
    const watched = watchers() > 0;
    if (watched && !analyzer.spectra) analyzer.resumeSpectra(heardAt(t));
    else if (!watched) analyzer.spectra = false;
    const slices = analyzer.push(metaint ? strip(chunk) : chunk);
    if (!slices.length) return;
    for (const s of slices) t.slices.push(s);
    const keepFrom = heardAt(t) - KEEP_SECONDS;
    let drop = 0;
    while (drop < t.slices.length && t.slices[drop].at < keepFrom) drop++;
    if (drop) t.slices.splice(0, drop);
    if (!format()) format.set(analyzer.format);
  };
  // Without the header (a platform that hides it) the server still interleaves metadata, as asked: find the first
  // block by its text and take the interval from where it starts (as eshaz/icecast-metadata-js does).
  let head: Uint8Array[] | null = metaint ? null : [];
  let headLength = 0;
  try {
    while (!t.closed) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      if (!head) {
        feed(value);
        continue;
      }
      head.push(value);
      headLength += value.length;
      if (headLength < DETECT_BYTES) continue;
      const bytes = concat(head);
      head = null;
      const at = indexOf(bytes, STREAM_TITLE);
      if (at > 1) {
        metaint = at - 1;
        audioLeft = metaint;
      }
      feed(bytes);
    }
  } catch (error) {
    if (!t.closed) console.warn(`tap ${t.station.name} read: ${(error as Error).message}`);
  } finally {
    reader.cancel().catch(() => {});
  }
  return true;
}

const DETECT_BYTES = 65536;
const STREAM_TITLE = new TextEncoder().encode("StreamTitle=");

function indexOf(bytes: Uint8Array, pattern: Uint8Array): number {
  outer: for (let i = 0; i + pattern.length <= bytes.length; i++) {
    for (let j = 0; j < pattern.length; j++) if (bytes[i + j] !== pattern[j]) continue outer;
    return i;
  }
  return -1;
}

function concat(parts: Uint8Array[]): Uint8Array {
  let length = 0;
  for (const p of parts) length += p.length;
  const out = new Uint8Array(length);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function stop() {
  if (!tap) return;
  tap.closed = true;
  tap.abort.abort();
  tap = null;
}

const MAX_RETRIES = 3;

function begin(station: Station, attempt = 0) {
  stop();
  const t: Tap = { station, requestedAt: Date.now(), slices: [], abort: new AbortController(), closed: false };
  tap = t;
  run(t).then((retry) => {
    // A stream the tap lost while it is still wanted: try again in a while (the player keeps playing meanwhile).
    if (retry && attempt < MAX_RETRIES && tap === t && !t.closed) {
      setTimeout(() => tap === t && !t.closed && begin(station, attempt + 1), RETRY_MS);
    }
  });
}

// Another station clears what the last one said; its title is not a track change.
let lastStation = "";
effect(() => {
  const id = currentStation().id;
  if (id === lastStation) return;
  lastStation = id;
  batch(() => {
    title.set(null);
    format.set(null);
  });
});

// The tap connects with the player, a moment after it: both then get the server's burst from nearly the same point,
// so the spectrum has what is heard from the first second instead of waiting out the player's start. It runs while
// the app is in front (nothing draws it behind), or while a timer waits for the track to end.
const FOLLOW_MS = 400;
let follow: ReturnType<typeof setTimeout> | undefined;
effect(() => {
  const status = playbackStatus();
  const live = status === "connecting" || status === "reconnecting" || status === "playing" || status === "buffering";
  const wanted = isPlaying() && live && (lifecycle() === "active" || sleepTimerMinutes() === "track");
  const station = currentStation();
  untracked(() => {
    clearTimeout(follow);
    if (!wanted) return stop();
    const requested = streamRequestedAt();
    if (tap && tap.station.id === station.id && tap.requestedAt >= requested) return;
    follow = setTimeout(() => {
      if (streamRequestedAt() && (!tap || tap.station.id !== station.id || tap.requestedAt < streamRequestedAt())) begin(station);
    }, FOLLOW_MS);
  });
});
