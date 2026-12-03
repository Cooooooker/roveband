// Where the sun is overhead, and the night as a cap on the globe. The solar formulas are NOAA's, as ported in
// mapbox/leaflet-terminator (ISC) after Mike Bostock's d3 solar terminator: accurate to well under a degree.
import { RAD } from "./projection";

const DEG = 180 / Math.PI;

const meanObliquity = (t: number) => (23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - 0.001813 * t))) / 60) / 60) * RAD;
const obliquityCorrection = (t: number) => meanObliquity(t) + 0.00256 * Math.cos((125.04 - 1934.136 * t) * RAD) * RAD;
const meanAnomaly = (t: number) => (357.52911 + t * (35999.05029 - 0.0001537 * t)) * RAD;
const eccentricity = (t: number) => 0.016708634 - t * (0.000042037 + 0.0000001267 * t);

function meanLongitude(t: number): number {
  const l = (280.46646 + t * (36000.76983 + 0.0003032 * t)) % 360;
  return (l < 0 ? l + 360 : l) * RAD;
}

function equationOfCenter(t: number): number {
  const m = meanAnomaly(t);
  return (Math.sin(m) * (1.914602 - t * (0.004817 + 0.000014 * t)) + Math.sin(2 * m) * (0.019993 - 0.000101 * t) + 0.000289 * Math.sin(3 * m)) * RAD;
}

function declination(t: number): number {
  const apparent = meanLongitude(t) + equationOfCenter(t) - (0.00569 + 0.00478 * Math.sin((125.04 - 1934.136 * t) * RAD)) * RAD;
  return Math.asin(Math.sin(obliquityCorrection(t)) * Math.sin(apparent));
}

/** In radians: how far the true sun runs ahead of the mean sun. */
function equationOfTime(t: number): number {
  const e = eccentricity(t);
  const m = meanAnomaly(t);
  const l = meanLongitude(t);
  const y = Math.tan(obliquityCorrection(t) / 2) ** 2;
  return y * Math.sin(2 * l) - 2 * e * Math.sin(m) + 4 * e * y * Math.sin(m) * Math.cos(2 * l) - 0.5 * y * y * Math.sin(4 * l) - 1.25 * e * e * Math.sin(2 * m);
}

/** The point where the sun is overhead at `ms` (UTC milliseconds), in degrees. */
export function subsolarPoint(ms: number): { lon: number; lat: number } {
  const t = (ms - Date.UTC(2000, 0, 1, 12)) / 864e5 / 36525;
  const dayStart = Math.floor(ms / 864e5) * 864e5;
  const lon = ((dayStart - ms) / 864e5) * 360 - 180 - equationOfTime(t) * DEG;
  return { lon: ((((lon + 180) % 360) + 360) % 360) - 180, lat: declination(t) * DEG };
}

/**
 * A small circle `radius` degrees around (`lon`, `lat`), as a ring in the land rings' form ([lon*10, lat*10, ...]):
 * the night is the cap of 90° around the point opposite the sun; narrower caps are the twilights inside it.
 */
export function capRing(lon: number, lat: number, radius: number, steps = 120): number[] {
  const p = lat * RAD;
  const l = lon * RAD;
  const d = radius * RAD;
  const ring: number[] = [];
  for (let i = 0; i < steps; i++) {
    const bearing = (i / steps) * 2 * Math.PI;
    const lat2 = Math.asin(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(bearing));
    const lon2 = l + Math.atan2(Math.sin(bearing) * Math.sin(d) * Math.cos(p), Math.cos(d) - Math.sin(p) * Math.sin(lat2));
    ring.push(lon2 * DEG * 10, lat2 * DEG * 10);
  }
  return ring;
}

/** The sun's height above the horizon at (`lon`, `lat`) at `ms` (UTC milliseconds), in degrees. */
export function sunElevation(ms: number, lon: number, lat: number): number {
  const sun = subsolarPoint(ms);
  const r = Math.PI / 180;
  const sin = Math.sin(lat * r) * Math.sin(sun.lat * r) + Math.cos(lat * r) * Math.cos(sun.lat * r) * Math.cos((lon - sun.lon) * r);
  return Math.asin(Math.max(-1, Math.min(1, sin))) / r;
}
