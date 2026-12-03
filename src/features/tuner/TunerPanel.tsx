// The tuner's header pieces Discover composes on each platform: the station's coordinates and the city's rising title.
import { createMotion, effect, reduceMotion, untracked } from "nsh";
import type { Station } from "../../data/stations";
import { distance, duration, easing } from "../../ui/motion";
import { placeOf } from "../../data/station-text";

/** "22.3°N 114.2°E", or nothing for a station without a place on the map. */
export function latLon(s: Station): string {
  if (!Number.isFinite(s.lat) || !Number.isFinite(s.lon)) return "";
  return `${Math.abs(s.lat).toFixed(1)}°${s.lat >= 0 ? "N" : "S"} ${Math.abs(s.lon).toFixed(1)}°${s.lon >= 0 ? "E" : "W"}`;
}

export function coordinates(s: Station): string {
  const at = latLon(s);
  return at ? `${placeOf(s)}　${at}` : placeOf(s);
}

/** A title that rises into place, fading in, whenever its text changes. */
export function useRisingTitle(text: () => string) {
  const title = createMotion();
  let last = text();
  effect(() => {
    const now = text();
    untracked(() => {
      if (now === last || reduceMotion()) return;
      last = now;
      title.opacity.set(0);
      title.translateY.set(distance.label * 2);
      title.opacity.timing(1, { duration: duration.base, easing: easing.enter });
      title.translateY.timing(0, { duration: duration.base, easing: easing.enter });
    });
  });
  return title;
}
