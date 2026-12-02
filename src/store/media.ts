// The platform around the stream (roveband-media, in shells built with it): the playback session so iOS keeps
// playing in the background, Now Playing on the lock screen and in Control Center with its buttons, and what a radio
// app does when the system interrupts it. Older shells have no such module: the import fails and nothing changes.
import { effect, platform, signal, untracked } from "nsh";
import type { MediaModule } from "roveband-media";
import { nameOf, placeOf } from "../data/station-text";
import { coverColors, coverPng } from "../features/stations/StationArt";
import { t } from "nsh/i18n";
import { tuningBand } from "./band";
import { nowPlaying } from "./tap";
import { tuningSoundsReady } from "./tuning-sound";
import { neighbor } from "../features/tuner/TuningRail";
import {
  currentStation,
  isPlaying,
  pause,
  play,
  playbackStatus,
  playState,
  setBackgroundAudio,
  togglePlay,
  tune,
} from "./player";

/** How long the Live Activity stays after a pause, and after a failure, before it ends. */
const PAUSE_SHOWN_MS = 10 * 60_000;
const ERROR_SHOWN_MS = 60_000;

function activityLabel(): string {
  switch (playbackStatus()) {
    case "playing":
      return t("status.onAir");
    case "connecting":
      return t("status.connecting");
    case "reconnecting":
      return t("status.reconnecting");
    case "buffering":
      return t("status.buffering");
    case "error":
      return t("status.failed");
    default:
      return t("status.paused");
  }
}

/** Playing when an interruption began: it resumes when the system says it may. */
let interrupted = false;

function connect(media: MediaModule) {
  setBackgroundAudio(true);

  media.on("command", ({ command }) => {
    switch (command) {
      case "play":
        if (!isPlaying()) play();
        break;
      case "pause":
        if (isPlaying()) pause();
        break;
      case "toggle":
        togglePlay();
        break;
      case "next":
      case "previous":
        tune(neighbor(tuningBand(), currentStation(), command === "next" ? 1 : -1));
        break;
    }
  });

  // A call or Siri pauses it; once over, a live stream reconnects to its live point (the old buffer is stale).
  // Another app that starts playing ends nothing the system marks as resumable, so the listener's choice stands.
  media.on("interruption", ({ began, shouldResume }) => {
    if (began) {
      interrupted = isPlaying();
      if (interrupted) pause();
    } else if (interrupted && shouldResume) {
      interrupted = false;
      play();
    } else {
      interrupted = false;
    }
  });

  // Headphones unplugged: stop rather than play out of the speaker.
  media.on("unplugged", () => {
    if (isPlaying()) pause();
  });

  // The session is taken as a stream starts; Now Playing follows the station, its track and play / pause from the
  // first play on (before it the app shows nothing outside itself, and Android starts no service).
  let active = false;
  const played = signal(false);
  effect(() => {
    const wants = isPlaying();
    const connecting = playbackStatus() === "connecting" || playbackStatus() === "reconnecting";
    untracked(() => {
      if (wants && connecting && !active) {
        active = true;
        played.set(true);
        media.activate();
      }
      if (!wants) active = false;
    });
  });
  // NSH's `Sound` sets the session to ambient on its first load, and iOS silences an ambient app in the background:
  // a station that was playing when the first tuning click loaded takes the playback session back.
  effect(() => {
    if (tuningSoundsReady() && active) media.activate();
  });
  // The station's cover, drawn off screen once per station, for the lock screen and the notification. Only shells
  // from 1.1.20 (the ones that can locate) take it: older ones would refuse the unknown field and lose Now Playing.
  const takesArtwork = typeof media.locate === "function";
  const cover = signal<{ id: string; png: Uint8Array } | null>(null);
  effect(() => {
    const station = currentStation();
    if (!takesArtwork) return;
    untracked(() => {
      coverPng(station).then((png) => {
        if (png && currentStation().id === station.id) cover.set({ id: station.id, png });
      });
    });
  });
  // The Live Activity (iOS 16.2+ shells from 1.1.23): the lock screen's card and the Dynamic Island follow the stream
  // from the first play. A pause or a failure stays shown a while, then the activity ends; one left by a run that was
  // killed is cleared at once.
  if (typeof media.showActivity === "function") {
    media.endActivity(0);
    let ending: ReturnType<typeof setTimeout> | undefined;
    effect(() => {
      if (!played()) return;
      const state = playState();
      const station = currentStation();
      const track = nowPlaying();
      untracked(() => {
        clearTimeout(ending);
        const [paper, ink, highlight] = coverColors(station);
        const shown = state === "idle" ? "paused" : state;
        media.showActivity({ name: nameOf(station), place: placeOf(station), track: track ?? undefined, state: shown, label: activityLabel(), paper, ink, highlight });
        if (state === "idle" || state === "error") ending = setTimeout(() => media.endActivity(0), state === "error" ? ERROR_SHOWN_MS : PAUSE_SHOWN_MS);
      });
    });
  }
  effect(() => {
    if (!played()) return;
    const station = currentStation();
    const track = nowPlaying();
    const playing = isPlaying();
    const art = cover();
    media.update({
      title: track ?? nameOf(station),
      artist: track ? nameOf(station) : placeOf(station),
      playing,
      ...(takesArtwork && art?.id === station.id ? { artwork: art.png } : {}),
    });
  });
}

const loading = import("roveband-media")
  .then(({ Media }) => Media)
  .catch(() => null);
loading.then((media) => (media ? connect(media) : console.info("media: this shell has no background audio module")));

/** The device's approximate location, or null: refused, unknown, or a shell built before the module could locate. */
export async function deviceLocation(): Promise<{ lat: number; lon: number } | null> {
  const media = await loading;
  if (typeof media?.locate !== "function") return null;
  try {
    const place = await media.locate();
    return place ? { lat: place.lat, lon: place.lon } : null;
  } catch (error) {
    console.warn("media: locate failed:", error);
    return null;
  }
}

/** Whether this shell can quit itself for an update: iOS shells from 1.1.20, Android shells from 1.1.21. */
export async function canQuit(): Promise<boolean> {
  const media = await loading;
  if (typeof media?.canQuit === "function") return media.canQuit();
  return platform.os === "ios" && typeof media?.quit === "function";
}

export async function quitApp() {
  const media = await loading;
  media?.quit();
}
