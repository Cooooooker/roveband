// Tuning and playback. One live stream at a time; tuning while playing keeps playing, tuning while paused only selects.
import { AudioPlayer, batch, effect, lifecycle, platform, signal } from "nsh";
import { FIRST_STATION_ID, type Station, STATIONS } from "../data/stations";
import { currentVolume, recordListen, rememberStation, savedStation } from "./library";
import { t } from "nsh/i18n";

export type PlaybackStatus = "idle" | "connecting" | "reconnecting" | "playing" | "buffering" | "error";
/** What every player surface shows: waiting (connecting, reconnecting, buffering) is amber, on air sage. */
export type PlayState = "idle" | "waiting" | "onAir" | "error";
/** Minutes, or "track": stop when the station's next track starts (needs its now-playing title). */
export type SleepTimer = 0 | 15 | 30 | 45 | 60 | 90 | "track";

/** A stream that has not started by then is reported as not answering. */
const CONNECT_TIMEOUT_MS = 15000;
/** A live stream that drops is reconnected to its live point this many times, waiting 1, 2, 4 s, before it fails. */
const RECONNECTS = 3;
/** Waiting for data longer than this while playing counts as a drop. */
const STALL_MS = 12000;
/** How often the player is looked at for a stall or a pause the system made. */
const WATCH_MS = 2000;

const current = signal<Station>(STATIONS.find((s) => s.id === FIRST_STATION_ID) ?? STATIONS[0]);
const wantsPlay = signal(false);
const status = signal<PlaybackStatus>("idle");
const errorText = signal<string | null>(null);
const sleepMinutes = signal<SleepTimer>(0);
const sleepEndsAt = signal<number | null>(null);

let player: AudioPlayer | null = null;
let session = 0;
let connectTimer: ReturnType<typeof setTimeout> | undefined;
let sleepTimer: ReturnType<typeof setTimeout> | undefined;
let reconnects = 0;
/** The shell keeps playing in the background (roveband-media): a drop reconnects there too. */
let backgroundAudio = false;
export const setBackgroundAudio = (on: boolean) => {
  backgroundAudio = on;
};
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
let bufferingSince = 0;
let pausedChecks = 0;

// The playback clock: seconds of the stream the current player has played, for drawing in step with what is heard.
let requestedAt = 0;
let heardAt = 0;
let heard = 0;
let progressSeen = false;

export const currentStation = () => current();
export const playbackStatus = () => status();
export const playbackError = () => {
  const key = errorText();
  return key ? t(key) : null;
};
/** The listener asked to listen: true while connecting, playing, buffering or reconnecting; a failure ends it. */
export const isPlaying = () => wantsPlay();
export const isOnAir = () => status() === "playing";
export function playState(): PlayState {
  const s = status();
  if (s === "playing") return "onAir";
  if (s === "error") return "error";
  return wantsPlay() && s !== "idle" ? "waiting" : "idle";
}
export const sleepTimerMinutes = () => sleepMinutes();
export const sleepTimerEndsAt = () => sleepEndsAt();

/** When the current player asked for its stream (ms, `Date.now()`), 0 when none. */
export const streamRequestedAt = () => (player ? requestedAt : 0);

/** Seconds of the stream heard so far, between progress events moved on by the clock while playing. */
export function heardSeconds(): number {
  if (!player) return 0;
  const running = status() === "playing" ? Math.min(1, (Date.now() - heardAt) / 1000) : 0;
  return heard + Math.max(0, running);
}

// Keys, not text: the message follows the language when it changes while shown.
const messages: Record<string, string> = {
  network: "error.network",
  decode: "error.format",
  "not-supported": "error.format",
  "not-allowed": "error.notAllowed",
  unavailable: "error.unavailable",
};

function describe(code: string | undefined): string {
  return (code && messages[code]) ?? "error.generic";
}

function stopPlayer() {
  session++;
  clearTimeout(connectTimer);
  clearTimeout(reconnectTimer);
  if (player) {
    const old = player;
    player = null;
    try {
      old.dispose();
    } catch (error) {
      console.warn("player dispose failed:", error);
    }
  }
}

/**
 * The stream dropped (network, a hang-up, a stall): reconnect to the live point a few times while the app is in
 * front, as radio players do, before saying it failed. A stream the platform cannot play is not retried.
 */
function dropped(id: number, code?: string) {
  if (id !== session) return;
  const retryable = !code || code === "network" || code === "failed";
  if (retryable && wantsPlay() && reconnects < RECONNECTS && (lifecycle() === "active" || backgroundAudio)) {
    const wait = 1000 * 2 ** reconnects++;
    console.warn(`stream dropped (${code ?? "stall"}): reconnecting in ${wait} ms`);
    stopPlayer();
    status.set("reconnecting");
    const station = current();
    reconnectTimer = setTimeout(() => wantsPlay() && current().id === station.id && start(station, true), wait);
    return;
  }
  fail(id, code);
}

// Nothing plays after a failure, so Play is the retry.
function fail(id: number, code?: string) {
  if (id !== session) return;
  stopPlayer();
  batch(() => {
    wantsPlay.set(false);
    status.set("error");
    errorText.set(describe(code));
  });
}

