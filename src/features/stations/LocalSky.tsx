// The time and the sky in a station's city: "14:32 · ☁ 12°".
import { Text, View } from "nsh";
import { t } from "nsh/i18n";
import type { Station } from "../../data/stations";
import { skyIcon, useLocalTime, useWeather } from "../../store/weather";
import { Icon } from "../../ui/Icon";

/** `separated`: starts with a "·", for a line it continues. */
export function LocalSky(props: { station: Station; tone?: "default" | "instrument"; separated?: boolean; testID?: string }) {
  const weather = useWeather(() => props.station);
  const time = useLocalTime(weather);
  const muted = () => (props.tone === "instrument" ? "text-instrument-muted" : "text-muted-foreground");
  return (
    <If when={weather()}>
      {(w) => (
        <View
          class="flex-row items-center gap-1.5"
          accessibilityLabel={`${t("weather.local", { time: time() ?? "" })}, ${t(`weather.${w().sky}`)} ${Math.round(w().temperature)}°`}
          testID={props.testID}
        >
          <If when={props.separated}>
            <Text class={`text-xs ${muted()}`}>·</Text>
          </If>
          <Text class={`text-xs tabular-nums ${muted()}`}>{t("weather.local", { time: time() ?? "" })}</Text>
          <Text class={`text-xs ${muted()}`}>·</Text>
          <Icon name={skyIcon(w())} size="sm" tone={props.tone === "instrument" ? "instrumentMuted" : "muted"} />
          <Text class={`text-xs tabular-nums ${muted()}`}>{`${Math.round(w().temperature)}° ${t(`weather.${w().sky}`)}`}</Text>
        </View>
      )}
    </If>
  );
}
