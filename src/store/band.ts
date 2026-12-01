// The tuning band on the globe: the curated stations, plus favorites found elsewhere that know where they are.
import { computed } from "nsh";
import { type Station, STATIONS } from "../data/stations";
import { favoriteStations } from "./library";
import { currentStation } from "./player";

const placed = (s: Station) => Number.isFinite(s.lon) && Number.isFinite(s.lat);

export const tuningBand = computed<readonly Station[]>(() => {
  const ids = new Set(STATIONS.map((s) => s.id));
  const extra = [...favoriteStations(), currentStation()].filter((s) => placed(s) && !ids.has(s.id) && (ids.add(s.id), true));
  return extra.length ? [...STATIONS, ...extra] : STATIONS;
});

/** Whether a station can be shown on the globe. */
export const isPlaced = placed;
