// The sky over the tuned city, behind the globe: its rain, snow, clouds, fog, storm light or stars, drawn by a shader
// (or a Canvas where the shell has no shader renderer) from the city's real weather (store/weather). Layered near to far as flutter_weather_bg's scenes are (MIT; the
// design, not its code): near streaks and flakes are larger, faster and stronger. It fades out toward the page below.
import {
  Animated,
  AnimatedValue,
  Canvas,
  type CanvasRenderingContext2D,
  cleanup,
  createAnimatedValue,
  Easing,
  effect,
  reduceMotion,
  Shader,
  shadersAvailable,
  signal,
  token,
  untracked,
  View,
  type ViewStyle,
} from "nsh";
import type { Station } from "../../data/stations";
import { useWeather, type Weather } from "../../store/weather";
import { isPlayerSheetOpen } from "../../store/nav";
import { duration, loopRate, unseen } from "../../ui/motion";

/** Nothing shows the tuner: the app is in the background, or the phone's player sheet covers the page. */
const resting = () => unseen() || isPlayerSheetOpen();

/** Scene kinds, as the shader reads them. */
const KIND = { day: 0, night: 1, cloudy: 2, fog: 3, rain: 4, snow: 5, storm: 6 } as const;

function sceneOf(w: Weather): { kind: number; amount: number } {
  switch (w.sky) {
    case "drizzle":
    case "rain":
      return { kind: KIND.rain, amount: w.amount || 0.4 };
    case "snow":
      return { kind: KIND.snow, amount: w.amount || 0.4 };
    case "storm":
      return { kind: KIND.storm, amount: w.amount || 0.8 };
    case "fog":
      return { kind: KIND.fog, amount: 0 };
    case "cloudy":
      return { kind: KIND.cloudy, amount: 0 };
    default:
      return { kind: w.day ? KIND.day : KIND.night, amount: 0 };
  }
}

