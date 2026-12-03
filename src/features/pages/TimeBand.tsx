// World's time band (desktop): the world's longitudes unrolled west to east, shaded by where it is day, dusk and night
// now, each country a mark at its longitude. Choosing a mark opens its stations; "All" sits before the band.
import { createAnimatedValue, effect, reduceMotion, Scroll, type ScrollRef, signal, Text, token, untracked, View } from "nsh";
import { useMinute } from "../../store/weather";
import { Toggle, ToggleGroup } from "nsh/base";
import { t } from "nsh/i18n";
import { STATIONS } from "../../data/stations";
import { lonDelta } from "../../geo/projection";
import { subsolarPoint } from "../../geo/sun";
import { Glass } from "../../ui/Glass";
import { Icon } from "../../ui/Icon";
import { duration, easing } from "../../ui/motion";

/** Countries the band lists without a built-in station of their own: where their middle is. */
const EXTRA_LON: Record<string, number> = { KR: 127.8, BR: -51.9, CA: -106.3, ES: -3.7, IT: 12.6 };

function lonOf(code: string): number {
  const own = STATIONS.filter((s) => s.countryCode === code && Number.isFinite(s.lon));
  return own.length ? own.reduce((sum, s) => sum + s.lon, 0) / own.length : (EXTRA_LON[code] ?? 0);
}

/** The band's heights in points: label lanes above and below a strip of sky. */
const LANE = 16;
const STRIP = 20;
const HEIGHT = LANE * 2 + STRIP + LANE * 2;
const STRIP_TOP = LANE * 2;

/** How far from the subsolar meridian each light ends, in degrees: day, then dusk, twilight and night. */
const SHADES: [number, "band-day" | "band-dusk" | "band-twilight" | "band-night"][] = [
  [70, "band-day"],
  [90, "band-dusk"],
  [104, "band-twilight"],
  [120, "band-night"],
];

function mix(a: string, b: string, f: number): string {
  const ch = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  const c = [0, 1, 2].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * f).toString(16).padStart(2, "0"));
  return `#${c.join("")}`;
}

function shadeAt(away: number): string {
  const a = Math.abs(away);
  if (a <= SHADES[0][0]) return String(token(SHADES[0][1]));
  for (let i = 1; i < SHADES.length; i++) {
    const [edge, name] = SHADES[i];
    const [from, prev] = SHADES[i - 1];
    if (a <= edge) return mix(String(token(prev)), String(token(name)), (a - from) / (edge - from));
  }
  return String(token("band-night"));
}

/** Labels are set in lanes from the strip outward, below first, so close countries never overlap. */
function lanesOf(marks: { code: string; x: number; width: number }[]) {
  const ends = [-Infinity, -Infinity, -Infinity, -Infinity];
  const order = [2, 1, 3, 0];
  return marks.map((m) => {
    const start = m.x - m.width / 2;
    const lane = order.find((l) => ends[l] + 6 <= start) ?? order.reduce((best, l) => (ends[l] < ends[best] ? l : best), order[0]);
    ends[lane] = m.x + m.width / 2;
    return lane;
  });
}

const widthOf = (text: string) => [...text].reduce((w, c) => w + (c.charCodeAt(0) > 0x2e80 ? 12 : 6.5), 8);

/** `span`: the band's width in points, wider than the screen on phones, where it scrolls sideways under the finger and
 * centers the chosen country. */
