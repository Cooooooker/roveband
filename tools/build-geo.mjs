// Builds the globe's geography from Natural Earth (public domain):
//   node tools/build-geo.mjs <world-atlas land-50m.json> <ne_50m_populated_places_simple.geojson>
// writes src/geo/land.ts (coastlines and the land's dot texture) and src/geo/cities.ts (the night side's city lights).
// world-atlas: https://cdn.jsdelivr.net/npm/world-atlas@2/land-50m.json
// places: https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_50m_populated_places_simple.geojson
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const [landPath, placesPath] = process.argv.slice(2);
if (!landPath || !placesPath) {
  console.error("usage: node tools/build-geo.mjs <land-50m.json> <populated_places.geojson>");
  process.exit(1);
}
const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// The globe projects every point on each frame of a drag: this keeps the coast fine at phone sizes for about twice
// the points of the old mask.
const TOLERANCE = 0.3;
const MIN_AREA = 0.4;
const MIN_POPULATION = 300_000;
// No edge longer than this, in degrees: the globe follows a hidden edge along the limb from its ends' bearings, and
// a long edge's ends can lie so far apart there that it goes round the wrong way and fills open sea.
const MAX_EDGE = 1.5;

const topo = JSON.parse(readFileSync(landPath, "utf8"));
const { scale, translate } = topo.transform;
const arcs = topo.arcs.map((arc) => {
  let x = 0;
  let y = 0;
  return arc.map(([dx, dy]) => {
    x += dx;
    y += dy;
    return [x * scale[0] + translate[0], y * scale[1] + translate[1]];
  });
});
const arcPoints = (i) => (i >= 0 ? arcs[i] : arcs[~i].slice().reverse());
const ringOf = (indexes) => {
  const ring = [];
  for (const i of indexes) {
    const pts = arcPoints(i);
    ring.push(...(ring.length ? pts.slice(1) : pts));
  }
  return ring;
};

const object = topo.objects.land;
const polygons = (object.type === "GeometryCollection" ? object.geometries : [object]).flatMap((g) =>
  g.type === "Polygon" ? [g.arcs] : g.type === "MultiPolygon" ? g.arcs : [],
);

const area = (ring) => {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
};

// A ring that crosses the antimeridian jumps from 180 to -180: unwrapped, its longitudes run on, and a ring round a pole
// (Antarctica) closes through the pole, so planar area and point tests hold for it.
function planar(ring) {
  const out = [ring[0]];
  for (let i = 1; i < ring.length; i++) {
    let lon = ring[i][0];
    const prev = out[i - 1][0];
    while (lon - prev > 180) lon -= 360;
    while (lon - prev < -180) lon += 360;
    out.push([lon, ring[i][1]]);
  }
  let back = ring[0][0] - out.at(-1)[0];
  while (back > 180) back -= 360;
  while (back < -180) back += 360;
  const closed = out.at(-1)[0] + back;
  if (Math.abs(closed - out[0][0]) > 1) {
    const pole = out.reduce((sum, p) => sum + p[1], 0) < 0 ? -90 : 90;
    out.push([closed, pole], [out[0][0], pole]);
  }
  return out;
}

// Points on the antimeridian or the south pole are where Natural Earth cut a shape, not coast: simplification keeps
// them, so the two halves of a cut shape still meet.
const isCut = ([lon, lat]) => Math.abs(lon) > 179.99 || lat < -89.99;

function simplify(points) {
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  points.forEach((p, i) => isCut(p) && (keep[i] = 1));
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = points[a];
    const [bx, by] = points[b];
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    let worst = -1;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((points[i][0] - ax) * dy - (points[i][1] - ay) * dx) / len;
      if (d > worst) [worst, at] = [d, i];
    }
    if (worst > TOLERANCE) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

