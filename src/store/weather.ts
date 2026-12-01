// The sky and the clock where a station is: Open-Meteo (https://open-meteo.com, no key) asked with the station's
// coordinates, never the listener's. One answer also carries the place's time zone offset.
import { cleanup, effect, lifecycle, signal } from "nsh";
import type { Station } from "../data/stations";
import type { IconName } from "../ui/Icon";

export type Sky = "clear" | "partly" | "cloudy" | "fog" | "drizzle" | "rain" | "snow" | "storm";

export interface Weather {
  /** °C. */
  temperature: number;
  sky: Sky;
  day: boolean;
  /** How hard it rains or snows, 0..1, from the WMO code's grade (slight, moderate, heavy). */
  amount: number;
  /** Cloud cover, 0..1. */
  cloud: number;
  /** The wind's eastward part, km/h (negative: toward the west). */
  windEast: number;
  /** Seconds the place's clock is ahead of UTC. */
  utcOffset: number;
}

const FRESH_MS = 15 * 60 * 1000;
const TIMEOUT_MS = 8000;

const cache = new Map<string, { at: number; weather: Weather }>();
const pending = new Map<string, Promise<Weather | null>>();

/** WMO weather interpretation codes, as Open-Meteo reports them. */
function skyOf(code: number): Sky {
  if (code <= 1) return "clear";
  if (code === 2) return "partly";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if (code >= 51 && code <= 57) return "drizzle";
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "storm";
  return "cloudy";
}

/** WMO grades each kind of precipitation slight, moderate and heavy by its last digit (51/53/55, 61/63/65, ...). */
function amountOf(code: number): number {
  const grades: Record<number, number> = {
    51: 0.2, 53: 0.3, 55: 0.4, 56: 0.25, 57: 0.4,
    61: 0.35, 63: 0.6, 65: 0.9, 66: 0.4, 67: 0.8,
    71: 0.3, 73: 0.55, 75: 0.85, 77: 0.3,
    80: 0.45, 81: 0.7, 82: 1, 85: 0.5, 86: 0.85,
    95: 0.75, 96: 0.85, 99: 1,
  };
  return grades[code] ?? 0;
}

export function skyIcon(w: Weather): IconName {
  switch (w.sky) {
    case "clear":
      return w.day ? "sun" : "moon";
    case "partly":
      return w.day ? "cloud-sun" : "cloud-moon";
    case "fog":
      return "fog";
    case "drizzle":
    case "rain":
      return "rain";
    case "snow":
      return "snow";
    case "storm":
      return "storm";
    default:
      return "cloud";
  }
}

async function load(lat: number, lon: number): Promise<Weather | null> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}` +
    "&current=temperature_2m,weather_code,is_day,cloud_cover,wind_speed_10m,wind_direction_10m&timezone=auto&forecast_days=1";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return null;
    const data = (await response.json()) as {
      utc_offset_seconds?: number;
      current?: {
        temperature_2m?: number;
        weather_code?: number;
        is_day?: number;
        cloud_cover?: number;
        wind_speed_10m?: number;
        wind_direction_10m?: number;
      };
    };
    const now = data.current;
    if (!now || typeof now.temperature_2m !== "number") return null;
    const code = now.weather_code ?? 3;
    // Meteorological direction is where the wind comes from: from the west (270°) it blows east.
    const from = (now.wind_direction_10m ?? 0) * (Math.PI / 180);
    return {
      temperature: now.temperature_2m,
      sky: skyOf(code),
      day: now.is_day !== 0,
      amount: amountOf(code),
      cloud: (now.cloud_cover ?? 0) / 100,
      windEast: -Math.sin(from) * (now.wind_speed_10m ?? 0),
      utcOffset: data.utc_offset_seconds ?? 0,
    };
  } catch (error) {
    console.warn("weather failed:", (error as Error).message);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function weatherAt(lat: number, lon: number): Promise<Weather | null> {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < FRESH_MS) return Promise.resolve(hit.weather);
  let request = pending.get(key);
  if (!request) {
    request = load(lat, lon).then((weather) => {
      pending.delete(key);
      if (weather) cache.set(key, { at: Date.now(), weather });
      return weather ?? hit?.weather ?? null;
    });
    pending.set(key, request);
  }
  return request;
}

/** The weather at `station()`'s city, null until known (or for a station without coordinates). */
export function useWeather(station: () => Station): () => Weather | null {
  const value = signal<Weather | null>(null);
  effect(() => {
    const s = station();
    if (!Number.isFinite(s.lat) || !Number.isFinite(s.lon)) {
      value.set(null);
      return;
    }
    // Nothing shows the weather behind the app: it is asked again on the way back (the cache spares a fresh one).
    if (lifecycle() === "background") return;
    let live = true;
    const refresh = () =>
      weatherAt(s.lat, s.lon).then((w) => {
        if (live) value.set(w);
      });
    refresh();
    const id = setInterval(refresh, FRESH_MS);
    cleanup(() => {
      live = false;
      clearInterval(id);
    });
  });
  return () => value();
}

// A clock that ticks on the minute, running while something reads it.
const minute = signal(Date.now());
let readers = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
function tick() {
  minute.set(Date.now());
  timer = setTimeout(tick, 60000 - (Date.now() % 60000) + 50);
}
function stopClock() {
  clearTimeout(timer);
  timer = undefined;
}
// Behind the app the clock stops, so the globe's sun and the clocks are not drawn again for no one; it catches up
// on the way back.
effect(() => {
  if (lifecycle() === "background") stopClock();
  else if (readers && !timer) tick();
});

/** The time now in ms, moving on with each minute while the calling component lives. */
export function useMinute(): () => number {
  if (readers++ === 0 && lifecycle() !== "background") tick();
  cleanup(() => {
    if (--readers === 0) stopClock();
  });
  return () => minute();
}

/** The place's time as HH:MM, moving on with the minute. */
export function useLocalTime(weather: () => Weather | null): () => string | null {
  const now = useMinute();
  return () => {
    const w = weather();
    if (!w) return null;
    const d = new Date(now() + w.utcOffset * 1000);
    return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
  };
}
