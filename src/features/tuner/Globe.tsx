// The world tuner: an orthographic Natural Earth globe, as seen from orbit where the platform draws shaders: a shader
// sphere (sea, glint, atmosphere), the land on a Canvas, a shader for the light (day and night, twilight, clouds), and
// the city lights and stations on top. Elsewhere one Canvas draws it all.
// It turns like a tuning dial. Dragging only looks around: the station under the middle is the cursor (its ring and
// name, a tick as it changes), and nothing changes what plays. Holding still on it fills a lock ring and tunes it; so
// does a tap on its name or on a city. Away from the tuned station a signal line runs back to it, whose end turns the
// globe home. Crowded cities fan out under the cursor. Pinch, double-tap or Control-scroll zooms in.
import {
  Animated,
  AnimatedValue,
  batch,
  Canvas,
  type CanvasRenderingContext2D,
  cleanup,
  colorScheme,
  computed,
  createAnimatedValue,
  Easing,
  effect,
  PanResponder,
  platform,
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
import { Haptics } from "nsh/mobile";
import { duration, isPhone, loopRate, unseen } from "../../ui/motion";
import { capRing, subsolarPoint } from "../../geo/sun";
import { useMinute } from "../../store/weather";
import { isPlayerSheetOpen } from "../../store/nav";
import { EARTH_BASE, EARTH_LIGHT, EARTH_LIGHT_STILL } from "./earth";
import { neighbor } from "./TuningRail";
import { SPIN_MS, takeSpin } from "./spin";
import { tuningSound } from "../../store/tuning-sound";
import { t } from "nsh/i18n";

/** Nothing shows the tuner: the app is in the background, or the phone's player sheet covers the page. */
const resting = () => unseen() || isPlayerSheetOpen();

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
/** Over the shaders each size flickers in this many phases, a layer each: fewer layers, less memory. */
const LAYER_PHASES = 2;
/** The widest a light draws past its point (a large city's halo in the dark), in points. */
const LIGHT_REACH = 6;

const TAP_SLOP = 7;
const MAX_TILT = 50;
const MAX_DRAG_TILT = 65;
/** A throw coasts on for this much of its speed, then stops where it is. */
const COAST_SECONDS = 0.22;
/** Holding still this long starts the lock, which then takes `LOCK_MS` to fill. */
const HOLD_MS = 220;
const LOCK_MS = 600;
/** Moving the finger this far (points) while holding starts the hold over. */
const HOLD_SLOP = 6;
const DOUBLE_TAP_MS = 320;
const ZOOM_MAX = 4;
/** Cities closer than this (points) to the cursor's fan out around it. */
const CROWD = 22;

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
  /** Looking away from the tuned station: the one under the middle, which a lock or a tap on its name tunes. */
  const cursor = signal<Station | null>(null);
  /** The lock ring's fill while holding still on the cursor, 0 to 1. */
  const lock = signal(0);
  /** How far in: 1 shows the whole globe. */
  const zoom = signal(1);
  const pinchScale = createAnimatedValue(1);
  let holdTimer: ReturnType<typeof setTimeout> | undefined;
  let lockFrame = 0;
  let zoomFrame = 0;
  let holdFrom = { dx: 0, dy: 0 };
  let lastTap = 0;
  let lockedNow = false;
  /** This touch pinched: the drag that comes with two fingers neither turns the globe nor locks. */
  let pinched = false;
  /** A finger (or the mouse) is on the globe: the reticle shows. */
  const touching = signal(false);
  /** Where the cursor's name and the signal line's end were drawn, for taps. */
  let cursorLabel: { x: number; y: number; w: number; h: number } | null = null;
  let homeMark: { x: number; y: number } | null = null;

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

  // Each new station turns the globe to it, from wherever it is, and ends any looking around.
  effect(() => {
    const station = props.current;
    untracked(() => {
      const spin = takeSpin();
      cursor.set(null);
      if (!dragging && !settling) turnTo(station, spin ? SPIN_MS : duration.globe, spin);
      settling = false;
    });
  });
  cleanup(() => {
    stopTween();
    cancelLock();
    if (zoomFrame) cancelAnimationFrame(zoomFrame);
  });

  const nearest = (lon: number) =>
    props.band.reduce((best, s) => (Math.abs(lonDelta(lon, s.lon)) < Math.abs(lonDelta(lon, best.lon)) ? s : best), props.band[0]);

  const stepBand = (direction: 1 | -1) => {
    props.onTune(neighbor(props.band, props.current, direction));
  };

  // 1:1 under the finger: near the middle the land stays under the fingertip, zoomed in too.
  const degreesPerPoint = () => 57.3 / (Math.max(60, Math.min(width(), props.maxSize + HALO * 2) / 2 - HALO) * zoom());
  const radiusOf = (C: number) => (C - HALO) * zoom();
  const side = () => Math.min(width(), props.maxSize + HALO * 2);

  /** The station closest to the middle of `v` on the sphere: what the reticle points at. */
  const underOf = (v: GlobeView) => {
    const c = unit(v.lon, v.lat);
    let best = props.band[0];
    let most = -2;
    for (const s of props.band) {
      if (!placed(s)) continue;
      const u = unit(s.lon, s.lat);
      const dot = c[0] * u[0] + c[1] * u[1] + c[2] * u[2];
      if (dot > most) {
        most = dot;
        best = s;
      }
    }
    return best;
  };

  /** Looks at `next`: the station under the middle becomes the cursor, with a tick as it changes. */
  function look(next: GlobeView) {
    const under = underOf(next);
    const before = cursor() ?? props.current;
    batch(() => {
      view.set(next);
      cursor.set(under.id === props.current.id ? null : under);
    });
    if (under.id !== before.id) {
      if (isPhone && platform.os !== "web") Haptics.selection();
      tuningSound.tick();
    }
  }

  function cancelLock() {
    clearTimeout(holdTimer);
    if (lockFrame) cancelAnimationFrame(lockFrame);
    lockFrame = 0;
    if (lock() !== 0) lock.set(0);
  }

  /** Holding still on the cursor fills the ring; full, it tunes the cursor's station. */
  function armLock() {
    cancelLock();
    holdTimer = setTimeout(() => {
      const target = cursor();
      if (!target) return;
      const began = performance.now();
      const step = () => {
        const p = Math.min(1, (performance.now() - began) / LOCK_MS);
        lock.set(p);
        if (p < 1) lockFrame = requestAnimationFrame(step);
        else {
          lockFrame = 0;
          lockedNow = true;
          if (isPhone && platform.os !== "web") Haptics.impact("medium");
          tuningSound.locked();
          tuneTo(target);
        }
      };
      lockFrame = requestAnimationFrame(step);
    }, HOLD_MS);
  }

  /** Tunes a station the globe offers, snapping onto it. */
  function tuneTo(station: Station) {
    cancelLock();
    cursor.set(null);
    if (station.id === props.current.id) {
      turnTo(station);
      return;
    }
    const travel = Math.abs(lonDelta(view().lon, station.lon));
    turnTo(station, Math.min(720, Math.max(duration.base, duration.base + travel * 4)));
    settling = true;
    props.onTune(station);
  }

  /** Back to the tuned station. */
  function goHome() {
    cancelLock();
    cursor.set(null);
    turnTo(props.current);
  }

  /** Zooms to `to` (clamped), over `ms` (at once under reduced motion or for 0). */
  function zoomTo(to: number, ms: number = duration.base) {
    if (zoomFrame) cancelAnimationFrame(zoomFrame);
    zoomFrame = 0;
    const target = Math.max(1, Math.min(ZOOM_MAX, to));
    if (!ms || reduceMotion()) {
      zoom.set(target);
      return;
    }
    const from = zoom();
    const began = performance.now();
    const step = () => {
      const t = Math.min(1, (performance.now() - began) / ms);
      zoom.set(from + (target - from) * easeOutCubic(t));
      zoomFrame = t < 1 ? requestAnimationFrame(step) : 0;
    };
    zoomFrame = requestAnimationFrame(step);
  }

  /** A throw coasts on with its speed and stops where it is: looking around never snaps to a station. */
  function coast(vx: number) {
    stopTween();
    const k = degreesPerPoint();
    const dLon = Math.max(-90, Math.min(90, -vx * COAST_SECONDS * k));
    if (Math.abs(dLon) < 1 || reduceMotion()) return;
    const from = view();
    const ms = Math.min(720, Math.max(duration.base, Math.abs(dLon) * 6));
    const began = performance.now();
    const step = () => {
      const t = Math.min(1, (performance.now() - began) / ms);
      look({ lon: wrapLon(from.lon + dLon * easeOutCubic(t)), lat: from.lat });
      frame = t < 1 ? requestAnimationFrame(step) : 0;
    };
    frame = requestAnimationFrame(step);
  }

  function tapAt(x: number, y: number) {
    const on = (r: { x: number; y: number; w: number; h: number } | null) => r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
    const target = cursor();
    if (target && on(cursorLabel)) return tuneTo(target);
    if (homeMark && Math.hypot(homeMark.x - x, homeMark.y - y) < 22) return goHome();
    const hit = signals
      .map((s) => ({ ...s, d: Math.hypot(s.x - x, s.y - y) }))
      .filter((s) => s.d < 18)
      .sort((a, b) => a.d - b.d)[0];
    if (hit) return tuneTo(hit.station);
    const now = performance.now();
    if (now - lastTap < DOUBLE_TAP_MS) {
      lastTap = 0;
      zoomTo(zoom() > 1.05 ? 1 : 2.2);
    } else lastTap = now;
  }

  const pan = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 4 || Math.abs(g.dy) > 4,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      stopTween();
      dragging = true;
      start = view();
      touchStart = { x: e.locationX, y: e.locationY };
      holdFrom = { dx: 0, dy: 0 };
      lockedNow = false;
      pinched = false;
      touching.set(true);
      armLock();
    },
    onPanResponderMove: (_, g) => {
      // After a lock the touch is spent: the globe is turning onto the station.
      if (lockedNow || pinched) return;
      const k = degreesPerPoint();
      look({ lon: wrapLon(start.lon - g.dx * k), lat: Math.max(-MAX_DRAG_TILT, Math.min(MAX_DRAG_TILT, start.lat + g.dy * k)) });
      if (Math.hypot(g.dx - holdFrom.dx, g.dy - holdFrom.dy) > HOLD_SLOP) {
        holdFrom = { dx: g.dx, dy: g.dy };
        armLock();
      }
    },
    onPanResponderRelease: (_, g) => {
      dragging = false;
      touching.set(false);
      // Letting go mid-fill drops the lock; after a lock the touch is done.
      const locking = lockedNow || lock() > 0;
      cancelLock();
      if (locking || pinched) return;
      if (Math.abs(g.dx) < TAP_SLOP && Math.abs(g.dy) < TAP_SLOP) tapAt(touchStart.x, touchStart.y);
      else coast(g.vx);
    },
    onPanResponderTerminate: () => {
      dragging = false;
      touching.set(false);
      cancelLock();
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
    if (reduceMotion() || resting() || (shadersAvailable() && !lit())) return;
    const loop = Animated.loop(Animated.timing(twinkle, { toValue: 1, duration: TWINKLE_MS, easing: Easing.linear, frameRate: loopRate.twinkle }));
    loop.start();
    cleanup(() => loop.stop());
  });
  // The clouds drift a third of a degree a second, under half a point on the sphere: stepped once a second they look
  // the same as on every frame, and the light shader draws once a second instead of at the display's rate.
  const cloudClock = createAnimatedValue(performance.now() / 1000);
  effect(() => {
    if (reduceMotion() || resting()) return;
    const id = setInterval(() => cloudClock.set(performance.now() / 1000), 1000);
    cleanup(() => clearInterval(id));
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
    const R = Math.max(1, half - HALO) * zoom();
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
      time: cloudClock,
    };
  };

  /** The land of the orbital globe: lit from the sun, with a faint coast. */
  const drawLand = (cx: CanvasRenderingContext2D, size: { width: number; height: number }) => {
    const v = view();
    const f = frameOf(v);
    const { sunAt } = skyFor(now());
    const sun = project(f, sunAt.lon, sunAt.lat);
    const C = size.width / 2;
    const R = radiusOf(C);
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

  /** City lights on the night side, for the Canvas globe: above the night, so it never dims them. */
  const lights = (cx: CanvasRenderingContext2D, C: number, R: number, f: Frame, paint: (name: string) => string) => {
    const { nightCities } = skyFor(now());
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
  };

  /**
   * The lights facing the viewer as canvas points, by group (`size - 1`, then phase) and level: one projection per
   * view, shared by the group layers.
   */
  const lightGroups = computed(() => {
    const groups = [1, 2, 3].map(() => Array.from({ length: LAYER_PHASES }, () => [[], [], []] as number[][]));
    // The Canvas-only globe draws its lights itself, light by light.
    if (!shadersAvailable()) return { groups, any: false };
    const C = side() / 2;
    const R = radiusOf(C);
    const f = frameOf(view());
    const { nightCities } = skyFor(now());
    // Zoomed in, lights outside the round view are left out, so an empty view does not keep the loop running.
    const reach = C + LIGHT_REACH;
    let any = false;
    if (R > 10) {
      for (let i = 0; i < nightCities.length; i += 5) {
        const p = project(f, nightCities[i], nightCities[i + 1]);
        if (p.z < 0.08 || Math.hypot(p.x * R, p.y * R) > reach) continue;
        const level = Math.min(3, Math.ceil(nightCities[i + 3] * Math.min(1, (p.z - 0.08) * 4) * 3));
        if (level < 1) continue;
        groups[nightCities[i + 2] - 1][nightCities[i + 4] % LAYER_PHASES][level - 1].push(C + p.x * R, C + p.y * R);
        any = true;
      }
    }
    return { groups, any };
  });
  // With the night side turned away the loop stops, as it would move nothing.
  const lit = computed(() => lightGroups().any);

  /** One group's lights at full strength; its layer's opacity carries the flicker. */
  const drawLightGroup = (cx: CanvasRenderingContext2D, size: number, phase: number) => {
    const levels = lightGroups().groups[size - 1][phase];
    const spread = colorScheme() === "dark" ? 1.2 : 0.4;
    const haloShare = reduceMotion() ? 0.22 : 0.24;
    cx.fillStyle = markColor("city");
    for (let level = 1; level <= 3; level++) {
      const pts = levels[level - 1];
      if (!pts.length) continue;
      const k = level / 3;
      for (const [radius, a] of [
        [1.6 + size * spread, haloShare * k],
        [0.5 + size * 0.32, k],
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
  };
  /** A group's flicker, 0..1 of its full strength: the same curve the lights' alpha follows on the Canvas globe. */
  const groupGlow = (size: number, phase: number) => {
    if (reduceMotion()) return 1;
    const low = [0.35, 0.55, 0.75][size - 1];
    const wave = twinkle.mul([5, 9][phase] + (3 - size) * 2).add(phase / LAYER_PHASES + size / 7).mod(1);
    return wave.interpolate({ inputRange: [0, 0.5, 1], outputRange: [low, 1, low], easing: Easing.inOut(Easing.sin) });
  };
  const LIGHT_GROUPS = [1, 2, 3].flatMap((size) => Array.from({ length: LAYER_PHASES }, (_, phase) => ({ size, phase })));

  /** Stations, the tuned city's label and what looking around draws: above the lights. */
  const marks = (cx: CanvasRenderingContext2D, C: number, R: number, f: Frame, paint: (name: string) => string) => {
    const { sunAt } = skyFor(now());
    const city = paint("city");

    // Stations: a dot per city facing the viewer, named when near the middle. While dragged, the cursor's station
    // takes the tuned one's ring and name; its temperature is only known once tuned.
    const looking = cursor();
    const current = looking ?? props.current;
    const tunedNote = looking ? "" : (props.note ?? "");
    const seen = new Set<string>();
    const tp = project(f, current.lon, current.lat);

    // Cities crowded around the cursor fan out on a ring around it, so each can be seen and taken.
    const fan = new Map<string, { x: number; y: number; from: { x: number; y: number } }>();
    if ((looking || touching()) && tp.z > 0.05) {
      const ox = C + tp.x * R;
      const oy = C + tp.y * R;
      const crowd = props.band
        .map((st) => ({ st, p: project(f, st.lon, st.lat) }))
        .filter(({ p }) => p.z > 0.08 && Math.hypot(C + p.x * R - ox, C + p.y * R - oy) < CROWD)
        .sort((a, b) => a.st.lon - b.st.lon);
      if (crowd.length >= 3) {
        const ring = 20 + crowd.length * 3;
        crowd.forEach(({ st, p }, i) => {
          const a = -Math.PI / 2 + (i / crowd.length) * Math.PI * 2;
          fan.set(st.id, { x: ox + Math.cos(a) * ring, y: oy + Math.sin(a) * ring, from: { x: C + p.x * R, y: C + p.y * R } });
        });
      }
    }

    // Away from the tuned station, a dotted signal line runs back to it along the sphere; its end turns the globe home.
    homeMark = null;
    const home = props.current;
    if (looking && placed(home)) {
      const v = view();
      const a = unit(v.lon, v.lat);
      const b = unit(home.lon, home.lat);
      const omega = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
      const steps = Math.max(8, Math.ceil(omega * 40));
      const line = paint("target");
      let last: { x: number; y: number } | null = null;
      let prev: { x: number; y: number } | null = null;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const w1 = Math.sin((1 - t) * omega) / Math.sin(omega || 1);
        const w2 = Math.sin(t * omega) / Math.sin(omega || 1);
        const q = [a[0] * w1 + b[0] * w2, a[1] * w1 + b[1] * w2, a[2] * w1 + b[2] * w2];
        const lat = Math.asin(Math.max(-1, Math.min(1, q[1]))) / RAD;
        const lon = Math.atan2(q[0], q[2]) / RAD;
        const p = project(f, lon, lat);
        if (p.z <= 0.02) break;
        prev = last;
        last = { x: C + p.x * R, y: C + p.y * R };
        if (i % 2 === 0 && i < steps) {
          cx.fillStyle = alpha(line, 0.25 + 0.5 * t);
          cx.beginPath();
          cx.arc(last.x, last.y, 1.4, 0, Math.PI * 2);
          cx.fill();
        }
      }
      const hp = project(f, home.lon, home.lat);
      if (hp.z > 0.05) {
        homeMark = { x: C + hp.x * R, y: C + hp.y * R };
        cx.strokeStyle = alpha(line, 0.8);
        cx.lineWidth = 1.5;
        cx.beginPath();
        cx.arc(homeMark.x, homeMark.y, 9, 0, Math.PI * 2);
        cx.stroke();
      } else if (last && prev) {
        // Behind the globe: a chevron at the limb points the way home.
        homeMark = last;
        const ang = Math.atan2(last.y - prev.y, last.x - prev.x);
        cx.strokeStyle = alpha(line, 0.85);
        cx.lineWidth = 2;
        cx.lineCap = "round";
        cx.beginPath();
        cx.moveTo(last.x + Math.cos(ang + 2.5) * 7, last.y + Math.sin(ang + 2.5) * 7);
        cx.lineTo(last.x, last.y);
        cx.lineTo(last.x + Math.cos(ang - 2.5) * 7, last.y + Math.sin(ang - 2.5) * 7);
        cx.stroke();
      }
    }

    // The tuned city's label (the cursor's, while looking) is laid out first, so the other names keep clear of it.
    const tuned = (() => {
      if (!placed(current) || tp.z <= 0.05) return null;
      const spot = fan.get(current.id);
      const x = spot ? spot.x : C + tp.x * R;
      const y = spot ? spot.y : C + tp.y * R;
      cx.font = "600 12px system-ui";
      const note = tunedNote;
      const nameWidth = cx.measureText(current.city).width;
      const noteWidth = note ? cx.measureText(note).width : 0;
      const glyph = 12;
      // The cursor's name ends in a play mark: a tap on it tunes.
      const total = nameWidth + 6 + glyph + (note ? 4 + noteWidth : 0) + (looking ? 14 : 0);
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
      const spot = fan.get(station.id);
      const x = spot ? spot.x : C + p.x * R;
      const y = spot ? spot.y : C + p.y * R;
      if (spot) {
        cx.strokeStyle = alpha(paint("label"), 0.35);
        cx.lineWidth = 1;
        cx.beginPath();
        cx.moveTo(spot.from.x, spot.from.y);
        cx.lineTo(x, y);
        cx.stroke();
      }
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
      if (!isCurrentCity && (p.z > 0.55 || spot) && free(x + 5, y - 16, labelWidth + 4, 14)) {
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
      if (looking) {
        const px = gx + glyph / 2 + 6;
        cx.beginPath();
        cx.moveTo(px, baseline - 9);
        cx.lineTo(px + 8, baseline - 4.5);
        cx.lineTo(px, baseline);
        cx.closePath();
        cx.fill();
      }
      cursorLabel = looking ? { x: Math.min(left, toLeft ? x - 64 : x) - 6, y: baseline - 18, w: tuned.total + 70, h: 30 } : null;
      // Holding still fills the lock ring around the cursor.
      const filled = lock();
      if (looking && filled > 0) {
        cx.strokeStyle = target;
        cx.lineWidth = 2.5;
        cx.lineCap = "round";
        cx.beginPath();
        cx.arc(x, y, 19, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * filled);
        cx.stroke();
      }
    } else cursorLabel = null;

    // While looking around, a reticle marks the middle the cursor follows.
    if (looking || touching()) {
      cx.strokeStyle = alpha(paint("label"), 0.7);
      cx.lineWidth = 1.2;
      cx.lineCap = "round";
      cx.beginPath();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        cx.moveTo(C + dx * 5, C + dy * 5);
        cx.lineTo(C + dx * 10, C + dy * 10);
      }
      cx.stroke();
    }
  };

  /** A point of the sphere as a unit vector (x east at longitude 90, y north, z at longitude 0). */
  const unit = (lon: number, lat: number) => [Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD)];

  const drawMarks = (cx: CanvasRenderingContext2D, size: { width: number; height: number }) => {
    const C = size.width / 2;
    const R = radiusOf(C);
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
    const R = radiusOf(C);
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

    if (whole) {
      lights(cx, C, R, f, c);
      marks(cx, C, R, f, c);
    }
  };
  const drawFlat = (cx: CanvasRenderingContext2D, size: { width: number; height: number }) => drawAtlas(cx, size, true);
  const drawAtlasBase = (cx: CanvasRenderingContext2D, size: { width: number; height: number }) => drawAtlas(cx, size, false);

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
          { name: "magnify", label: t("tuner.zoom") },
        ]}
        onAccessibilityAction={(e) => {
          if (e.actionName === "magnify") zoomTo(zoom() > 1.05 ? 1 : 2.2);
          else stepBand(e.actionName === "increment" ? 1 : -1);
        }}
        onKeyDown={(e) => {
          const looking = cursor();
          if (e.key === "ArrowRight") stepBand(1);
          else if (e.key === "ArrowLeft") stepBand(-1);
          else if (e.key === "+" || e.key === "=") zoomTo(zoom() * 1.5);
          else if (e.key === "-") zoomTo(zoom() / 1.5);
          else if (e.key === "Enter" && looking) tuneTo(looking);
          else if (e.key === "Escape" && looking) goHome();
        }}
        // A touchpad scroll looks around; with Control (or a touchpad pinch) it zooms.
        onWheel={(e) => {
          if (e.modifiers.control) return zoomTo(zoom() * Math.exp(-e.delta.y * 0.01), 0);
          const k = degreesPerPoint() * (e.deltaMode === "lines" ? 12 : 1);
          stopTween();
          const v = view();
          look({ lon: wrapLon(v.lon + e.delta.x * k), lat: Math.max(-MAX_DRAG_TILT, Math.min(MAX_DRAG_TILT, v.lat - e.delta.y * k)) });
        }}
        onPinch={(e) => zoomTo(zoom() * (1 + e.delta), 0)}
        // Fingers pinching a touchscreen scale the view natively; letting go draws it afresh at the new zoom.
        pinch={{ scale: pinchScale }}
        onPinchStart={() => {
          pinched = true;
          cancelLock();
        }}
        onPinchEnd={(e) => {
          zoomTo(zoom() * e.scale, 0);
          pinchScale.set(1);
        }}
        class="overflow-hidden rounded-full focus-visible:ring-2 focus-visible:ring-ring"
        style={{ width: side(), height: side() }}
      >
        <View
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            right: 0,
            bottom: 0,
            pointerEvents: "none",
            transform: [{ scale: pinchScale.interpolate({ inputRange: [1 / ZOOM_MAX, ZOOM_MAX], outputRange: [1 / ZOOM_MAX, ZOOM_MAX], extrapolate: "clamp" }) }],
          }}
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
          {/* A layer per group of lights: the flicker moves their opacity, so the compositor plays it and no frame
              redraws a light, a station or a label. */}
          {LIGHT_GROUPS.map(({ size, phase }) => (
            <Canvas style={[layer, { opacity: groupGlow(size, phase) }]} draw={(cx) => drawLightGroup(cx, size, phase)} />
          ))}
          <Canvas style={layer} draw={drawMarks} />
        </If>
        </View>
      </View>
    </View>
  );
}