function densify(points) {
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const [lon, lat] = points[i];
    const [lon2, lat2] = points[(i + 1) % points.length];
    let dl = lon2 - lon;
    if (dl > 180) dl -= 360;
    if (dl < -180) dl += 360;
    const steps = Math.ceil(Math.hypot(dl * Math.cos((lat * Math.PI) / 180), lat2 - lat) / MAX_EDGE);
    out.push(points[i]);
    for (let k = 1; k < steps; k++) {
      let x = lon + (dl * k) / steps;
      if (x > 180) x -= 360;
      if (x < -180) x += 360;
      out.push([x, lat + ((lat2 - lat) * k) / steps]);
    }
  }
  return out;
}

const rings = [];
for (const polygon of polygons) {
  polygon.forEach((indexes, k) => {
    let ring = ringOf(indexes);
    if (ring.length > 1 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1]) ring.pop();
    if (Math.abs(area(ring)) < MIN_AREA) return;
    ring = densify(simplify(ring));
    // The globe fills with the nonzero rule: outer rings run counter-clockwise in (lon, lat), holes clockwise.
    const outer = k === 0;
    if ((area(planar(ring)) > 0) !== outer) ring.reverse();
    const flat = [];
    for (const [lon, lat] of ring) {
      const x = Math.round(lon * 10);
      const y = Math.round(lat * 10);
      if (flat.length && flat.at(-2) === x && flat.at(-1) === y) continue;
      flat.push(x, y);
    }
    if (flat.length >= 6) rings.push(flat);
  });
}

// The dot texture: an equal-area grid, kept where it falls on land.
const shapes = rings.map((r) => {
  const pts = [];
  for (let i = 0; i < r.length; i += 2) pts.push([r[i] / 10, r[i + 1] / 10]);
  return planar(pts);
});
const inShape = (pts, lon, lat) => {
  let odd = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[j];
    if (y1 <= lat !== y2 <= lat && lon < x1 + ((lat - y1) * (x2 - x1)) / (y2 - y1)) odd = !odd;
  }
  return odd;
};
const inside = (lon, lat) =>
  shapes.reduce((odd, pts) => (inShape(pts, lon, lat) || inShape(pts, lon + 360, lat) || inShape(pts, lon - 360, lat) ? !odd : odd), false);
const dots = [];
for (let lat = -84; lat <= 84.01; lat += 2.4) {
  const step = Math.min(12, 2.4 / Math.cos((lat * Math.PI) / 180));
  for (let lon = -180 + step / 2; lon < 180; lon += step) {
    if (inside(lon, lat)) dots.push(Math.round(lon * 10), Math.round(lat * 10));
  }
}

const places = JSON.parse(readFileSync(placesPath, "utf8"))
  .features.map((f) => f.properties)
  .filter((p) => (p.pop_max ?? 0) >= MIN_POPULATION)
  .sort((a, b) => b.pop_max - a.pop_max);
const lights = places.flatMap((p) => [
  Math.round(p.longitude * 10),
  Math.round(p.latitude * 10),
  p.pop_max >= 5_000_000 ? 3 : p.pop_max >= 1_000_000 ? 2 : 1,
]);

const points = rings.reduce((n, r) => n + r.length / 2, 0);
writeFileSync(
  join(root, "src/geo/land.ts"),
  `// Generated by tools/build-geo.mjs from Natural Earth 1:50m land (public domain, via world-atlas). Do not edit.
// Each ring is [lon*10, lat*10, ...]: outer rings counter-clockwise in (lon, lat), holes clockwise.
export const LAND_RINGS: readonly (readonly number[])[] = ${JSON.stringify(rings)};

// Land samples for the globe's dot texture, [lon*10, lat*10, ...] on an equal-area grid.
export const LAND_DOTS: readonly number[] = ${JSON.stringify(dots)};
`,
);
writeFileSync(
  join(root, "src/geo/cities.ts"),
  `// Generated by tools/build-geo.mjs from Natural Earth populated places (public domain). Do not edit.
// Cities of ${MIN_POPULATION.toLocaleString("en")} people or more as [lon*10, lat*10, brightness 1..3, ...], largest first.
export const CITY_LIGHTS: readonly number[] = ${JSON.stringify(lights)};
`,
);
console.log(`${rings.length} rings, ${points} points, ${dots.length / 2} dots, ${places.length} cities`);
