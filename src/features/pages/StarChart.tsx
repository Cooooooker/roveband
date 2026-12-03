// History's chart on the desktop: the listens as a star chart seen from above the North Pole. Each city listened to is
// a star, consecutive listens are joined by arcs, the latest one dashed and in the accent; the latest city stands at
// the top. Southern latitudes reach the rim at 30°S.
import { Canvas, type CanvasRenderingContext2D, token, View } from "nsh";
import type { Station } from "../../data/stations";

/** The listens to draw, oldest first; the chart keeps the last ones. */
const KEEP = 24;
const SOUTH = -30;

export function StarChart(props: { listens: readonly Station[]; testID?: string }) {
  const draw = (cx: CanvasRenderingContext2D, size: { width: number; height: number }) => {
    const ink = String(token("foreground"));
    const muted = String(token("muted-foreground"));
    const accent = String(token("primary"));
    const c = { x: size.width / 2, y: size.height / 2 };
    const R = Math.min(size.width, size.height) / 2 - 28;
    const placed = props.listens.filter((s) => Number.isFinite(s.lon) && Number.isFinite(s.lat)).slice(-KEEP);
    const latest = placed[placed.length - 1];
    // The latest city at the top: rotate the chart so its meridian points up.
    const turn = latest ? -90 - latest.lon : -90;
    const at = (lon: number, lat: number) => {
      const r = ((90 - lat) / (90 - SOUTH)) * R;
      const a = ((lon + turn) * Math.PI) / 180;
      return { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) };
    };

    cx.lineWidth = 1;
    cx.strokeStyle = muted;
    cx.fillStyle = muted;
    cx.font = "10px ui-monospace, Menlo, monospace";
    cx.textAlign = "center";
    for (const lat of [60, 30, 0, -30]) {
      const r = ((90 - lat) / (90 - SOUTH)) * R;
      cx.globalAlpha = lat === 0 ? 0.35 : 0.16;
      cx.setLineDash(lat === 0 || lat === SOUTH ? [] : [2, 4]);
      cx.beginPath();
      cx.arc(c.x, c.y, r, 0, Math.PI * 2);
      cx.stroke();
    }
    cx.setLineDash([2, 4]);
    for (let lon = -180; lon < 180; lon += 30) {
      const end = at(lon, SOUTH);
      cx.globalAlpha = 0.14;
      cx.beginPath();
      cx.moveTo(c.x, c.y);
      cx.lineTo(end.x, end.y);
      cx.stroke();
      const label = at(lon, SOUTH - 9);
      cx.globalAlpha = 0.6;
      cx.fillText(`${Math.abs(lon)}°${lon < 0 ? "W" : lon > 0 ? "E" : ""}`, label.x, label.y + 3);
    }
    cx.setLineDash([]);
    cx.globalAlpha = 0.4;
    for (let k = 0; k < 360; k += 5) {
      const a = (k * Math.PI) / 180;
      const inner = R + 1;
      const outer = R + (k % 30 === 0 ? 7 : 4);
      cx.beginPath();
      cx.moveTo(c.x + inner * Math.cos(a), c.y + inner * Math.sin(a));
      cx.lineTo(c.x + outer * Math.cos(a), c.y + outer * Math.sin(a));
      cx.stroke();
    }

    const points = placed.map((s) => ({ s, ...at(s.lon, s.lat) }));
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      if (a.s.city === b.s.city) continue;
      const last = i === points.length - 1;
      // Arcs bow away from the pole, as routes on a polar chart do.
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const q = { x: c.x + (mx - c.x) * 1.3, y: c.y + (my - c.y) * 1.3 };
      cx.strokeStyle = accent;
      cx.lineWidth = last ? 2 : 1.25;
      cx.globalAlpha = last ? 1 : 0.25 + (0.5 * i) / points.length;
      cx.setLineDash(last ? [5, 5] : []);
      cx.beginPath();
      cx.moveTo(a.x, a.y);
      cx.quadraticCurveTo(q.x, q.y, b.x, b.y);
      cx.stroke();
    }
    cx.setLineDash([]);

    // Each city once, at its most recent listen; labels skip a place another label already took.
    const cities = new Map<string, (typeof points)[number]>();
    for (const p of points) cities.set(p.s.city, p);
    const taken: { x: number; y: number; w: number }[] = [];
    cx.font = "600 11px -apple-system, system-ui, sans-serif";
    for (const p of cities.values()) {
      const now = p.s.id === latest?.id;
      cx.globalAlpha = now ? 0.25 : 0.08;
      cx.fillStyle = now ? accent : ink;
      cx.beginPath();
      cx.arc(p.x, p.y, now ? 11 : 8, 0, Math.PI * 2);
      cx.fill();
      cx.globalAlpha = 1;
      cx.beginPath();
      cx.arc(p.x, p.y, now ? 4.5 : 3, 0, Math.PI * 2);
      cx.fill();
      const w = cx.measureText(p.s.city).width;
      const right = p.x < c.x + R * 0.6;
      const x = right ? p.x + 10 : p.x - 10 - w;
      const y = p.y - 8;
      if (taken.some((b) => Math.abs(b.y - y) < 13 && x < b.x + b.w && b.x < x + w)) continue;
      taken.push({ x, y, w });
      cx.textAlign = "left";
      cx.fillStyle = now ? accent : ink;
      cx.fillText(p.s.city, x, y);
    }
  };
  return (
    <View class="flex-1" accessibilityElementsHidden testID={props.testID}>
      <Canvas style={{ flex: 1 }} draw={draw} />
    </View>
  );
}
