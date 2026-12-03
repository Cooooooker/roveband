// Favorites on the desktop: a window per station onto its city's sky now. The sky's light comes from the sun's height
// there (day, twilight, night), its clock and weather from the city's forecast; the windows run from early morning to
// late at night.
import { Canvas, type CanvasRenderingContext2D, type JSX, Scroll, signal, Text, token, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { t } from "nsh/i18n";
import { nameOf } from "../../data/station-text";
import type { Station } from "../../data/stations";
import { sunElevation } from "../../geo/sun";
import { openStation } from "../../store/nav";
import { currentStation, isPlaying, playStation } from "../../store/player";
import { skyIcon, useLocalTime, useMinute, useWeather } from "../../store/weather";
import { IconButton } from "../../ui/Button";
import { glassStyle } from "../../ui/Glass";
import { Icon } from "../../ui/Icon";
import { StationArt } from "../stations/StationArt";

type Light = "day" | "overcast" | "twilight" | "night";

/** The sun 6° below the horizon ends civil twilight; above 4° it is plainly day. */
function lightOf(elevation: number, cloudy: boolean): Light {
  if (elevation > 4) return cloudy ? "overcast" : "day";
  if (elevation > -6) return "twilight";
  return "night";
}

const SKIES: Record<Light, () => string> = {
  day: () => `linear-gradient(180deg, ${token("window-day-top")} 0%, ${token("window-day-bottom")} 100%)`,
  overcast: () => `linear-gradient(180deg, ${token("window-overcast-top")} 0%, ${token("window-overcast-bottom")} 100%)`,
  twilight: () =>
    `linear-gradient(180deg, ${token("window-twilight-top")} 0%, ${token("window-twilight-mid")} 70%, ${token("window-twilight-glow")} 100%)`,
  night: () => `linear-gradient(180deg, ${token("window-night-top")} 0%, ${token("window-night-bottom")} 100%)`,
};

/** Hours past local solar midnight, for the order: early morning (4 a.m.) first. */
const solarHour = (s: Station, ms: number) => {
  const utc = (ms / 3_600_000) % 24;
  return (((utc + (Number.isFinite(s.lon) ? s.lon / 15 : 0) - 4) % 24) + 24) % 24;
};

function seedOf(id: string) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

function StarField(props: { id: string }) {
  const draw = (cx: CanvasRenderingContext2D, size: { width: number; height: number }) => {
    let seed = seedOf(props.id) || 1;
    const next = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    cx.fillStyle = String(token("window-star"));
    for (let i = 0; i < 18; i++) {
      cx.globalAlpha = 0.25 + next() * 0.6;
      cx.beginPath();
      cx.arc(next() * size.width, next() * size.height * 0.7, 0.5 + next() * 0.6, 0, Math.PI * 2);
      cx.fill();
    }
    cx.globalAlpha = 1;
  };
  return <Canvas style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} draw={draw} />;
}

function SkyWindow(props: { station: Station; now: number; width: number }) {
  const s = () => props.station;
  const weather = useWeather(s);
  const time = useLocalTime(weather);
  const light = () => {
    const w = weather();
    const cloudy = !!w && (w.sky === "cloudy" || w.sky === "fog" || w.sky === "rain" || w.sky === "drizzle" || w.sky === "storm" || w.sky === "snow");
    return lightOf(sunElevation(props.now, s().lon, s().lat), cloudy);
  };
  const dark = () => light() === "night" || light() === "twilight";
  const ink = () => (dark() ? "text-window-ink-on-night" : "text-window-ink-on-day");
  const current = () => currentStation().id === s().id;
  const playingHere = () => current() && isPlaying();
  // Play sits beside the window's button, not inside it: one press target each.
  return (
    <View style={{ width: props.width }}>
    <BaseButton
      onPress={() => openStation(s())}
      accessibilityLabel={t("station.detailsOf", { name: nameOf(s()) })}
      class={`group overflow-hidden rounded-(--radius-xl) border transition-transform duration-150 hover:border-muted-foreground active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-ring ${
        current() ? "border-primary" : "border-glass-edge"
      }`}
      style={glassStyle(true)}
    >
      <View style={{ height: Math.round(props.width * 0.62), backgroundImage: SKIES[light()]() }}>
        <If when={dark()}>
          <StarField id={s().id} />
        </If>
        <View class="gap-0.5 p-3">
          <If when={time()}>{(clock) => <Text class={`font-mono text-2xl font-semibold tabular-nums ${ink()}`}>{clock()}</Text>}</If>
          <Text class={`line-clamp-1 text-sm font-semibold ${ink()}`}>{s().city}</Text>
          <If when={weather()}>
            {(w) => (
              <View class="flex-row items-center gap-1">
                <Icon name={skyIcon(w())} size="xs" tone={dark() ? "onNight" : "onDay"} />
                <Text class={`text-xs ${ink()}`}>{`${Math.round(w().temperature)}° ${t(`weather.${w().sky}`)}`}</Text>
              </View>
            )}
          </If>
        </View>
      </View>
      <View class="flex-row items-center gap-2.5 py-2.5 pl-3 pr-12 group-hover:bg-hover">
        <StationArt station={s()} size={32} />
        <View class="flex-1">
          <Text class={`line-clamp-1 text-sm font-semibold ${current() ? "text-primary" : "text-foreground"}`}>{nameOf(s())}</Text>
          <Text class="line-clamp-1 text-xs text-muted-foreground">{s().genre}</Text>
        </View>
      </View>
    </BaseButton>
      <View class="absolute bottom-2.5 right-3">
        <IconButton
          icon={playingHere() ? "pause" : "play"}
          variant="tinted"
          tone={current() ? "primary" : "default"}
          size="sm"
          label={t(playingHere() ? "station.pauseName" : "station.playName", { name: nameOf(s()) })}
          onPress={() => playStation(s())}
          extent={30}
        />
      </View>
    </View>
  );
}

/** The windows in as many columns as fit, at least 220 wide and never fewer than two (a phone's). `bottom`: room left
 * under the last row for the phone's tab bar and player capsule. */
export function SkyWindows(props: { stations: readonly Station[]; empty: JSX.Element; bottom?: number; testID?: string }) {
  // The shared minute clock: it rests while the app is in the background.
  const now = useMinute();
  const width = signal(0);
  const GAP = 16;
  const columns = () => Math.max(2, Math.floor((width() + GAP) / (220 + GAP)));
  const side = () => Math.floor((width() - GAP * (columns() - 1)) / columns());
  const ordered = () => [...props.stations].sort((a, b) => solarHour(a, now()) - solarHour(b, now()));
  return (
    <View class="flex-1" onLayout={({ bounds }) => width.set(bounds.size.width)} testID={props.testID}>
      <If when={props.stations.length} else={props.empty}>
        <Scroll class="flex-1" scrollbar={false}>
          <View class="flex-row flex-wrap gap-4" style={{ paddingBottom: (props.bottom ?? 0) + 16 }}>
            <Each of={ordered()} key={(s) => s.id}>
              {(s) => <SkyWindow station={s()} now={now()} width={side()} />}
            </Each>
          </View>
        </Scroll>
      </If>
    </View>
  );
}