// Integer hashes (as the Shader guide advises) keep each cell's random the same on every GPU.
const COMMON = /* wgsl */ `
struct Uniforms {
  ink: vec4f,
  flake: vec4f,
  wash: vec4f,
  haze: vec4f,
  glow: vec4f,
  kind: f32,
  amount: f32,
  cloud: f32,
  wind: f32,
  presence: f32,
  clock: f32,
  upscale: f32,
}

fn hash(c: vec2i) -> f32 {
  let u = bitcast<vec2u>(c);
  var n = (u.x * 1597334677u) ^ (u.y * 3812015801u);
  n = (n ^ (n >> 16u)) * 2246822519u;
  n = n ^ (n >> 13u);
  return f32(n) * (1.0 / 4294967295.0);
}

fn noise(p: vec2f) -> f32 {
  let i = vec2i(floor(p));
  let f = fract(p);
  let s = f * f * (3.0 - 2.0 * f);
  let a = hash(i);
  let b = hash(i + vec2i(1, 0));
  let c = hash(i + vec2i(0, 1));
  let d = hash(i + vec2i(1, 1));
  return mix(mix(a, b, s.x), mix(c, d, s.x), s.y);
}

fn clouds(p: vec2f) -> f32 {
  var v = 0.0;
  var a = 0.5;
  var q = p;
  for (var i = 0; i < 4; i = i + 1) {
    v = v + a * noise(q);
    q = q * 2.03 + vec2f(17.0, 9.0);
    a = a * 0.5;
  }
  return v;
}

// One layer of rain: thin streaks in leaning columns. depth 1 is near: larger, faster, stronger.
fn rain(p: vec2f, t: f32, depth: f32, amount: f32, lean: f32) -> f32 {
  let cw = 9.0 + 9.0 * depth;
  let ch = 70.0 + 70.0 * depth;
  let q = vec2f(p.x - p.y * lean, p.y);
  let col = floor(q.x / cw);
  let hc = hash(vec2i(i32(col), 7));
  let y = q.y - t * (420.0 + 520.0 * depth) * (0.85 + 0.3 * hc) - hc * 977.0;
  let row = floor(y / ch);
  let h = hash(vec2i(i32(col), i32(row)));
  if (h > amount) { return 0.0; }
  let fy = fract(y / ch);
  let len = 0.16 + 0.14 * h;
  let x0 = (0.2 + 0.6 * hash(vec2i(i32(row), i32(col) + 31))) * cw;
  let dx = abs(fract(q.x / cw) * cw - x0);
  let line = smoothstep(0.35 + 0.5 * depth, 0.0, dx);
  let along = smoothstep(0.0, len, fy) * step(fy, len);
  return line * along;
}

// One layer of snow: soft flakes drifting with the wind and swaying.
fn snow(p: vec2f, t: f32, depth: f32, amount: f32, drift: f32) -> f32 {
  let cell = 22.0 + 30.0 * depth;
  let q = p - vec2f(t * drift * (10.0 + 18.0 * depth), t * (14.0 + 26.0 * depth));
  let c = vec2i(floor(q / cell));
  let h = hash(c);
  if (h > amount) { return 0.0; }
  let h2 = hash(c + vec2i(17, 3));
  let sway = sin(t * (0.5 + h) + h * 6.283) * cell * 0.2;
  let at = (vec2f(c) + vec2f(0.2 + 0.6 * h2, 0.2 + 0.6 * h)) * cell + vec2f(sway, 0.0);
  let r = 0.7 + (0.6 + 1.2 * h2) * depth;
  return smoothstep(r + 0.6, r * 0.3, distance(q, at));
}

fn stars(p: vec2f, t: f32) -> f32 {
  let cell = 28.0;
  let c = vec2i(floor(p / cell));
  let h = hash(c);
  if (h > 0.45) { return 0.0; }
  let h2 = hash(c + vec2i(5, 11));
  let at = (vec2f(c) + vec2f(0.15 + 0.7 * h2, 0.15 + 0.7 * h / 0.45)) * cell;
  let twinkle = 0.6 + 0.4 * sin(t * (0.8 + 2.2 * h2) + h * 40.0);
  let r = 0.7 + 0.9 * h2;
  // A sharp core and a faint halo.
  let d = distance(p, at);
  return (smoothstep(r + 0.6, 0.0, d) + smoothstep(r * 5.0, 0.0, d) * 0.15) * twinkle * (0.45 + 0.55 * h2);
}

fn scene(uv: vec2f, t: f32) -> vec4f {
  let fade = smoothstep(1.0, 0.62, uv.y) * smoothstep(0.0, 0.08, uv.y) * uniforms.presence;
  if (fade <= 0.0) { return vec4f(0.0); }
  let p = uv * nsh.size * uniforms.upscale;
  let kind = i32(uniforms.kind + 0.5);
  // Where the fade leaves under a hundredth, falling rain and snow would not show: their layers are skipped there.
  let falls = fade > 0.01;
  var ink = 0.0;
  var flake = 0.0;
  var haze = 0.0;
  var glow = 0.0;
  let wet = kind == 4 || kind == 6;
  if (wet && falls) {
    let lean = clamp(uniforms.wind / 60.0, -0.45, 0.45);
    let a = uniforms.amount;
    ink = rain(p, t, 0.15, a * 0.9, lean) * 0.16 + rain(p, t, 0.5, a * 0.7, lean) * 0.26 + rain(p, t, 1.0, a * 0.5, lean) * 0.4;
  }
  if (kind == 5 && falls) {
    let drift = clamp(uniforms.wind / 30.0, -1.0, 1.0);
    let a = uniforms.amount;
    flake = snow(p, t, 0.15, a * 0.8, drift) * 0.45 + snow(p, t, 0.5, a * 0.6, drift) * 0.7 + snow(p, t, 1.0, a * 0.45, drift) * 0.95;
  }
  if (kind == 1 && uv.y < 0.8) {
    flake = stars(p, t) * (1.0 - uniforms.cloud) * smoothstep(0.8, 0.15, uv.y);
  }
  // Clouds drift with the wind; fog lies in low bands.
  let cover = select(uniforms.cloud, max(uniforms.cloud, 0.8), kind == 2 || wet || kind == 5);
  // The clouds' noise is the dearest work here, and their haze is gone below 0.9.
  if ((cover > 0.05 || kind == 3) && uv.y < 0.9) {
    let q = p / 150.0 + vec2f(t * 0.012 * (1.0 + uniforms.wind / 20.0), 0.0);
    let c = clouds(q);
    haze = smoothstep(1.0 - cover * 0.75, 1.15, c + 0.25) * 0.22 * smoothstep(0.9, 0.0, uv.y);
  }
  if (kind == 3) {
    let band = clouds(vec2f(p.x / 240.0 + t * 0.02, p.y / 60.0));
    haze = max(haze, smoothstep(0.35, 0.8, band) * 0.3 * smoothstep(0.15, 0.7, uv.y));
  }
  if (kind == 6) {
    // Lightning: now and then the sky lights up and fades.
    let slot = floor(t / 0.9);
    let strike = step(0.88, hash(vec2i(i32(slot), 3)));
    haze = haze + strike * exp(-fract(t / 0.9) * 7.0) * 0.35;
  }
  if (kind == 0) {
    glow = smoothstep(0.75, 0.0, distance(uv * vec2f(nsh.size.x / nsh.size.y, 1.0), vec2f(nsh.size.x / nsh.size.y * 0.88, -0.05))) * 0.16 * (1.0 - uniforms.cloud * 0.7);
  }
  // The sky's own tone: a night or a wet sky is darker (on the paper atlas, a cool slate the flakes show on).
  var tone = 0.0;
  if (kind == 1) { tone = 0.26; }
  if (wet || kind == 5) { tone = 0.18; }
  if (kind == 2 || kind == 3) { tone = 0.1; }
  let wash = tone * uniforms.wash.a * smoothstep(0.95, 0.0, uv.y);
  // Layers over each other, back to front: wash, haze, glow, rain, flakes.
  var rgb = uniforms.wash.rgb;
  var a = wash;
  let layers = array<vec4f, 4>(
    vec4f(uniforms.haze.rgb, haze),
    vec4f(uniforms.glow.rgb, glow),
    vec4f(uniforms.ink.rgb, ink),
    vec4f(uniforms.flake.rgb, flake),
  );
  for (var i = 0; i < 4; i = i + 1) {
    let l = clamp(layers[i].a, 0.0, 1.0);
    let out = l + a * (1.0 - l);
    if (out > 0.0) { rgb = (layers[i].rgb * l + rgb * a * (1.0 - l)) / out; }
    a = out;
  }
  if (a <= 0.0005) { return vec4f(0.0); }
  return vec4f(rgb, a * fade);
}
`;

