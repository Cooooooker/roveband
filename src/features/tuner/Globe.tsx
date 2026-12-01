// The world tuner: an orthographic Natural Earth globe, as seen from orbit where the platform draws shaders: a shader
// sphere (sea, glint, atmosphere), the land on a Canvas, a shader for the light (day and night, twilight, clouds), and
// the city lights and stations on top. Elsewhere one Canvas draws it all.
// Drag turns it by longitude and lands on the nearest station; a tap on a city tunes to it; arrows step the band.
import {
  Animated,
  AnimatedValue,
  Canvas,
  type CanvasRenderingContext2D,
  cleanup,
  colorScheme,
  Easing,
  effect,
  PanResponder,
  reduceMotion,
  Shader,
  shadersAvailable,
  signal,
  token,
  untracked,
  View,
} from "nsh";
import type { Station } from "../../data/stations";
import { CITY_LIGHTS } from "../../geo/cities";
import { LAND_DOTS, LAND_RINGS } from "../../geo/land";
import {
  easeOutCubic,
  frameOf,
  type Frame,
  GRATICULE,
  type GlobeView,
  lonDelta,
  project,
  RAD,
  ringOutline,
  visibleLines,
  wrapLon,
} from "../../geo/projection";
import { duration } from "../../ui/motion";
import { capRing, subsolarPoint } from "../../geo/sun";
import { useMinute } from "../../store/weather";
import { EARTH_BASE, EARTH_LIGHT, EARTH_LIGHT_STILL } from "./earth";
import { neighbor } from "./TuningRail";
import { SPIN_MS, takeSpin } from "./spin";
import { t } from "nsh/i18n";

/** Room around the sphere for the atmosphere's glow. */
const HALO = 16;
/**
 * The Canvas night as thin caps around the antisolar point, from the terminator (90°) inward through the twilights,
 * each adding a little darkness so the edge reads as a gradient. Never wider than 90°: a wider cap's outline could lie
 * wholly in view with its middle hidden, and the fill would cover the day instead.
 */
const NIGHT_LAYERS = Array.from({ length: 16 }, (_, i) => 90 - i * 1.2);
/** Each night layer's darkness: the dark globe needs more to tell night from its already dark day. */
const NIGHT_ALPHA = { dark: 0.06, light: 0.032 };
/** City lights twinkle in this many phases; a city's is fixed, so neighbors rarely flicker together. */
const PHASES = 6;
const TWINKLE_MS = 9000;

const TAP_SLOP = 7;
const MAX_TILT = 50;
const MAX_DRAG_TILT = 65;
const COAST_SECONDS = 0.22;

const tiltOf = (lat: number) => Math.max(-MAX_TILT, Math.min(MAX_TILT, lat * 0.8));

