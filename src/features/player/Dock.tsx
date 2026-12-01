// The mini player at the foot of pages other than the tuner: the station, play, and on the desktop volume.
import { Text, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { tuningBand } from "../../store/band";
import { currentVolume, setVolume } from "../../store/library";
import { go, setPlayerSheetOpen } from "../../store/nav";
import { currentStation, isOnAir, isPlaying, togglePlay, tune } from "../../store/player";
import { IconButton, PlayButton } from "../../ui/Button";
import { Slider } from "../../ui/Controls";
import { isPhone, touch } from "../../ui/motion";
import { LiveMark } from "../../ui/Surfaces";
import { StationArt } from "../stations/StationArt";
import { neighbor } from "../tuner/TuningRail";
import { isConnecting } from "./parts";
import { nowPlaying } from "../../store/tap";
import { t } from "nsh/i18n";
import { countryOf } from "../../data/station-text";

export function Dock() {
  const s = () => currentStation();
  const open = () => (isPhone ? setPlayerSheetOpen(true) : go("player"));
  return (
    <View class="flex-row items-center gap-3" testID="dock">
      <StationArt station={s()} size={isPhone ? 42 : 40} />
      <BaseButton
        onPress={open}
        accessibilityLabel={t("player.open", { name: s().name })}
        class="flex-1 justify-center rounded-(--radius-sm) focus-visible:ring-2 focus-visible:ring-ring"
        style={{ minHeight: touch }}
      >
        <Text class="line-clamp-1 text-sm font-semibold text-foreground">{s().name}</Text>
        <Text class="line-clamp-1 mt-0.5 text-xs text-muted-foreground">{nowPlaying() ?? `${s().genre} · ${countryOf(s())}`}</Text>
      </BaseButton>
      <If when={!isPhone}>
        <IconButton icon="prev" label={t("player.prevStation")} size="sm" onPress={() => tune(neighbor(tuningBand(), s(), -1))} />
      </If>
      <PlayButton playing={isPlaying()} connecting={isConnecting()} onPress={togglePlay} extent={isPhone ? touch : 37} testID="dock-play" />
      <If when={!isPhone}>
        <IconButton icon="next" label={t("player.nextStation")} size="sm" onPress={() => tune(neighbor(tuningBand(), s(), 1))} />
        <View class="w-24">
          <LiveMark onAir={isOnAir()} label={isOnAir() ? t("status.onAir") : isPlaying() ? t("status.connecting") : t("status.paused")} />
        </View>
        <View style={{ width: 150 }}>
          <Slider value={currentVolume()} onChange={setVolume} label={t("common.volume")} icon="volume" />
        </View>
      </If>
    </View>
  );
}
