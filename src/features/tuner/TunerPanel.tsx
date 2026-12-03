// The world tuner: the city tuned, its coordinates, the globe and the rail. On the desktop it sits in a card; on phones
// on the page itself. Both follow the appearance, with the same globe.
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
import { nearestStation } from "../../store/location";
import { Icon } from "../../ui/Icon";

/** "22.3°N 114.2°E", or nothing for a station without a place on the map. */
export function latLon(s: Station): string {
  if (!Number.isFinite(s.lat) || !Number.isFinite(s.lon)) return "";
  return `${Math.abs(s.lat).toFixed(1)}°${s.lat >= 0 ? "N" : "S"} ${Math.abs(s.lon).toFixed(1)}°${s.lon >= 0 ? "E" : "W"}`;
}

export function coordinates(s: Station): string {
  const at = latLon(s);
  return at ? `${placeOf(s)}　${at}` : placeOf(s);
}

/** A title that rises into place, fading in, whenever its text changes. */
export function useRisingTitle(text: () => string) {
  const title = createMotion();
  let last = text();
  effect(() => {
    const now = text();
    untracked(() => {
      if (now === last || reduceMotion()) return;
      last = now;
      title.opacity.set(0);
      title.translateY.set(distance.label * 2);
      title.opacity.timing(1, { duration: duration.base, easing: easing.enter });
      title.translateY.timing(0, { duration: duration.base, easing: easing.enter });
    });
  });
  return title;
}

export function TunerPanel(props: { globeSize: number }) {
  const station = () => currentStation();
  const title = useRisingTitle(() => station().city);

  const framed = !isPhone;
  const weather = useWeather(station);
  const temperature = () => {
    const w = weather();
    return w ? `${Math.round(w.temperature)}°` : null;
  };
  return (
    <View
      testID="tuner"
      class={framed ? "relative gap-1 overflow-hidden rounded-(--radius-lg) border border-border bg-raised px-5 pb-3 pt-5" : "relative gap-1 pt-1.5"}
    >
      {/* On phones the sky runs to the screen's edges, past the page's 16 pt margin. */}
      <WeatherSky station={station()} style={framed ? undefined : { left: -16, right: -16 }} />
      <View class={`flex-row items-start justify-between gap-2`}>
        <View class="flex-1">
          <Text class="text-xs font-medium text-muted-foreground">{t("tuner.title")}</Text>
          <View class="flex-row items-center gap-1.5" style={title.style}>
            {/* The station nearest to the listener: on air from where they are. */}
            <If when={nearestStation()?.id === station().id}>
              <View accessibilityLabel={t("tuner.nearest")} testID="nearest-mark">
                <Icon name="locate" size={framed ? 36 : 30} tone="primary" />
              </View>
            </If>
            <Text
              role="header"
              class="line-clamp-1 shrink font-medium tracking-tighter text-foreground"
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
              <Text class="line-clamp-1 font-mono text-xs text-muted-foreground">{coordinates(station())}</Text>
              <LocalSky station={station()} testID="local-sky" />
            </View>
          </If>
        </View>
        <View class="flex-row items-center gap-2">
          <RandomTuneButton framed={framed} />
          <If when={framed}>
            <Button label={t("tuner.directory")} icon="directory" size="sm" onPress={() => go("world")} />
          </If>
        </View>
      </View>
      <Globe band={tuningBand()} current={station()} onTune={tune} maxSize={props.globeSize} palette="atlas" note={temperature()} testID="globe" />
      <TuningRail band={tuningBand()} current={station()} onTune={tune} tone="app" />
    </View>
  );
}