/** A token's color with an alpha, for gradient stops. */
function alpha(hex: string, a: number): string {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

export function Globe(props: {
  band: readonly Station[];
  current: Station;
  onTune: (station: Station) => void;
  /** The sphere's diameter cap, in points. */
  maxSize: number;
  /** Said after the tuned city's name on the globe: its temperature. */
  note?: string | null;
  /** `instrument`: the fixed dark palette of the desktop's panel; `atlas`: follows the appearance (a paper atlas in
   * light mode). */
  palette?: "instrument" | "atlas";
  testID?: string;
}) {
  const width = signal(0);
  const placed = (s: Station) => Number.isFinite(s.lon) && Number.isFinite(s.lat);
  const view = signal<GlobeView>(placed(props.current) ? { lon: props.current.lon, lat: tiltOf(props.current.lat) } : { lon: 0, lat: 20 });
  let frame = 0;
  let dragging = false;
  /** A release is already turning to the station it tunes. */
  let settling = false;
  let start: GlobeView = view();
  let touchStart = { x: 0, y: 0 };
  let signals: { x: number; y: number; station: Station }[] = [];

  const stopTween = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  };

  /** Turns to a station; `ms` lets a throw end at its own pace. */
  function turnTo(station: Station, ms: number = duration.globe, lap = false) {
    stopTween();
    if (!placed(station)) return;
    const from = view();
    const to = { lon: station.lon, lat: tiltOf(station.lat) };
    if (reduceMotion()) {
      view.set(to);
      return;
    }
    const short = lonDelta(from.lon, to.lon);
    // A shuffle makes one extra full turn in the direction it was going, then decelerates onto the city.
    const dLon = lap ? short + (short >= 0 ? 360 : -360) : short;
    const dLat = to.lat - from.lat;
    const began = performance.now();
    const step = () => {
      const t = Math.min(1, (performance.now() - began) / ms);
      const u = lap ? 1 - Math.pow(1 - t, 4) : easeOutCubic(t);
      view.set({ lon: wrapLon(from.lon + dLon * u), lat: from.lat + dLat * u });
      frame = t < 1 ? requestAnimationFrame(step) : 0;
    };
    frame = requestAnimationFrame(step);
  }

  // Each new station turns the globe to it, from wherever it is.
  effect(() => {
    const station = props.current;
    untracked(() => {
      const spin = takeSpin();
      if (!dragging && !settling) turnTo(station, spin ? SPIN_MS : duration.globe, spin);
      settling = false;
    });
  });

  const nearest = (lon: number) =>
    props.band.reduce((best, s) => (Math.abs(lonDelta(lon, s.lon)) < Math.abs(lonDelta(lon, best.lon)) ? s : best), props.band[0]);

  const stepBand = (direction: 1 | -1) => {
    props.onTune(neighbor(props.band, props.current, direction));
  };

  // 1:1 under the finger: near the middle the land stays under the fingertip.
  const degreesPerPoint = () => 57.3 / Math.max(60, Math.min(width(), props.maxSize + HALO * 2) / 2 - HALO);

  const pan = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 4 || Math.abs(g.dy) > 4,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      stopTween();
      dragging = true;
      start = view();
      touchStart = { x: e.locationX, y: e.locationY };
    },
    onPanResponderMove: (_, g) => {
      const k = degreesPerPoint();
      view.set({ lon: wrapLon(start.lon - g.dx * k), lat: Math.max(-MAX_DRAG_TILT, Math.min(MAX_DRAG_TILT, start.lat + g.dy * k)) });
    },
    onPanResponderRelease: (_, g) => {
      dragging = false;
      if (Math.abs(g.dx) < TAP_SLOP && Math.abs(g.dy) < TAP_SLOP) {
        const hit = signals
          .map((s) => ({ ...s, d: Math.hypot(s.x - touchStart.x, s.y - touchStart.y) }))
          .filter((s) => s.d < 16)
          .sort((a, b) => a.d - b.d)[0];
        if (hit && hit.station.id !== props.current.id) props.onTune(hit.station);
        else turnTo(props.current);
        return;
      }
      // A throw coasts on with its speed (points per second) and settles on the nearest station there.
      const coast = Math.max(-90, Math.min(90, g.vx * COAST_SECONDS * degreesPerPoint()));
      const target = nearest(wrapLon(view().lon - coast));
      const travel = Math.abs(lonDelta(view().lon, target.lon));
      const ms = Math.min(720, Math.max(duration.base, duration.base + travel * 4));
      turnTo(target, ms);
      if (target.id !== props.current.id) {
        settling = true;
        props.onTune(target);
      }
    },
    onPanResponderTerminate: () => {
      dragging = false;
      turnTo(props.current);
    },
  });

  // Every color of the Canvas-only globe comes from one palette of tokens, picked per surface.
  const c = (name: string) => token(`${props.palette === "atlas" ? "atlas" : "globe"}-${name}` as Parameters<typeof token>[0]) as string;
  const earthColor = (name: string) => String(token(`earth-${name}` as Parameters<typeof token>[0]));
  // The dark appearance looks at the Earth from orbit; the light one keeps the paper atlas, which reads better on a
  // light page. Marks over the orbital globe take the dark palette.
  const orbital = () => shadersAvailable() && colorScheme() === "dark";
  const markColor = (name: string) => (orbital() ? String(token(`globe-${name}` as Parameters<typeof token>[0])) : c(name));

  const now = useMinute();

  // The sun moves once a minute, the globe on every frame of a drag: what depends only on the time is worked out per
  // minute, so a frame only projects.
  let skyAt = -1;
  let sky = { sunAt: subsolarPoint(Date.now()), caps: [] as number[][], edge: [] as number[], nightCities: [] as number[] };
  const skyFor = (time: number) => {
    if (time === skyAt) return sky;
    skyAt = time;
    const sunAt = subsolarPoint(time);
    const anti = { lon: sunAt.lon + 180, lat: -sunAt.lat };
    const sinSunLat = Math.sin(sunAt.lat * RAD);
    const cosSunLat = Math.cos(sunAt.lat * RAD);
    // Cities in the dark as [lon, lat, size, darkness, phase, ...]: off at -1° of sun, full by -8°.
    const nightCities: number[] = [];
    for (let i = 0; i < CITY_LIGHTS.length; i += 3) {
      const lon = CITY_LIGHTS[i] / 10;
      const lat = CITY_LIGHTS[i + 1] / 10;
      const altitude = Math.cos(lat * RAD) * cosSunLat * Math.cos((lon - sunAt.lon) * RAD) + Math.sin(lat * RAD) * sinSunLat;
      const dark = Math.min(1, Math.max(0, (-0.017 - altitude) / 0.122));
      if (dark > 0.05) nightCities.push(lon, lat, CITY_LIGHTS[i + 2], dark, (i / 3) % PHASES);
    }
    sky = {
      sunAt,
      caps: NIGHT_LAYERS.map((radius) => capRing(anti.lon, anti.lat, radius)),
      edge: capRing(anti.lon, anti.lat, 90),
      nightCities,
    };
    return sky;
  };

  // City lights breathe natively: one looping value, read through each phase's curve, so no frame runs JavaScript.
  // Large cities glow steadily, small towns flicker faster and deeper.
  const twinkle = new AnimatedValue(0);
  effect(() => {
    if (reduceMotion()) return;
    const loop = Animated.loop(Animated.timing(twinkle, { toValue: 1, duration: TWINKLE_MS, easing: Easing.linear }));
    loop.start();
    cleanup(() => loop.stop());
  });
  const flicker = [1, 2, 3].map((size) =>
    [1, 2, 3].map((level) =>
      Array.from({ length: PHASES }, (_, phase) => {
        const k = level / 3;
        const low = [0.35, 0.55, 0.75][size - 1];
        if (reduceMotion()) return { halo: 0.22 * k, core: k };
        const wave = twinkle.mul([4, 5, 6, 7, 9, 11][phase] + (3 - size) * 2).add(phase / PHASES).mod(1);
        const curve = (top: number) =>
          wave.interpolate({ inputRange: [0, 0.5, 1], outputRange: [top * low, top, top * low], easing: Easing.inOut(Easing.sin) });
        return { halo: curve(0.24 * k), core: curve(k) };
      }),
    ),
  );

  const outlines = (f: Frame) => {
    const out: number[][] = [];
    for (const ring of LAND_RINGS) {
      const pts = ringOutline(ring, f);
      if (pts) out.push(pts);
    }
    return out;
  };
  const tracePath = (cx: CanvasRenderingContext2D, C: number, R: number, rings: number[][]) => {
    cx.beginPath();
    for (const pts of rings) {
      cx.moveTo(C + pts[0] * R, C + pts[1] * R);
      for (let i = 2; i < pts.length; i += 2) cx.lineTo(C + pts[i] * R, C + pts[i + 1] * R);
      cx.closePath();
    }
  };

  /** The shaders' inputs: the sun in view space, the view, and the Earth's colors. */
  const earth = () => {
    const v = view();
    const f = frameOf(v);
    const { sunAt } = skyFor(now());
    const s = project(f, sunAt.lon, sunAt.lat);
    const half = side() / 2;
    const R = Math.max(1, half - HALO);
    return {
      sun: [s.x, s.y, s.z, 0],
      frame: [v.lon * RAD, f.sin0, f.cos0, R / Math.max(1, half)],
      ocean: earthColor("ocean"),
      deep: earthColor("deep"),
      glint: earthColor("glint"),
      // Over the atlas the light is paler: a cool slate night, white clouds and haze.
      ...(orbital()
        ? {
            air: earthColor("air"),
            night: alpha(earthColor("night"), 0.82),
            dusk: alpha(earthColor("dusk"), 0.13),
            cloud: alpha(earthColor("cloud"), 0.72),
            ice: alpha(earthColor("ice"), 0.5),
            clouds: 0.5,
            shadow: 0.08,
          }
        : {
            air: c("glow"),
            night: alpha(c("night"), 0.5),
            dusk: alpha(c("dusk"), 0.14),
            cloud: alpha(c("glow"), 0.92),
            ice: alpha(c("glow"), 0.55),
            clouds: 0.75,
            shadow: 0.2,
          }),
      halo: HALO / R,
    };
  };

  /** The land of the orbital globe: lit from the sun, with a faint coast. */
  const drawLand = (cx: CanvasRenderingContext2D, size: { width: number; height: number }) => {
    const v = view();
    const f = frameOf(v);
    const { sunAt } = skyFor(now());
    const sun = project(f, sunAt.lon, sunAt.lat);
    const C = size.width / 2;
    const R = C - HALO;
    if (R <= 10) return;
    const rings = outlines(f);
    const lx = C + sun.x * R * 0.55;
    const ly = C + sun.y * R * 0.55;
    const shade = cx.createRadialGradient(lx, ly, R * 0.05, lx, ly, R * 1.3);
    shade.addColorStop(0, earthColor("land-lit"));
    shade.addColorStop(0.6, earthColor("land"));
    shade.addColorStop(1, earthColor("land"));
    tracePath(cx, C, R, rings);
    cx.fillStyle = shade;
    cx.fill();
    // The coast, inside the land and short of the limb, where an outline follows the edge rather than a coast.
    cx.save();
    cx.beginPath();
    cx.arc(C, C, R - 0.8, 0, Math.PI * 2);
    cx.clip();
    tracePath(cx, C, R, rings);
    cx.clip();
    cx.strokeStyle = alpha(earthColor("land-lit"), 0.25);
    cx.lineWidth = 1.2;
    cx.stroke();
    cx.restore();
  };

  /** City lights, stations and the tuned city's label: above the night, so it never dims them. */
  const marks = (cx: CanvasRenderingContext2D, C: number, R: number, f: Frame, paint: (name: string) => string) => {
    const { sunAt, nightCities } = skyFor(now());
    const city = paint("city");
    const buckets = new Map<number, number[]>();
    for (let i = 0; i < nightCities.length; i += 5) {
      const p = project(f, nightCities[i], nightCities[i + 1]);
      if (p.z < 0.08) continue;
      const level = Math.min(3, Math.ceil(nightCities[i + 3] * Math.min(1, (p.z - 0.08) * 4) * 3));
      if (level < 1) continue;
      const key = ((nightCities[i + 2] - 1) * 3 + level - 1) * PHASES + nightCities[i + 4];
      const pts = buckets.get(key);
      if (pts) pts.push(C + p.x * R, C + p.y * R);
      else buckets.set(key, [C + p.x * R, C + p.y * R]);
    }
    const spread = colorScheme() === "dark" ? 1.2 : 0.4;
    cx.fillStyle = city;
    for (const [key, pts] of buckets) {
      const phase = key % PHASES;
      const level = (Math.floor(key / PHASES) % 3) + 1;
      const size = Math.floor(key / PHASES / 3) + 1;
      const glow = flicker[size - 1][level - 1][phase];
      for (const [radius, a] of [
        [1.6 + size * spread, glow.halo],
        [0.5 + size * 0.32, glow.core],
      ] as const) {
        cx.globalAlpha = a;
        cx.beginPath();
        for (let i = 0; i < pts.length; i += 2) {
          cx.moveTo(pts[i] + radius, pts[i + 1]);
          cx.arc(pts[i], pts[i + 1], radius, 0, Math.PI * 2);
        }
        cx.fill();
      }
    }
    cx.globalAlpha = 1;

    // Stations: a dot per city facing the viewer, named when near the middle.
    const current = props.current;
    const seen = new Set<string>();
    // The tuned city's label is laid out first, as it will be drawn, so the other names keep clear of it.
    const tp = project(f, current.lon, current.lat);
    const tuned = (() => {
      if (!placed(current) || tp.z <= 0.05) return null;
      const x = C + tp.x * R;
      const y = C + tp.y * R;
      cx.font = "600 12px system-ui";
      const note = props.note ?? "";
      const nameWidth = cx.measureText(current.city).width;
      const noteWidth = note ? cx.measureText(note).width : 0;
      const glyph = 12;
      const total = nameWidth + 6 + glyph + (note ? 4 + noteWidth : 0);
      const toLeft = x > C + R * 0.35;
      const left = toLeft ? x - 44 - total : x + 44;
      return { x, y, note, nameWidth, glyph, toLeft, left, baseline: y - 30, total };
    })();
    const taken: [number, number, number, number][] = tuned
      ? [
          [tuned.x - 16, tuned.y - 16, 32, 32],
          [tuned.toLeft ? tuned.x - 64 : tuned.x + 16, tuned.y - 26, 48, 28],
          [tuned.left - 4, tuned.baseline - 15, tuned.total + 8, 20],
        ]
      : [];
    const free = (x: number, y: number, w: number, h: number) =>
      taken.every(([a, b, c, d]) => x + w < a || a + c < x || y + h < b || b + d < y);
    const found: typeof signals = [];
    cx.font = "10px system-ui";
    for (const station of props.band) {
      const key = `${station.lon},${station.lat}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const p = project(f, station.lon, station.lat);
      if (p.z < 0.08) continue;
      const x = C + p.x * R;
      const y = C + p.y * R;
      found.push({ x, y, station });
      // A station in the dark keeps a faint glow, as a lit city does.
      const dark = Math.cos(station.lat * RAD) * Math.cos(sunAt.lat * RAD) * Math.cos((station.lon - sunAt.lon) * RAD) + Math.sin(station.lat * RAD) * Math.sin(sunAt.lat * RAD) < -0.1;
      if (dark) {
        cx.fillStyle = alpha(city, 0.3);
        cx.beginPath();
        cx.arc(x, y, 7, 0, Math.PI * 2);
        cx.fill();
      }
      cx.fillStyle = paint("signal");
      cx.beginPath();
      cx.arc(x, y, 3, 0, Math.PI * 2);
      cx.fill();
      const isCurrentCity = station.lon === current.lon && station.lat === current.lat;
      const labelWidth = cx.measureText(station.city).width;
      if (!isCurrentCity && p.z > 0.55 && free(x + 5, y - 16, labelWidth + 4, 14)) {
        taken.push([x + 5, y - 16, labelWidth + 4, 14]);
        cx.fillStyle = paint("label");
        cx.globalAlpha = Math.min(1, (p.z - 0.55) * 4);
        cx.fillText(station.city, x + 7, y - 6);
        cx.globalAlpha = 1;
      }
    }
    signals = found;

    // The tuned city: a ring, a leader and its name.
    if (tuned) {
      const { x, y, toLeft, note, nameWidth, glyph, left, baseline } = tuned;
      const target = paint("target");
      cx.strokeStyle = target;
      cx.lineWidth = 1;
      cx.beginPath();
      cx.arc(x, y, 13, 0, Math.PI * 2);
      cx.stroke();
      cx.fillStyle = target;
      cx.beginPath();
      cx.arc(x, y, 4, 0, Math.PI * 2);
      cx.fill();
      const dir = toLeft ? -1 : 1;
      cx.strokeStyle = alpha(target, 0.55);
      cx.beginPath();
      cx.moveTo(x + 16 * dir, y);
      cx.lineTo(x + 40 * dir, y - 24);
      cx.lineTo(x + 64 * dir, y - 24);
      cx.stroke();
      // Name, a sun or a moon for the city's day or night, then the temperature.
      const ink = paint("target-label");
      cx.fillStyle = ink;
      cx.font = "600 12px system-ui";
      cx.fillText(current.city, left, baseline);
      const gx = left + nameWidth + 6 + glyph / 2;
      const gy = baseline - 4;
      const sunUp =
        Math.cos(current.lat * RAD) * Math.cos(sunAt.lat * RAD) * Math.cos((current.lon - sunAt.lon) * RAD) +
          Math.sin(current.lat * RAD) * Math.sin(sunAt.lat * RAD) >
        -0.0145;
      cx.beginPath();
      if (sunUp) {
        cx.arc(gx, gy, 2.6, 0, Math.PI * 2);
        cx.fill();
        cx.strokeStyle = ink;
        cx.lineWidth = 1.1;
        cx.lineCap = "round";
        cx.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4;
          cx.moveTo(gx + Math.cos(a) * 4.2, gy + Math.sin(a) * 4.2);
          cx.lineTo(gx + Math.cos(a) * 5.6, gy + Math.sin(a) * 5.6);
        }
        cx.stroke();
      } else {
        cx.arc(gx, gy, 4.6, Math.PI * 0.3, Math.PI * 1.7, false);
        cx.arc(gx + 2.3, gy, 3.5, Math.PI * 1.58, Math.PI * 0.42, true);
        cx.closePath();
        cx.fill();
      }
      if (note) cx.fillText(note, gx + glyph / 2 + 4, baseline);
    }
  };

  const drawMarks = (cx: CanvasRenderingContext2D, size: { width: number; height: number }) => {
    const C = size.width / 2;
    const R = C - HALO;
    if (R > 10) marks(cx, C, R, frameOf(view()), markColor);
  };

  /**
   * The atlas globe. `whole` draws it all on this Canvas (where the platform draws no shaders); otherwise the light
   * shader and the marks layer above it draw the night, the twilight and the marks.
   */
  const drawAtlas = (cx: CanvasRenderingContext2D, size: { width: number; height: number }, whole: boolean) => {
    const v = view();
    const { sunAt, caps, edge } = skyFor(now());
    const sun = project(frameOf(v), sunAt.lon, sunAt.lat);
    const W = size.width;
    const C = W / 2;
    const R = C - HALO;
    if (R <= 10) return;
    const f = frameOf(v);
    const ocean = c("ocean");
    const deep = c("ocean-deep");
    const land = c("land");
    const lit = c("land-lit");

    // Atmosphere: a thin glow just outside the sphere, stronger toward the sun.
    const air = cx.createRadialGradient(C + sun.x * R * 0.1, C + sun.y * R * 0.1, R * 0.96, C, C, R + HALO);
    air.addColorStop(0, alpha(c("glow"), 0.3));
    air.addColorStop(0.35, alpha(c("glow"), 0.1));
    air.addColorStop(1, alpha(c("glow"), 0));
    cx.fillStyle = air;
    cx.beginPath();
    cx.arc(C, C, R + HALO, 0, Math.PI * 2);
    cx.fill();

    // Ocean, then the day: light centered under the real sun, so the lit hemisphere reads before any shading.
    const lx = C + sun.x * R * 0.55;
    const ly = C + sun.y * R * 0.55;
    const lift = Math.max(0, 0.4 + 0.6 * sun.z);
    const sea = cx.createRadialGradient(C, C, R * 0.1, C, C, R);
    sea.addColorStop(0, ocean);
    sea.addColorStop(1, deep);
    cx.fillStyle = sea;
    cx.beginPath();
    cx.arc(C, C, R, 0, Math.PI * 2);
    cx.fill();
    const day = cx.createRadialGradient(lx, ly, R * 0.05, lx, ly, R * 1.2);
    day.addColorStop(0, alpha(c("ocean-day"), 0.95 * lift));
    day.addColorStop(0.55, alpha(c("ocean-day"), 0.45 * lift));
    day.addColorStop(1, alpha(c("ocean-day"), 0));
    cx.fillStyle = day;
    cx.fill();

    // Graticule every 15°.
    cx.strokeStyle = c("grid");
    cx.globalAlpha = 0.22;
    cx.lineWidth = 0.7;
    cx.beginPath();
    for (const line of GRATICULE) {
      for (const pts of visibleLines(line, f)) {
        cx.moveTo(C + pts[0] * R, C + pts[1] * R);
        for (let i = 2; i < pts.length; i += 2) cx.lineTo(C + pts[i] * R, C + pts[i + 1] * R);
      }
    }
    cx.stroke();
    cx.globalAlpha = 1;

    // Land: one path, lit from the sun like the sea, with a hairline coast.
    const shade = cx.createRadialGradient(lx, ly, R * 0.05, lx, ly, R * 1.25);
    shade.addColorStop(0, lit);
    shade.addColorStop(0.55, land);
    shade.addColorStop(1, land);
    const rings = outlines(f);
    tracePath(cx, C, R, rings);
    cx.fillStyle = shade;
    cx.fill();
    // Clipped short of the limb: where land runs over the horizon its outline follows the edge, which is not coast.
    cx.save();
    cx.beginPath();
    cx.arc(C, C, R - 0.8, 0, Math.PI * 2);
    cx.clip();
    tracePath(cx, C, R, rings);
    cx.strokeStyle = alpha(c("coast"), 0.42);
    cx.lineWidth = 0.6;
    cx.stroke();
    cx.restore();

    // Dot texture over the land, fading toward the limb.
    cx.fillStyle = c("dot");
    cx.globalAlpha = 0.5;
    cx.beginPath();
    for (let i = 0; i < LAND_DOTS.length; i += 2) {
      const p = project(f, LAND_DOTS[i] / 10, LAND_DOTS[i + 1] / 10);
      if (p.z < 0.15) continue;
      const s = 0.7 + 0.6 * p.z;
      cx.rect(C + p.x * R - s / 2, C + p.y * R - s / 2, s, s);
    }
    cx.fill();
    cx.globalAlpha = 1;

    if (whole) {
      // Night: the cap of 90° around the point opposite the sun, darker through the civil and nautical twilights.
      const night = c("night");
      const anti = { lon: sunAt.lon + 180, lat: -sunAt.lat };
      const scheme = colorScheme();
      for (const cap of caps) {
        const pts = ringOutline(cap, f);
        cx.fillStyle = alpha(night, NIGHT_ALPHA[scheme]);
        cx.beginPath();
        if (pts) {
          cx.moveTo(C + pts[0] * R, C + pts[1] * R);
          for (let i = 2; i < pts.length; i += 2) cx.lineTo(C + pts[i] * R, C + pts[i + 1] * R);
          cx.closePath();
        } else if (project(f, anti.lon, anti.lat).z > 0) {
          cx.arc(C, C, R, 0, Math.PI * 2);
        }
        cx.fill();
      }

      // The terminator: a soft amber haze, fading toward the limb so it bends with the sphere instead of cutting it
      // like a straight line when the sun is to one side.
      const fades = [0.25, 0.6, 1];
      const segments: number[][] = [[], [], []];
      let prev: { x: number; y: number; z: number } | null = null;
      for (let i = 0; i <= edge.length; i += 2) {
        const p = project(f, edge[i % edge.length] / 10, edge[(i + 1) % edge.length] / 10);
        if (prev && prev.z > 0 && p.z > 0) {
          const z = Math.min(prev.z, p.z);
          segments[z < 0.25 ? 0 : z < 0.55 ? 1 : 2].push(C + prev.x * R, C + prev.y * R, C + p.x * R, C + p.y * R);
        }
        prev = p;
      }
      cx.save();
      cx.beginPath();
      cx.arc(C, C, R, 0, Math.PI * 2);
      cx.clip();
      cx.lineCap = "round";
      const bright = scheme === "dark";
      for (const [width, a] of [
        [R * (bright ? 0.12 : 0.07), bright ? 0.055 : 0.035],
        [R * (bright ? 0.04 : 0.025), bright ? 0.085 : 0.06],
      ] as [number, number][]) {
        cx.lineWidth = width;
        for (let k = 0; k < 3; k++) {
          const seg = segments[k];
          if (!seg.length) continue;
          cx.strokeStyle = alpha(c("dusk"), a * fades[k]);
          cx.beginPath();
          for (let i = 0; i < seg.length; i += 4) {
            cx.moveTo(seg[i], seg[i + 1]);
            cx.lineTo(seg[i + 2], seg[i + 3]);
          }
          cx.stroke();
        }
      }
      cx.restore();

    }

    // Volume: the limb darkens all round, a soft highlight sits under the sun when it faces us, and a rim of
    // light catches the edge toward it (strongest when the sun is behind the globe).
    // Centered toward the sun: the far edge, on the night side, darkens most; the edge facing the sun barely does.
    const limb = cx.createRadialGradient(C + sun.x * R * 0.3, C + sun.y * R * 0.3, R * 0.55, C + sun.x * R * 0.3, C + sun.y * R * 0.3, R * 1.3);
    limb.addColorStop(0, alpha(deep, 0));
    limb.addColorStop(1, alpha(deep, 0.6));
    cx.fillStyle = limb;
    cx.beginPath();
    cx.arc(C, C, R, 0, Math.PI * 2);
    cx.fill();
    if (sun.z > 0) {
      const hx = C + sun.x * R * 0.55;
      const hy = C + sun.y * R * 0.55;
      const shine = cx.createRadialGradient(hx, hy, 0, hx, hy, R * 0.7);
      shine.addColorStop(0, alpha(c("glow"), 0.2 * sun.z));
      shine.addColorStop(0.5, alpha(c("glow"), 0.06 * sun.z));
      shine.addColorStop(1, alpha(c("glow"), 0));
      cx.fillStyle = shine;
      cx.fill();
    }
    cx.strokeStyle = alpha(c("rim"), 0.3);
    cx.lineWidth = 1;
    cx.stroke();

    if (whole) marks(cx, C, R, f, c);
  };
  const drawFlat = (cx: CanvasRenderingContext2D, size: { width: number; height: number }) => drawAtlas(cx, size, true);
  const drawAtlasBase = (cx: CanvasRenderingContext2D, size: { width: number; height: number }) => drawAtlas(cx, size, false);

  const side = () => Math.min(width(), props.maxSize + HALO * 2);
  const layer = { position: "absolute" as const, left: 0, top: 0, right: 0, bottom: 0, pointerEvents: "none" as const };
  return (
    <View class="w-full items-center" onLayout={({ bounds }) => width.set(bounds.size.width)}>
      <View
        {...pan.panHandlers}
        testID={props.testID}
        focusable
        role="adjustable"
        accessibilityLabel={t("tuner.globe")}
        accessibilityValue={{ text: t("tuner.globeValue", { name: props.current.name, city: props.current.city }) }}
        accessibilityActions={[
          { name: "increment", label: t("tuner.nextChannel") },
          { name: "decrement", label: t("tuner.prevChannel") },
        ]}
        onAccessibilityAction={(e) => stepBand(e.actionName === "increment" ? 1 : -1)}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") stepBand(1);
          else if (e.key === "ArrowLeft") stepBand(-1);
        }}
        class="rounded-full focus-visible:ring-2 focus-visible:ring-ring"
        style={{ width: side(), height: side() }}
      >
        <If when={shadersAvailable()} else={<Canvas style={layer} draw={drawFlat} />}>
          <If when={orbital()} else={<Canvas style={layer} draw={drawAtlasBase} />}>
            <Shader source={EARTH_BASE} uniforms={earth()} accessibilityElementsHidden style={layer} />
            <Canvas style={layer} draw={drawLand} />
          </If>
          <Shader
            source={reduceMotion() ? EARTH_LIGHT_STILL : EARTH_LIGHT}
            uniforms={earth()}
            accessibilityElementsHidden
            style={layer}
          />
          <Canvas style={layer} draw={drawMarks} />
        </If>
      </View>
    </View>
  );
}
