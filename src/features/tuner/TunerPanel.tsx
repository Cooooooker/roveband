// The world tuner: the city tuned, its coordinates, the globe and the rail. On the desktop it is an instrument panel;
// on phones it sits on the page itself.
import { createMotion, effect, reduceMotion, Text, untracked, View } from "nsh";
import type { Station } from "../../data/stations";
import { tuningBand } from "../../store/band";
import { go } from "../../store/nav";
import { currentStation, tune } from "../../store/player";
import { Button } from "../../ui/Button";
import { distance, duration, easing, isPhone } from "../../ui/motion";
import { Globe } from "./Globe";
import { RandomTuneButton } from "./RandomTune";
import { TuningRail } from "./TuningRail";
import { t } from "nsh/i18n";
import { placeOf } from "../../data/station-text";
import { LocalSky } from "../stations/LocalSky";
import { useWeather } from "../../store/weather";
import { WeatherSky } from "./WeatherSky";

export function coordinates(s: Station): string {
  if (!Number.isFinite(s.lat) || !Number.isFinite(s.lon)) return placeOf(s);
  const lat = `${Math.abs(s.lat).toFixed(1)}°${s.lat >= 0 ? "N" : "S"}`;
  const lon = `${Math.abs(s.lon).toFixed(1)}°${s.lon >= 0 ? "E" : "W"}`;
  return `${placeOf(s)}　${lat} ${lon}`;
}

export function TunerPanel(props: { globeSize: number }) {
  const station = () => currentStation();
  // The city name rises into place when the tuning changes.
  const title = createMotion();
  let lastCity = station().city;
  effect(() => {
    const city = station().city;
    untracked(() => {
      if (city === lastCity || reduceMotion()) return;
      lastCity = city;
      title.opacity.set(0);
      title.translateY.set(distance.label * 2);
      title.opacity.timing(1, { duration: duration.base, easing: easing.enter });
      title.translateY.timing(0, { duration: duration.base, easing: easing.enter });
    });
  });

  const framed = !isPhone;
  const weather = useWeather(station);
  const temperature = () => {
    const w = weather();
    return w ? `${Math.round(w.temperature)}°` : null;
  };
  return (
    <View
      testID="tuner"
      class={framed ? "relative gap-1 overflow-hidden rounded-(--radius-lg) border border-instrument-edge bg-instrument px-5 pb-3 pt-5" : "relative gap-1 pt-1.5"}
    >
      {/* On phones the sky runs to the screen's edges, past the page's 16 pt margin. */}
      <WeatherSky station={station()} style={framed ? undefined : { left: -16, right: -16 }} />
      <View class={`flex-row items-start justify-between gap-2`}>
        <View class="flex-1">
          <Text class={`text-xs font-medium ${framed ? "text-instrument-muted" : "text-muted-foreground"}`}>{t("tuner.title")}</Text>
          <View style={title.style}>
            <Text
              role="header"
              class={`line-clamp-1 font-medium tracking-tighter ${framed ? "text-instrument-foreground" : "text-foreground"}`}
              style={{ fontSize: framed ? 46 : 36, lineHeight: framed ? 52 : 42 }}
            >
              {station().city}
            </Text>
          </View>
          <If
            when={framed}
            else={
              <View class="flex-row flex-wrap items-center gap-x-1.5 gap-y-0.5">
                <Text class="text-xs text-muted-foreground">{placeOf(station())}</Text>
                <LocalSky station={station()} separated testID="local-sky" />
              </View>
            }
          >
            <View class="gap-1">
              <Text class="line-clamp-1 font-mono text-xs text-instrument-muted">{coordinates(station())}</Text>
              <LocalSky station={station()} tone="instrument" testID="local-sky" />
            </View>
          </If>
        </View>
        <View class="flex-row items-center gap-2">
          <RandomTuneButton framed={framed} />
          <If when={framed}>
            <Button label={t("tuner.directory")} icon="directory" variant="instrument" size="sm" onPress={() => go("world")} />
          </If>
        </View>
      </View>
      <Globe band={tuningBand()} current={station()} onTune={tune} maxSize={props.globeSize} dial={framed} palette={framed ? "instrument" : "atlas"} note={temperature()} testID="globe" />
      <Text class={`mb-2 self-center text-xs ${framed ? "-mt-2 text-instrument-muted" : "mt-1 text-muted-foreground"}`}>{t("tuner.hint")}</Text>
      <TuningRail band={tuningBand()} current={station()} onTune={tune} tone={framed ? "instrument" : "app"} />
    </View>
  );
}
