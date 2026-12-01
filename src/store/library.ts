// What the listener keeps on the device: favorites, history, volume and preferences.
// Stored under the app id, independent of the running code package, so OTA updates keep it.
import { effect, signal, Storage } from "nsh";
import type { Station } from "../data/stations";

export type Appearance = "system" | "dark" | "light";

export interface HistoryEntry {
  station: Station;
  at: number;
}

const KEYS = {
  favorites: "roveband.favorites",
  history: "roveband.history",
  volume: "roveband.volume",
  appearance: "roveband.appearance",
  sidebar: "roveband.sidebar",
  current: "roveband.current",
} as const;

const HISTORY_LIMIT = 50;

const favorites = signal<Station[]>([]);
const history = signal<HistoryEntry[]>([]);
const volume = signal(0.68);
const appearance = signal<Appearance>("dark");
const sidebarExpanded = signal(false);
const lastStation = signal<Station | null>(null);
const loaded = signal(false);

function parse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/** Reads what the device kept; the store writes back on every change after this. */
export async function loadLibrary() {
  const [f, h, v, a, s, c] = await Promise.all([
    Storage.getItem(KEYS.favorites),
    Storage.getItem(KEYS.history),
    Storage.getItem(KEYS.volume),
    Storage.getItem(KEYS.appearance),
    Storage.getItem(KEYS.sidebar),
    Storage.getItem(KEYS.current),
  ]);
  favorites.set(parse<Station[]>(f, []));
  history.set(parse<HistoryEntry[]>(h, []));
  const savedVolume = Number(v);
  if (v !== null && Number.isFinite(savedVolume)) volume.set(Math.min(1, Math.max(0, savedVolume)));
  if (a === "system" || a === "dark" || a === "light") appearance.set(a);
  sidebarExpanded.set(s === "1");
  lastStation.set(parse<Station | null>(c, null));
  loaded.set(true);
}

const persist = (key: string, value: () => string) =>
  effect(() => {
    if (!loaded()) return;
    const text = value();
    Storage.setItem(key, text).catch((error) => console.warn(`could not keep ${key}:`, error));
  });

persist(KEYS.favorites, () => JSON.stringify(favorites()));
persist(KEYS.history, () => JSON.stringify(history()));
persist(KEYS.volume, () => String(volume()));
persist(KEYS.appearance, () => appearance());
persist(KEYS.sidebar, () => (sidebarExpanded() ? "1" : "0"));
persist(KEYS.current, () => JSON.stringify(lastStation()));

export const libraryLoaded = () => loaded();
export const favoriteStations = () => favorites();
export const historyEntries = () => history();
export const currentVolume = () => volume();
export const currentAppearance = () => appearance();
export const isSidebarExpanded = () => sidebarExpanded();
export const savedStation = () => lastStation();

export const isFavorite = (id: string) => favorites().some((s) => s.id === id);

/** Adds or removes a favorite; returns whether it is a favorite now. */
export function toggleFavorite(station: Station): boolean {
  const had = isFavorite(station.id);
  favorites.update((list) => (had ? list.filter((s) => s.id !== station.id) : [station, ...list]));
  return !had;
}

/** Moves the station to the top of the history. */
export function recordListen(station: Station) {
  history.update((list) => [{ station, at: Date.now() }, ...list.filter((e) => e.station.id !== station.id)].slice(0, HISTORY_LIMIT));
}

export function clearHistory() {
  history.set([]);
}

export const setVolume = (value: number) => volume.set(Math.min(1, Math.max(0, value)));
export const setAppearance = (value: Appearance) => appearance.set(value);
export const toggleSidebar = () => sidebarExpanded.update((v) => !v);
export const rememberStation = (station: Station) => lastStation.set(station);