function start(station: Station, reconnecting = false) {
  stopPlayer();
  if (!reconnecting) reconnects = 0;
  bufferingSince = 0;
  pausedChecks = 0;
  const id = session;
  batch(() => {
    status.set(reconnecting ? "reconnecting" : "connecting");
    errorText.set(null);
  });
  let next: AudioPlayer;
  try {
    next = new AudioPlayer(station.stream, { volume: currentVolume() });
  } catch (error) {
    console.warn("player create failed:", error);
    fail(id, (error as { code?: string }).code === "ERR_ACCESS_DENIED" ? "not-allowed" : undefined);
    return;
  }
  player = next;
  requestedAt = Date.now();
  heard = 0;
  heardAt = requestedAt;
  progressSeen = false;
  next.on("progress", ({ currentTime }) => {
    if (id !== session || !Number.isFinite(currentTime)) return;
    progressSeen = true;
    heard = currentTime;
    heardAt = Date.now();
  });
  next.on("buffer", ({ buffering }) => {
    if (id !== session) return;
    if (buffering) {
      if (status() === "playing") status.set("buffering");
      bufferingSince ||= Date.now();
    } else if (next.state === "playing") {
      status.set("playing");
      bufferingSince = 0;
    }
  });
  next.on("error", ({ code, message }) => {
    console.warn(`stream ${station.name} failed: ${code} ${message}`);
    dropped(id, code);
  });
  // A live stream that ends has dropped: the station hung up.
  next.on("end", () => dropped(id, "network"));
  connectTimer = setTimeout(() => {
    if (id === session && (status() === "connecting" || status() === "reconnecting")) dropped(id, "network");
  }, CONNECT_TIMEOUT_MS);
  next
    .play()
    .then(() => {
      if (id !== session) return;
      clearTimeout(connectTimer);
      // Platforms that report no position for a live stream: count from the moment it plays.
      if (!progressSeen) heardAt = Date.now();
      status.set("playing");
      if (!reconnecting) recordListen(station);
      reconnects = 0;
    })
    .catch((error: { code?: string }) => dropped(id, error?.code));
}

/** Tunes to a station: keeps playing if playing, otherwise only selects it. */
export function tune(station: Station) {
  if (station.id === current().id) return;
  batch(() => {
    current.set(station);
    errorText.set(null);
    if (!wantsPlay()) status.set("idle");
  });
  rememberStation(station);
  if (wantsPlay()) start(station);
}

export function play() {
  wantsPlay.set(true);
  start(current());
}

export function pause() {
  stopPlayer();
  batch(() => {
    wantsPlay.set(false);
    status.set("idle");
    errorText.set(null);
  });
}

export function togglePlay() {
  if (wantsPlay()) pause();
  else play();
}

/** A row's play button: plays the station, or pauses it when it is the one playing. */
export function playStation(station: Station) {
  if (station.id === current().id && wantsPlay()) {
    pause();
    return;
  }
  batch(() => {
    current.set(station);
    wantsPlay.set(true);
  });
  rememberStation(station);
  start(station);
}

export function retry() {
  wantsPlay.set(true);
  start(current());
}

/** Restores the last station a previous run selected, without playing it. */
export function restoreLastStation() {
  const saved = savedStation();
  if (saved && saved.stream?.startsWith("https://")) current.set(saved);
}

function sleepNow() {
  clearTimeout(sleepTimer);
  pause();
  batch(() => {
    sleepMinutes.set(0);
    sleepEndsAt.set(null);
  });
}

export function setSleepTimer(value: SleepTimer) {
  clearTimeout(sleepTimer);
  const minutes = typeof value === "number" ? value : 0;
  batch(() => {
    sleepMinutes.set(value);
    sleepEndsAt.set(minutes ? Date.now() + minutes * 60000 : null);
  });
  if (minutes) sleepTimer = setTimeout(sleepNow, minutes * 60000);
}

/** The station's track changed: a timer waiting for the end of the track stops playback. */
export function trackEnded() {
  if (sleepMinutes() === "track") sleepNow();
}

/** While the globe is swept the station dips under the tuning static (`store/tuning-sound`). */
let ducked = false;
const DUCKED = 0.35;
export function duckVolume(on: boolean) {
  ducked = on;
  if (player) player.volume = currentVolume() * (on ? DUCKED : 1);
}

// The volume follows the store while a stream plays.
effect(() => {
  const v = currentVolume();
  if (player) player.volume = v * (ducked ? DUCKED : 1);
});

// The watch over a playing stream: a stall reconnects; on iOS a pause the system made (a call, another app taking the
// audio) shows as paused instead of a player that claims to play. Android's player pauses and resumes itself around
// short interruptions (audio focus), so a pause there is left to it.
setInterval(() => {
  if (!player || !wantsPlay()) return;
  const id = session;
  if (bufferingSince && Date.now() - bufferingSince > STALL_MS && (lifecycle() === "active" || backgroundAudio)) {
    bufferingSince = 0;
    dropped(id);
    return;
  }
  if (platform.os !== "ios") return;
  if (status() === "playing" && player.state === "paused") {
    if (++pausedChecks >= 2) pause();
  } else {
    pausedChecks = 0;
  }
}, WATCH_MS);
