// The player capsule at the foot of the pages: the station, its state and play; on the desktop also the neighbors and
// volume. On a phone its cover turns as a record while sound plays.
import { Text, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { tuningBand } from "../../store/band";
import { currentVolume, setVolume } from "../../store/library";
import { go, isPlayerSheetOpen, setPlayerSheetOpen } from "../../store/nav";
import { currentStation, isPlaying, togglePlay, tune } from "../../store/player";
import { IconButton, PlayButton } from "../../ui/Button";
import { Slider } from "../../ui/Controls";
import { isPhone, touch } from "../../ui/motion";
import { StationArt } from "../stations/StationArt";
import { neighbor } from "../tuner/TuningRail";
import { FavoriteButton, isConnecting, StatusMark } from "./parts";
import { useRecordTurn } from "./Record";
import { nowPlaying } from "../../store/tap";
import { t } from "nsh/i18n";
import { countryOf, nameOf } from "../../data/station-text";


export function Dock() {
  const s = () => currentStation();
  const open = () => (isPhone ? setPlayerSheetOpen(true) : go("player"));
  // Only the phone's cover turns; on the desktop the loop would run for nothing on every page.
  const angle = useRecordTurn(() => !isPhone || isPlayerSheetOpen());
  return (
    <View class="flex-1 justify-center" testID="dock">
      <View class="flex-row items-center gap-3">
        <If when={isPhone} else={<StationArt station={s()} size={40} radius="full" />}>
          <View style={{ transform: [{ rotate: angle }] }}>
            <StationArt station={s()} size={40} radius="full" />
          </View>
        </If>
        <BaseButton
          onPress={open}
          accessibilityLabel={t("player.open", { name: nameOf(s()) })}
          class="flex-1 justify-center rounded-(--radius-sm) focus-visible:ring-2 focus-visible:ring-ring"
          style={{ minHeight: touch }}
        >
          <Text class="line-clamp-1 text-sm font-semibold text-foreground">{nameOf(s())}</Text>
          <If
            when={isPhone}
            else={<Text class="line-clamp-1 mt-0.5 text-xs text-muted-foreground">{nowPlaying() ?? `${s().genre} · ${countryOf(s())}`}</Text>}
          >
            <View class="mt-0.5">
              <StatusMark />
            </View>
          </If>
        </BaseButton>
        <If when={!isPhone}>
          <View class="w-28">
            <StatusMark />
          </View>
          <IconButton icon="prev" label={t("player.prevStation")} size="sm" extent={32} onPress={() => tune(neighbor(tuningBand(), s(), -1))} />
        </If>
        <If when={isPhone}>
          <FavoriteButton station={s()} extent={touch} />
        </If>
        <PlayButton playing={isPlaying()} connecting={isConnecting()} onPress={togglePlay} extent={isPhone ? 40 : 44} testID={isPhone ? "dock-play" : "play"} />
        <If when={!isPhone}>
          <IconButton icon="next" label={t("player.nextStation")} size="sm" extent={32} onPress={() => tune(neighbor(tuningBand(), s(), 1))} />
          <View class="ml-4" style={{ width: 140 }}>
            <Slider value={currentVolume()} onChange={setVolume} label={t("common.volume")} icon="volume" testID="volume" />
          </View>
          <FavoriteButton station={s()} extent={32} />
        </If>
      </View>
    </View>
  );
}
