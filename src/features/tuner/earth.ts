// The globe as seen from orbit, drawn by two shaders around the land Canvas: the sphere below it (sunlit sea, its
// glint, the atmosphere's glow past the limb) and the light above it (day and night per pixel, the twilight, clouds
// that turn with the Earth, the haze toward the limb). Both read one set of uniforms.

const COMMON = /* wgsl */ `
struct Uniforms {
  sun: vec4f,
  frame: vec4f,
  ocean: vec4f,
  deep: vec4f,
  glint: vec4f,
  air: vec4f,
  night: vec4f,
  dusk: vec4f,
  cloud: vec4f,
  ice: vec4f,
  halo: f32,
  clouds: f32,
  shadow: f32,
  time: f32,
}

// sun: the sun's direction in view space (x right, y down, z toward the viewer), as the Canvas projects.
// frame: the view's longitude (radians), the sine and cosine of its tilt, and the sphere's radius over half the box.
// time: seconds for the clouds' drift, stepped by the app rather than nsh.time, which would redraw every frame.
fn disc(uv: vec2f) -> vec2f {
  return (uv * 2.0 - 1.0) / uniforms.frame.w;
}

// One point, in disc units: the width of the limb's antialiasing.
fn hairline() -> f32 {
  return 2.0 / (nsh.size.x * uniforms.frame.w);
}
`;

const BASE = /* wgsl */ `${COMMON}
fn shade(uv: vec2f) -> vec4f {
  let p = disc(uv);
  let r = length(p);
  let sun = uniforms.sun.xyz;
  if (r > 1.0) {
    let d = (r - 1.0) / uniforms.halo;
    let toward = 0.4 + 0.6 * max(dot(p / r, sun.xy), 0.0) + 0.3 * max(sun.z, 0.0);
    let a = exp(-d * 3.4) * (1.0 - smoothstep(0.8, 1.0, d)) * uniforms.air.a * toward;
    return vec4f(uniforms.air.rgb, a);
  }
  let n = vec3f(p.x, p.y, sqrt(max(0.0, 1.0 - r * r)));
  let light = dot(n, sun);
  var color = mix(uniforms.deep.rgb, uniforms.ocean.rgb, smoothstep(-0.2, 0.85, light));
  // Scattering lifts the limb toward the atmosphere's blue on the day side.
  color = mix(color, uniforms.air.rgb, pow(1.0 - n.z, 3.0) * 0.5 * smoothstep(-0.25, 0.4, light));
  let h = normalize(sun + vec3f(0.0, 0.0, 1.0));
  let glint = pow(max(dot(n, h), 0.0), 70.0) * smoothstep(0.0, 0.2, light);
  color = color + uniforms.glint.rgb * glint * 0.5;
  return vec4f(color, 1.0 - smoothstep(1.0 - hairline(), 1.0, r));
}
`;

