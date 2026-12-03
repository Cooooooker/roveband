// Orthographic projection of the globe, in unit-disc coordinates: x right, y down, z toward the viewer.
export const RAD = Math.PI / 180;

/** Longitude folded into [-180, 180). */
export const wrapLon = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;

/** The point of the globe facing the viewer. */
export interface GlobeView {
  lon: number;
  lat: number;
}

export interface Projected {
  x: number;
  y: number;
  z: number;
}

/** A view's trigonometry, computed once per frame. */
export interface Frame {
  lon0: number;
  sin0: number;
  cos0: number;
}

export const frameOf = (view: GlobeView): Frame => ({
  lon0: view.lon * RAD,
  sin0: Math.sin(view.lat * RAD),
  cos0: Math.cos(view.lat * RAD),
});

export function project(frame: Frame, lon: number, lat: number): Projected {
  const l = lon * RAD - frame.lon0;
  const p = lat * RAD;
  const cosP = Math.cos(p);
  const sinP = Math.sin(p);
  const cosL = Math.cos(l);
  return {
    x: cosP * Math.sin(l),
    y: -(frame.cos0 * sinP - frame.sin0 * cosP * cosL),
    z: frame.sin0 * sinP + frame.cos0 * cosP * cosL,
  };
}

const LIMB_STEP = 6 * RAD;

/**
 * One land ring as a closed outline on the disc. Hidden stretches run along the limb at the azimuth of the hidden
 * points, so a filled ring stays closed without clipping it against the horizon. Null when the ring is all hidden.
 */
export function ringOutline(ring: readonly number[], frame: Frame): number[] | null {
  const n = ring.length / 2;
  const out: number[] = [];
  let anyVisible = false;
  let prevLimb: number | null = null;
  const pushLimb = (angle: number) => {
    if (prevLimb !== null) {
      // Walk the short way round so the outline hugs the limb instead of cutting a chord.
      let delta = angle - prevLimb;
      if (delta > Math.PI) delta -= 2 * Math.PI;
      if (delta < -Math.PI) delta += 2 * Math.PI;
      const steps = Math.floor(Math.abs(delta) / LIMB_STEP);
      for (let s = 1; s <= steps; s++) {
        const a = prevLimb + (delta * s) / (steps + 1);
        out.push(Math.cos(a), Math.sin(a));
      }
    }
    out.push(Math.cos(angle), Math.sin(angle));
    prevLimb = angle;
  };
  let p = project(frame, ring[0] / 10, ring[1] / 10);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const q = project(frame, ring[j * 2] / 10, ring[j * 2 + 1] / 10);
    if (p.z >= 0) {
      anyVisible = true;
      out.push(p.x, p.y);
      prevLimb = null;
    } else {
      pushLimb(Math.atan2(p.y, p.x));
    }
    if (p.z >= 0 !== q.z >= 0) {
      const t = p.z / (p.z - q.z);
      const x = p.x + (q.x - p.x) * t;
      const y = p.y + (q.y - p.y) * t;
      const angle = Math.atan2(y, x);
      if (p.z >= 0) {
        out.push(Math.cos(angle), Math.sin(angle));
        prevLimb = angle;
      } else {
        pushLimb(angle);
        prevLimb = null;
      }
    }
    p = q;
  }
  return anyVisible ? out : null;
}

/** Visible stretches of a line of the graticule, as polylines on the disc. */
export function visibleLines(points: readonly [number, number][], frame: Frame): number[][] {
  const lines: number[][] = [];
  let current: number[] | null = null;
  for (const [lon, lat] of points) {
    const p = project(frame, lon, lat);
    if (p.z > 0.02) {
      current ??= [];
      current.push(p.x, p.y);
    } else if (current) {
      if (current.length >= 4) lines.push(current);
      current = null;
    }
  }
  if (current && current.length >= 4) lines.push(current);
  return lines;
}

function lineSamples(): [number, number][][] {
  const lines: [number, number][][] = [];
  for (let lon = -180; lon < 180; lon += 15) {
    const line: [number, number][] = [];
    for (let lat = -72; lat <= 72; lat += 4) line.push([lon, lat]);
    lines.push(line);
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    const line: [number, number][] = [];
    for (let lon = -180; lon <= 180; lon += 4) line.push([lon, lat]);
    lines.push(line);
  }
  return lines;
}

/** Meridians and parallels every 15°. */
export const GRATICULE = lineSamples();

/** The shortest signed longitude step from `from` to `to`. */
export const lonDelta = (from: number, to: number) => wrapLon(to - from);

/** Ease-out cubic, the globe's settle. */
export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

/** Great-circle distance in kilometres (haversine, on a 6371 km sphere). */
export function distanceKm(a: { lon: number; lat: number }, b: { lon: number; lat: number }): number {
  const h = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lon - a.lon) * RAD) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}