export function TimeBand(props: {
  codes: string[];
  all: string;
  value: string;
  onChange: (code: string) => void;
  span?: number;
  /** Where a scrolling band starts centered while "All" is chosen: the tuned station's longitude. */
  home?: number;
}) {
  const width = signal(props.span ?? 0);
  const viewport = signal(0);
  let scroller: ScrollRef | undefined;
  // The shared minute clock: it rests while the app is in the background.
  const now = useMinute();
  const sun = () => subsolarPoint(now()).lon;
  const xOf = (lon: number) => ((lon + 180) / 360) * width();
  const gradient = () => {
    const stops: string[] = [];
    for (let lon = -180; lon <= 180; lon += 5) stops.push(`${shadeAt(lonDelta(sun(), lon))} ${(((lon + 180) / 360) * 100).toFixed(1)}%`);
    return `linear-gradient(90deg, ${stops.join(", ")})`;
  };
  const marks = () => {
    const placed = props.codes
      .map((code) => ({ code, name: t(`country.${code}`), x: xOf(lonOf(code)) }))
      .sort((a, b) => a.x - b.x)
      .map((m) => ({ ...m, width: widthOf(m.name) }));
    const lanes = lanesOf(placed);
    return placed.map((m, i) => ({ ...m, lane: lanes[i] }));
  };
  /** Where a scrolling band starts: centered on `home` (the tuned station), the viewport guessed before it is measured. */
  const start = () => {
    if (!props.span) return 0;
    const x = Number.isFinite(props.home) ? (((props.home as number) + 180) / 360) * props.span : props.span / 2;
    const seen = viewport() || 260;
    return Math.max(0, Math.min(props.span - seen, x - seen / 2));
  };
  const chosen = createAnimatedValue(0);
  effect(() => {
    const m = marks().find((k) => k.code === props.value);
    const w = width();
    untracked(() => {
      if (!m || !w) return;
      if (reduceMotion()) chosen.set(m.x);
      else chosen.timing(m.x, { duration: duration.base, easing: easing.move });
      if (props.span && viewport()) scroller?.scrollTo({ x: Math.max(0, Math.min(props.span - viewport(), m.x - viewport() / 2)), animated: !reduceMotion() });
    });
  });
  const strip = (
        <View class={props.span ? "" : "flex-1"} style={{ height: HEIGHT, width: props.span }} onLayout={({ bounds }) => props.span || width.set(bounds.size.width)}>
          <View
            class="absolute inset-x-0 overflow-hidden rounded-full"
            style={{ top: STRIP_TOP, height: STRIP, backgroundImage: gradient() }}
            accessibilityElementsHidden
          >
            <Each of={marks()} key={(m) => m.code}>
              {(m) => <View class="absolute inset-y-0 w-px bg-foreground/25" style={{ left: m().x }} />}
            </Each>
          </View>
          <View class="absolute items-center justify-center" style={{ top: STRIP_TOP, height: STRIP, width: 20, left: xOf(sun()) - 10 }} accessibilityElementsHidden>
            <Icon name="sun" size="xs" tone="default" />
          </View>
          <If when={props.value !== props.all}>
            <View
              class="absolute rounded-full border-2 border-background bg-primary"
              style={{ top: STRIP_TOP + STRIP / 2 - 6, left: -6, width: 12, height: 12, transform: [{ translateX: chosen }] }}
              accessibilityElementsHidden
            />
          </If>
          <Each of={marks()} key={(m) => m.code}>
            {(m) => {
              const on = () => props.value === m().code;
              const above = () => m().lane < 2;
              // Lane 0 and 3 are the outer ones: their tick reaches across the nearer lane to the strip.
              const top = () => (above() ? m().lane * LANE : STRIP_TOP + STRIP + (m().lane - 2) * LANE);
              const tick = () => (above() ? STRIP_TOP - top() - LANE : top() - STRIP_TOP - STRIP);
              return (
                <Toggle
                  pressed={on()}
                  accessibilityLabel={m().name}
                  onChange={() => props.onChange(m().code)}
                  class="group absolute items-center rounded-(--radius-sm) focus-visible:ring-2 focus-visible:ring-ring"
                  style={{ left: m().x - m().width / 2, width: m().width, top: top(), height: LANE }}
                >
                  <Text
                    class={`line-clamp-1 text-xs leading-4 transition-colors duration-150 ${on() ? "font-semibold text-primary" : "text-muted-foreground group-hover:text-foreground"}`}
                  >
                    {m().name}
                  </Text>
                  <If when={tick() > 0}>
                    <View
                      class={`absolute w-px ${on() ? "bg-primary" : "bg-border"}`}
                      style={above() ? { top: LANE, height: tick() } : { bottom: LANE, height: tick() }}
                    />
                  </If>
                </Toggle>
              );
            }}
          </Each>
        </View>
  );
  return (
    <Glass class={`flex-row items-center gap-3 py-3 pl-3 ${props.span ? "pr-0" : "pr-4"}`} testID="time-band">
      <ToggleGroup class="flex-1 flex-row items-center gap-3">
        <Toggle
          pressed={props.value === props.all}
          accessibilityLabel={t("world.all")}
          onChange={() => props.onChange(props.all)}
          class={`h-8 items-center justify-center rounded-full px-3.5 transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring ${
            props.value === props.all ? "bg-primary" : "bg-raised-2 hover:bg-hover active:bg-press"
          }`}
        >
          <Text class={`text-sm ${props.value === props.all ? "font-semibold text-primary-foreground" : "font-medium text-foreground"}`}>{t("world.all")}</Text>
        </Toggle>
        <If when={props.span} else={strip}>
          <Scroll
            ref={(ref) => (scroller = ref)}
            horizontal
            scrollbar={false}
            class="flex-1"
            onLayout={({ bounds }) => {
              const first = !viewport();
              viewport.set(bounds.size.width);
              // Once the width is known, center on home; later tunings leave where the listener scrolled alone.
              if (first && props.value === props.all) scroller?.scrollTo({ x: untracked(start), animated: false });
            }}
            contentOffset={{ x: untracked(start) }}
          >
            {strip}
          </Scroll>
        </If>
      </ToggleGroup>
    </Glass>
  );
}