const LIGHT = /* wgsl */ `${COMMON}
// Integer hashes keep each cell's random the same on every GPU.
fn hash(c: vec3i) -> f32 {
  let u = bitcast<vec3u>(c);
  var n = (u.x * 1597334677u) ^ (u.y * 3812015801u) ^ (u.z * 2798796415u);
  n = (n ^ (n >> 16u)) * 2246822519u;
  n = n ^ (n >> 13u);
  return f32(n) * (1.0 / 4294967295.0);
}

fn noise(p: vec3f) -> f32 {
  let i = vec3i(floor(p));
  let f = fract(p);
  let s = f * f * (3.0 - 2.0 * f);
  let a = mix(hash(i), hash(i + vec3i(1, 0, 0)), s.x);
  let b = mix(hash(i + vec3i(0, 1, 0)), hash(i + vec3i(1, 1, 0)), s.x);
  let c = mix(hash(i + vec3i(0, 0, 1)), hash(i + vec3i(1, 0, 1)), s.x);
  let d = mix(hash(i + vec3i(0, 1, 1)), hash(i + vec3i(1, 1, 1)), s.x);
  return mix(mix(a, b, s.y), mix(c, d, s.y), s.z);
}

fn fbm(p: vec3f) -> f32 {
  var v = 0.0;
  var a = 0.5;
  var q = p;
  for (var i = 0; i < 4; i = i + 1) {
    v = v + a * noise(q);
    q = q * 2.07 + vec3f(17.0, 9.0, 31.0);
    a = a * 0.5;
  }
  return v;
}

// A point of the disc back on the Earth, so the clouds stay where they are on it as it turns.
fn world(n: vec3f) -> vec3f {
  let up = -n.y;
  let wy = uniforms.frame.z * up + uniforms.frame.y * n.z;
  let wz = -uniforms.frame.y * up + uniforms.frame.z * n.z;
  let l = uniforms.frame.x;
  return vec3f(n.x * cos(l) + wz * sin(l), wy, -n.x * sin(l) + wz * cos(l));
}

fn cloudCover(w: vec3f, drift: f32) -> f32 {
  let q = vec3f(w.x * cos(drift) - w.z * sin(drift), w.y, w.x * sin(drift) + w.z * cos(drift));
  return smoothstep(0.6 - uniforms.clouds * 0.16, 0.84, fbm(q * 2.8 + vec3f(1.7, 9.2, 3.1)));
}

fn over(dst: vec4f, rgb: vec3f, a: f32) -> vec4f {
  let out = a + dst.a * (1.0 - a);
  if (out <= 0.0) {
    return vec4f(0.0);
  }
  return vec4f((rgb * a + dst.rgb * dst.a * (1.0 - a)) / out, out);
}

fn scene(uv: vec2f, t: f32) -> vec4f {
  let p = disc(uv);
  let r = length(p);
  if (r >= 1.0) {
    return vec4f(0.0);
  }
  let n = vec3f(p.x, p.y, sqrt(max(0.0, 1.0 - r * r)));
  let light = dot(n, uniforms.sun.xyz);
  var acc = vec4f(0.0);

  // Snow and sea ice toward the poles, fading in from about 60 degrees of latitude.
  let pole = smoothstep(0.86, 0.97, abs(world(n).y));
  acc = over(acc, uniforms.ice.rgb, pole * uniforms.ice.a * (0.35 + 0.65 * smoothstep(-0.12, 0.35, light)));

  // Clouds drift east, slowly enough to read as weather rather than motion. Each casts a soft shadow away from the
  // sun, which is what makes them read on a pale atlas.
  let drift = t * 0.003;
  let lit = smoothstep(-0.12, 0.35, light);
  if (uniforms.shadow > 0.0) {
    let ps = p - uniforms.sun.xy * 0.03;
    let rs = min(length(ps), 0.999);
    let shaded = cloudCover(world(vec3f(ps.x, ps.y, sqrt(1.0 - rs * rs))), drift);
    acc = over(acc, uniforms.night.rgb, shaded * uniforms.shadow * lit);
  }
  let cover = cloudCover(world(n), drift);
  acc = over(acc, uniforms.cloud.rgb * (0.5 + 0.5 * lit), cover * uniforms.cloud.a * (0.3 + 0.7 * lit));

  // Night falls through the twilights: full dark once the sun is about 14 degrees down.
  acc = over(acc, uniforms.night.rgb, smoothstep(0.06, -0.24, light) * uniforms.night.a);

  // The terminator's warm band, thinning toward the limb with the sphere.
  let dusk = exp(-pow(light / 0.06, 2.0)) * smoothstep(0.0, 0.3, n.z);
  acc = over(acc, uniforms.dusk.rgb, dusk * uniforms.dusk.a);

  acc = over(acc, uniforms.air.rgb, pow(1.0 - n.z, 2.2) * 0.35 * smoothstep(-0.2, 0.5, light));
  return vec4f(acc.rgb, acc.a * (1.0 - smoothstep(1.0 - hairline(), 1.0, r)));
}
`;

export const EARTH_BASE = BASE;
export const EARTH_LIGHT = `${LIGHT}
fn shade(uv: vec2f) -> vec4f { return scene(uv, uniforms.time); }`;
/** Under reduced motion the clouds hold still. */
export const EARTH_LIGHT_STILL = `${LIGHT}
fn shade(uv: vec2f) -> vec4f { return scene(uv, 0.0); }`;