/**
 * Weather that moves reads a clock the app runs natively at the scene's rate (rain and snow 20 Hz, drifting clouds,
 * fog and stars 15 Hz) rather than `nsh.time`, which would draw at the display's 60 or 120; a still sky draws once.
 */
const MOVING = `${COMMON}
fn shade(uv: vec2f) -> vec4f { return scene(uv, uniforms.clock); }`;
const STILL = `${COMMON}
fn shade(uv: vec2f) -> vec4f { return scene(uv, 0.0); }`;

// ---- The same sky on a Canvas, for shells packaged without the shader renderer (the first installers). ----
// Every particle's position is an animated value of one looping phase (`mod` wraps it), so the platform redraws it
// natively each frame and the app's code does nothing while it falls.

/** A stable random per particle, so a city's sky looks the same each time. */
function seeded(seed: number) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
}

const CLOCK_LAP = 3600;
/** How much the sky is scaled up from the size it draws at. */
const UPSCALE = 2;
const RAIN_LOOP_MS = 6000;
const SLOW_LOOP_MS = 40000;

function SkyCanvas(props: { weather: Weather; seed: number }) {
  const fast = new AnimatedValue(0);
  const slow = new AnimatedValue(0);
  const flash = new AnimatedValue(0);
  effect(() => {
    if (reduceMotion() || resting()) return;
    const loops = [
      Animated.loop(Animated.timing(fast, { toValue: 1, duration: RAIN_LOOP_MS, easing: Easing.linear })),
      Animated.loop(Animated.timing(slow, { toValue: 1, duration: SLOW_LOOP_MS, easing: Easing.linear })),
    ];
    for (const l of loops) l.start();
    cleanup(() => loops.forEach((l) => l.stop()));
  });
  // Lightning now and then: a quick flash that fades.
  effect(() => {
    if (sceneOf(props.weather).kind !== KIND.storm || reduceMotion() || resting()) return;
    let timer: ReturnType<typeof setTimeout>;
    const strike = () => {
      flash.keyframes([0, 0.35, 0.1, 0.28, 0], { duration: 700 });
      timer = setTimeout(strike, 4000 + Math.random() * 7000);
    };
    timer = setTimeout(strike, 2500);
    cleanup(() => clearTimeout(timer));
  });

  const draw = (cx: CanvasRenderingContext2D, size: { width: number; height: number }) => {
    const W = size.width;
    const H = size.height;
    const w = props.weather;
    const { kind, amount } = sceneOf(w);
    const still = reduceMotion();
    const random = seeded(props.seed);
    const ink = String(token("foreground"));
    const flake = String(token("sky-flake"));
    const haze = String(token("muted-foreground"));
    const washColor = String(token("sky-wash"));
    const wet = kind === KIND.rain || kind === KIND.storm;
    const tone = kind === KIND.night ? 0.26 : wet || kind === KIND.snow ? 0.18 : kind === KIND.cloudy || kind === KIND.fog ? 0.1 : 0;

    // The sky's tone, strongest at the top.
    if (tone > 0) {
      const g = cx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, washColor);
      g.addColorStop(1, "transparent");
      cx.globalAlpha = tone * alphaOf(washColor);
      cx.fillStyle = g;
      cx.fillRect(0, 0, W, H);
      cx.globalAlpha = 1;
    }

    // Clouds or fog: soft blobs drifting with the wind.
    const cover = wet || kind === KIND.snow || kind === KIND.cloudy ? Math.max(w.cloud, 0.8) : w.cloud;
    if (cover > 0.2 || kind === KIND.fog) {
      const blobs = kind === KIND.fog ? 6 : Math.round(cover * 5);
      const dir = w.windEast < 0 ? -1 : 1;
      for (let i = 0; i < blobs; i++) {
        const r = 70 + random() * 90;
        const y = kind === KIND.fog ? H * (0.45 + random() * 0.35) : H * (0.05 + random() * 0.45);
        const span = W + r * 2;
        const x = slow.mul(span * dir).add(random() * span).mod(span).sub(r);
        const g = cx.createRadialGradient(0, 0, 0, 0, 0, r);
        g.addColorStop(0, haze);
        g.addColorStop(1, "transparent");
        cx.save();
        cx.translate(x, y);
        cx.scale(1.8, kind === KIND.fog ? 0.45 : 0.7);
        cx.globalAlpha = kind === KIND.fog ? 0.16 : 0.1;
        cx.fillStyle = g;
        cx.beginPath();
        cx.arc(0, 0, r, 0, Math.PI * 2);
        cx.fill();
        cx.restore();
      }
      cx.globalAlpha = 1;
    }

    // Rain: three depths of streaks leaning with the wind; near ones longer, faster, stronger.
    if (wet && !still) {
      const lean = Math.max(-0.45, Math.min(0.45, w.windEast / 60));
      cx.strokeStyle = ink;
      cx.lineCap = "round";
      for (const [depth, alpha, density] of [
        [0.15, 0.16, 60],
        [0.5, 0.26, 45],
        [1, 0.4, 26],
      ] as const) {
        const count = Math.round(density * amount * (W / 400));
        const len = 10 + 16 * depth;
        const span = H + len;
        const laps = Math.max(1, Math.round(((420 + 520 * depth) * RAIN_LOOP_MS) / 1000 / span));
        cx.lineWidth = 0.6 + 0.7 * depth;
        cx.globalAlpha = alpha;
        cx.beginPath();
        for (let i = 0; i < count; i++) {
          const y = fast.mul(span * laps).add(random() * span).mod(span).sub(len);
          const x0 = random() * (W + H * Math.abs(lean)) - (lean > 0 ? H * lean : 0);
          const x = y.mul(lean).add(x0);
          cx.moveTo(x, y);
          cx.lineTo(x.add(lean * len), y.add(len));
        }
        cx.stroke();
      }
      cx.globalAlpha = 1;
    }

    // Snow: soft flakes drifting with the wind and swaying.
    if (kind === KIND.snow && !still) {
      const drift = Math.max(-1, Math.min(1, w.windEast / 30));
      cx.fillStyle = flake;
      for (const [depth, alpha, density] of [
        [0.15, 0.45, 34],
        [0.5, 0.7, 24],
        [1, 0.95, 14],
      ] as const) {
        const count = Math.round(density * amount * (W / 400));
        const span = H + 10;
        const laps = Math.max(1, Math.round(((14 + 26 * depth) * SLOW_LOOP_MS) / 1000 / span));
        cx.globalAlpha = alpha;
        cx.beginPath();
        for (let i = 0; i < count; i++) {
          const y = slow.mul(span * laps).add(random() * span).mod(span).sub(5);
          const swayPhase = slow.mul(laps * 6).add(random()).mod(1);
          const sway = swayPhase.interpolate({ inputRange: [0, 0.5, 1], outputRange: [-6 * depth - 2, 6 * depth + 2, -6 * depth - 2], easing: Easing.inOut(Easing.sin) });
          const x = y.mul(drift * 0.6).add(random() * W).add(sway);
          const r = 0.7 + (0.6 + 1.2 * random()) * depth;
          cx.moveTo(x.add(r), y);
          cx.arc(x, y, r, 0, Math.PI * 2);
        }
        cx.fill();
      }
      cx.globalAlpha = 1;
    }

    // Stars on a clear night, twinkling each at its own pace.
    if (kind === KIND.night) {
      cx.fillStyle = flake;
      const count = Math.round(70 * (1 - w.cloud) * (W / 400));
      for (let i = 0; i < count; i++) {
        const x = random() * W;
        const y = random() * H * 0.7;
        const r = 0.6 + random() * 0.9;
        const twinkle = slow.mul(4 + Math.floor(random() * 8)).add(random()).mod(1);
        cx.globalAlpha = still ? 0.6 : twinkle.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.25, 0.85, 0.25] });
        cx.beginPath();
        cx.arc(x, y, r, 0, Math.PI * 2);
        cx.fill();
      }
      cx.globalAlpha = 1;
    }

    // Lightning lights the whole sky.
    if (kind === KIND.storm) {
      cx.globalAlpha = flash;
      cx.fillStyle = flake;
      cx.fillRect(0, 0, W, H);
      cx.globalAlpha = 1;
    }

    // Fade it all out toward the page below, and in at the top edge.
    const mask = cx.createLinearGradient(0, 0, 0, H);
    mask.addColorStop(0, "rgba(0,0,0,0)");
    mask.addColorStop(0.08, "rgba(0,0,0,1)");
    mask.addColorStop(0.62, "rgba(0,0,0,1)");
    mask.addColorStop(1, "rgba(0,0,0,0)");
    cx.globalCompositeOperation = "destination-in";
    cx.fillStyle = mask;
    cx.fillRect(0, 0, W, H);
    cx.globalCompositeOperation = "source-over";
  };
  return <Canvas style={{ flex: 1 }} draw={draw} />;
}

