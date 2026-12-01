// The world tuner: an orthographic Natural Earth globe drawn natively on a Canvas.
// Drag turns it by longitude and lands on the nearest station; a tap on a city tunes to it; arrows step the band.
import { Canvas, type CanvasRenderingContext2D, effect, PanResponder, reduceMotion, signal, token, untracked, View } from "nsh";
import type { Station } from "../../data/stations";
import { LAND_DOTS, LAND_RINGS } from "../../geo/land";
import {
  easeOutCubic,
  frameOf,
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
import { neighbor } from "./TuningRail";
import { SPIN_MS, takeSpin } from "./spin";
import { t } from "nsh/i18n";

/** Room around the sphere for the longitude dial; without the dial, for the atmosphere's glow. */
const DIAL = 30;
const HALO = 16;
/**
 * The night as thin caps around the antisolar point, from the terminator (90°) inward through the twilights, each
 * adding a little darkness so the edge reads as a gradient. Never wider than 90°: a wider cap's outline could lie
 * wholly in view with its middle hidden, and the fill would cover the day instead.
 */
const NIGHT_LAYERS: readonly [number, number][] = Array.from({ length: 9 }, (_, i) => [90 - i * 2.5, 0.065] as [number, number]);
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
  /** The turning longitude dial around the sphere (the desktop's instrument panel). */
  dial?: boolean;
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
  const margin = () => (props.dial ? DIAL : HALO);
  const degreesPerPoint = () => 57.3 / Math.max(60, Math.min(width(), props.maxSize + margin() * 2) / 2 - margin());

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

  // Every color of the drawing comes from one palette of tokens, picked per surface.
  const c = (name: string) => token(`${props.palette === "atlas" ? "atlas" : "globe"}-${name}` as Parameters<typeof token>[0]) as string;

  const now = useMinute();

  const draw = (cx: CanvasRenderingContext2D, size: { width: number; height: number }) => {
    const v = view();
    // The real sun: where it is overhead now, as a direction on the disc (z toward the viewer).
    const sunAt = subsolarPoint(now());
    const sun = project(frameOf(v), sunAt.lon, sunAt.lat);
    const sunAngle = Math.atan2(sun.y, sun.x);
    const W = size.width;
    const C = W / 2;
    const R = C - margin();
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

    // Longitude dial: ticks every 3° that turn with the globe, a fixed needle at the top.
    if (props.dial) {
    cx.save();
    cx.translate(C, C);
    cx.strokeStyle = c("ring");
    cx.lineWidth = 1;
    cx.beginPath();
    cx.arc(0, 0, R + 9, 0, Math.PI * 2);
    cx.stroke();
    for (let j = 0; j < 120; j++) {
      const lonTick = j * 3 - 180;
      const a = (lonTick - v.lon) * RAD - Math.PI / 2;
      const major = lonTick % 30 === 0;
      const mid = lonTick % 15 === 0;
      const r0 = R + 14;
      const r1 = r0 + (major ? 9 : mid ? 6 : 3);
      cx.strokeStyle = major ? c("tick-major") : c("tick");
      cx.globalAlpha = major ? 0.7 : 0.3;
      cx.beginPath();
      cx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      cx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      cx.stroke();
    }
    cx.globalAlpha = 1;
    cx.strokeStyle = c("target");
    cx.lineWidth = 2;
    cx.beginPath();
    cx.moveTo(0, -(R + 12));
    cx.lineTo(0, -(R + 26));
    cx.stroke();
    cx.restore();
    }

    // Ocean, lit from the upper left.
    const sea = cx.createRadialGradient(C - R * 0.35, C - R * 0.4, R * 0.1, C, C, R);
    sea.addColorStop(0, ocean);
    sea.addColorStop(1, deep);
    cx.fillStyle = sea;
    cx.beginPath();
    cx.arc(C, C, R, 0, Math.PI * 2);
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

    // Land: one path, filled with the light falling across the sphere; the stroke closes hairline seams.
    const shade = cx.createRadialGradient(C - R * 0.45, C - R * 0.5, R * 0.05, C, C, R * 1.05);
    shade.addColorStop(0, lit);
    shade.addColorStop(0.55, land);
    shade.addColorStop(1, alpha(land, 0.55));
    cx.beginPath();
    for (const ring of LAND_RINGS) {
      const pts = ringOutline(ring, f);
      if (!pts) continue;
      cx.moveTo(C + pts[0] * R, C + pts[1] * R);
      for (let i = 2; i < pts.length; i += 2) cx.lineTo(C + pts[i] * R, C + pts[i + 1] * R);
      cx.closePath();
    }
    cx.fillStyle = shade;
    cx.fill();
    cx.strokeStyle = shade;
    cx.lineWidth = 0.7;
    cx.stroke();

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

    // Night: the cap of 90° around the point opposite the sun, darker through the civil and nautical twilights.
    const night = c("night");
    const anti = { lon: sunAt.lon + 180, lat: -sunAt.lat };
    for (const [radius, a] of NIGHT_LAYERS) {
      const pts = ringOutline(capRing(anti.lon, anti.lat, radius), f);
      cx.fillStyle = alpha(night, a);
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

    // Volume: the limb darkens all round, a soft highlight sits under the sun when it faces us, and a rim of
    // light catches the edge toward it (strongest when the sun is behind the globe).
    const limb = cx.createRadialGradient(C, C, R * 0.62, C, C, R);
    limb.addColorStop(0, alpha(deep, 0));
    limb.addColorStop(1, alpha(deep, 0.55));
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
    cx.strokeStyle = alpha(c("glow"), 0.45 + 0.35 * (1 - Math.max(0, sun.z)));
    cx.lineWidth = 1.5;
    cx.beginPath();
    cx.arc(C, C, R - 0.75, sunAngle - 0.95, sunAngle + 0.95);
    cx.stroke();

    // Stations: a dot per city facing the viewer, named when near the middle.
    const current = props.current;
    const seen = new Set<string>();
    // Names never cover the tuned city's label or each other.
    const tp = project(f, current.lon, current.lat);
    const taken: [number, number, number, number][] = placed(current) && tp.z > 0.05 ? [[C + tp.x * R - 70, C + tp.y * R - 46, 140, 60]] : [];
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
        cx.fillStyle = alpha(c("signal"), 0.22);
        cx.beginPath();
        cx.arc(x, y, 7, 0, Math.PI * 2);
        cx.fill();
      }
      cx.fillStyle = c("signal");
      cx.beginPath();
      cx.arc(x, y, 3, 0, Math.PI * 2);
      cx.fill();
      const isCurrentCity = station.lon === current.lon && station.lat === current.lat;
      const labelWidth = cx.measureText(station.city).width;
      if (!isCurrentCity && p.z > 0.55 && free(x + 5, y - 16, labelWidth + 4, 14)) {
        taken.push([x + 5, y - 16, labelWidth + 4, 14]);
        cx.fillStyle = c("label");
        cx.globalAlpha = Math.min(1, (p.z - 0.55) * 4);
        cx.fillText(station.city, x + 7, y - 6);
        cx.globalAlpha = 1;
      }
    }
    signals = found;

    // The tuned city: a ring, a leader and its name.
    const t = project(f, current.lon, current.lat);
    if (placed(current) && t.z > 0.05) {
      const x = C + t.x * R;
      const y = C + t.y * R;
      const target = c("target");
      cx.strokeStyle = target;
      cx.lineWidth = 1;
      cx.beginPath();
      cx.arc(x, y, 13, 0, Math.PI * 2);
      cx.stroke();
      cx.fillStyle = target;
      cx.beginPath();
      cx.arc(x, y, 4, 0, Math.PI * 2);
      cx.fill();
      const toLeft = x > C + R * 0.35;
      const dir = toLeft ? -1 : 1;
      cx.strokeStyle = alpha(target, 0.55);
      cx.beginPath();
      cx.moveTo(x + 16 * dir, y);
      cx.lineTo(x + 40 * dir, y - 24);
      cx.lineTo(x + 64 * dir, y - 24);
      cx.stroke();
      cx.fillStyle = c("target-label");
      cx.font = "600 12px system-ui";
      cx.textAlign = toLeft ? "right" : "left";
      cx.fillText(props.note ? `${current.city}  ${props.note}` : current.city, x + 44 * dir, y - 30);
      cx.textAlign = "left";
    }
  };

  const side = () => Math.min(width(), props.maxSize + margin() * 2);
  return (
    <View class="w-full items-center" onLayout={({ bounds }) => width.set(bounds.size.width)}>
      <Canvas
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
        draw={draw}
      />
    </View>
  );
}
