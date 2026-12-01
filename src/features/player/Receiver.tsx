// The station beside the tuner: what is tuned, play, volume and the neighboring channels.
import { Text, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import type { Station } from "../../data/stations";
import { tuningBand } from "../../store/band";
import { currentVolume, setVolume } from "../../store/library";
import { go, setPlayerSheetOpen } from "../../store/nav";
import { currentStation, isPlaying, togglePlay, tune } from "../../store/player";
import { PlayButton } from "../../ui/Button";
import { Slider } from "../../ui/Controls";
import { Icon } from "../../ui/Icon";
import { isPhone, touch } from "../../ui/motion";
import { StationArt } from "../stations/StationArt";
import { neighbor } from "../tuner/TuningRail";
import { FavoriteButton, isConnecting, PlaybackError, StatusMark } from "./parts";
import { nowPlaying } from "../../store/tap";
import { t } from "nsh/i18n";
import { nameOf, placeOf } from "../../data/station-text";

const openPlayer = () => (isPhone ? setPlayerSheetOpen(true) : go("player"));

function Neighbors() {
  const list = () => [-1, 1, 2].map((n) => neighbor(tuningBand(), currentStation(), n));
  return (
    <View>
      <Text role="header" class="border-b border-border pb-2 text-xs font-semibold text-muted-foreground">{t("tuner.neighbors")}</Text>
      <Each of={list()} key={(s: Station) => s.id}>
        {(s) => (
          <BaseButton
            onPress={() => tune(s())}
            accessibilityLabel={t("tuner.tuneTo", { name: nameOf(s()) })}
            class="flex-row items-center gap-2 border-b border-border py-2 hover:bg-hover active:bg-press focus-visible:ring-2 focus-visible:ring-ring"
            style={{ minHeight: isPhone ? touch + 4 : 48 }}
          >
            <StationArt station={s()} size={34} />
            <View class="flex-1">
              <Text class="line-clamp-1 text-sm font-medium text-foreground">{nameOf(s())}</Text>
              <Text class="line-clamp-1 mt-0.5 text-xs text-muted-foreground">{placeOf(s())}</Text>
            </View>
            <Icon name="chevron-right" size="xs" tone="muted" />
          </BaseButton>
        )}
      </Each>
    </View>
  );
}

/** The desktop column next to the tuner. */
export function Receiver() {
  const s = () => currentStation();
  return (
    <View class="gap-4 py-1" testID="receiver">
      <StationArt station={s()} size={150} radius="md" />
      <View class="flex-row items-start gap-2">
        <BaseButton onPress={openPlayer} accessibilityLabel={t("player.open", { name: nameOf(s()) })} class="flex-1 gap-1 rounded-(--radius-sm) focus-visible:ring-2 focus-visible:ring-ring">
          <Text class="line-clamp-2 text-2xl font-semibold tracking-tight text-foreground hover:text-primary">{nameOf(s())}</Text>
          <Text class="line-clamp-1 text-xs text-muted-foreground">{nowPlaying() ?? `${placeOf(s())} · ${s().genre}`}</Text>
        </BaseButton>
        <FavoriteButton station={s()} variant="tinted" extent={isPhone ? 44 : 36} />
      </View>
      <View class="flex-row items-center gap-3">
        <PlayButton playing={isPlaying()} connecting={isConnecting()} onPress={togglePlay} testID="play" />
        <StatusMark />
      </View>
      <PlaybackError />
      <Slider value={currentVolume()} onChange={setVolume} label={t("common.volume")} icon="volume" testID="volume" />
      <Neighbors />
    </View>
  );
}

/** The phone's row under the globe: cover, status and name, favorite and play; the neighbors below. */
export function CompactReceiver() {
  const s = () => currentStation();
  return (
    <View class="gap-3" testID="receiver">
      <View class="flex-row items-center gap-3">
        <StationArt station={s()} size={56} />
        <BaseButton onPress={openPlayer} accessibilityLabel={t("player.open", { name: nameOf(s()) })} class="flex-1 justify-center gap-0.5" style={{ minHeight: touch }}>
          <StatusMark />
          <Text class="line-clamp-1 text-lg font-semibold text-foreground">{nameOf(s())}</Text>
          <Text class="line-clamp-1 text-xs text-muted-foreground">{nowPlaying() ?? `${placeOf(s())} · ${s().genre}`}</Text>
        </BaseButton>
        <FavoriteButton station={s()} variant="tinted" extent={isPhone ? 44 : 36} />
        <PlayButton playing={isPlaying()} connecting={isConnecting()} onPress={togglePlay} extent={52} testID="play" />
      </View>
      <PlaybackError />
      <Neighbors />
    </View>
  );
}