/** The alpha of a CSS color token (rgba(...) or a hex), 1 when it has none. */
function alphaOf(color: string): number {
  const m = /rgba\([^)]*,\s*([\d.]+)\s*\)/.exec(color);
  return m ? Number(m[1]) : 1;
}

/**
 * The sky of `station`'s city, filling its parent behind what comes after it (give the parent `relative`). It is a
 * sibling, not a wrapper, so the tuner is never remounted when the weather arrives; nothing shows without shaders.
 */
function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function WeatherSky(props: { station: Station; style?: ViewStyle }) {
  const weather = useWeather(() => props.station);
  const presence = new AnimatedValue(0);
  // The sky drawn: it changes only once the old one faded, so another city's weather crossfades in.
  const shown = signal<Weather | null>(null);
  let key = "";
  effect(() => {
    const w = weather();
    const next = w ? `${props.station.id}:${w.sky}:${w.day}:${w.amount}` : "";
    untracked(() => {
      if (next === key) {
        if (w) shown.set(w);
        return;
      }
      key = next;
      const swap = () => {
        shown.set(w);
        if (w) presence.timing(1, { duration: duration.slow * 2, easing: Easing.out(Easing.cubic) });
      };
      if (shown()) presence.timing(0, { duration: duration.base, easing: Easing.in(Easing.quad) }).then(swap);
      else swap();
    });
  });
  const scene = () => {
    const w = shown();
    return w ? sceneOf(w) : null;
  };
  const moving = () => {
    const s = scene();
    return !!s && s.kind !== KIND.day && !reduceMotion();
  };
  // One hour of seconds per lap: the loop jumps back once an hour, unseen among the drops.
  const clock = createAnimatedValue(0);
  effect(() => {
    const s = scene();
    if (!moving() || resting() || !s) return;
    const falling = s.kind === KIND.rain || s.kind === KIND.snow || s.kind === KIND.storm;
    const loop = Animated.loop(
      Animated.timing(clock, { toValue: CLOCK_LAP, duration: CLOCK_LAP * 1000, easing: Easing.linear, frameRate: falling ? loopRate.weather : loopRate.drift }),
    );
    loop.start();
    cleanup(() => loop.stop());
  });
  const uniforms = () => {
    const w = shown();
    const s = scene();
    return {
      ink: String(token("foreground")),
      flake: String(token("sky-flake")),
      wash: String(token("sky-wash")),
      haze: String(token("muted-foreground")),
      glow: String(token("primary")),
      kind: s?.kind ?? 0,
      // Under reduced motion the sky keeps its light and clouds, without falling rain or snow.
      amount: reduceMotion() ? 0 : (s?.amount ?? 0),
      cloud: w?.cloud ?? 0,
      wind: w?.windEast ?? 0,
      presence,
      clock,
      upscale: UPSCALE,
    };
  };
  const box = [{ position: "absolute" as const, left: 0, right: 0, top: 0, bottom: 0 }, props.style ?? {}];
  // Every frame is drawn at the screen's scale and handed to the compositor, so its pixels are the cost: the sky draws
  // at half size and is scaled up, a quarter of the pixels for a soft sky that looks the same.
  const halfBox: ViewStyle = {
    position: "absolute",
    left: 0,
    top: 0,
    width: `${100 / UPSCALE}%` as `${number}%`,
    height: `${100 / UPSCALE}%` as `${number}%`,
    scale: UPSCALE,
    transformOrigin: "top left",
  };
  return (
    <If when={shown()}>
      {(w) => (
        <If
          when={shadersAvailable()}
          else={
            <View style={[...box, { opacity: presence }]} accessibilityElementsHidden>
              <SkyCanvas weather={w()} seed={seedOf(props.station.id)} />
            </View>
          }
        >
          <View style={box} accessibilityElementsHidden>
            <Shader source={moving() ? MOVING : STILL} uniforms={uniforms()} paused={resting()} style={halfBox} />
          </View>
        </If>
      )}
    </If>
  );
}
