// Where the listener is, found once on the first launch: the device's location with the permission, else the
// network's. The first launch opens on the station nearest to it, and the tuner marks that station after.
import { signal, Storage } from "nsh";
import { FIRST_STATION_ID, type Station, STATIONS } from "../data/stations";
import { deviceLocation } from "./media";
import { currentStation, tune } from "./player";

const KEY = "roveband.place";
/** Long enough for the system's prompt to be answered; the network's location takes over after. */
const DEVICE_WAIT_MS = 15000;
const NETWORK_WAIT_MS = 8000;

type Place = { lat: number; lon: number };

const place = signal<Place | null>(null);

const RAD = Math.PI / 180;
const distance = (a: Place, b: Place) => {
  const h =
    Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 +
    Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lon - a.lon) * RAD) / 2) ** 2;
  return 2 * Math.asin(Math.min(1, Math.sqrt(h)));
};

/** The curated station nearest to the listener, once their place is known. */
export function nearestStation(): Station | null {
  const at = place();
  if (!at) return null;
  return STATIONS.reduce<Station | null>((best, s) => (!best || distance(at, s) < distance(at, best) ? s : best), null);
}

const within = <T>(promise: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([promise, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);

/** The network's idea of where it is (ipwho.is, no key): the city its address belongs to, which may be far off. */
async function networkLocation(): Promise<Place | null> {
  try {
    const response = await within(fetch("https://ipwho.is/?fields=success,latitude,longitude"), NETWORK_WAIT_MS);
    if (!response?.ok) return null;
    const body = (await response.json()) as { success?: boolean; latitude?: number; longitude?: number };
    return body.success && Number.isFinite(body.latitude) && Number.isFinite(body.longitude)
      ? { lat: body.latitude as number, lon: body.longitude as number }
      : null;
  } catch {
    return null;
  }
}

export async function loadPlace() {
  try {
    const kept = JSON.parse((await Storage.getItem(KEY)) ?? "null") as Place | null;
    if (kept && Number.isFinite(kept.lat) && Number.isFinite(kept.lon)) place.set(kept);
  } catch {
    // Nothing kept yet.
  }
}

/** On the first launch: finds the listener and tunes the station nearest to them, unless they tuned one already. */
export async function locateOnFirstLaunch() {
  const found = (await within(deviceLocation(), DEVICE_WAIT_MS)) ?? (await networkLocation());
  if (!found) return;
  place.set(found);
  Storage.setItem(KEY, JSON.stringify(found)).catch((error) => console.warn("could not keep the place:", error));
  const nearest = nearestStation();
  if (nearest && currentStation().id === FIRST_STATION_ID) tune(nearest);
}
