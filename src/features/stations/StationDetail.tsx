// A station's details, opened from a list: what it is and where, its local time and weather, and its own words.
// Looking changes nothing; Play tunes it and leaves the station to the mini player.
import { Text, View } from "nsh";
import { t } from "nsh/i18n";
import { nameOf, placeOf } from "../../data/station-text";
import type { Station } from "../../data/stations";
import { closeStation } from "../../store/nav";
import { currentStation, isPlaying, playState, playStation } from "../../store/player";
import { Button } from "../../ui/Button";
import { isPhone } from "../../ui/motion";
import { FavoriteButton } from "../player/parts";
import { PlaybackStatus } from "../player/parts";
import { AboutStation } from "../player/PlayerView";
import { LocalSky } from "./LocalSky";
import { StationArt } from "./StationArt";

export function StationDetail(props: { station: Station }) {
  const s = () => props.station;
  const playingHere = () => currentStation().id === s().id && isPlaying();
  return (
    <View class={`gap-6 pb-6 pt-3 ${isPhone ? "px-5" : "px-6"}`} testID="station-detail">
      <View class="flex-row items-center gap-4">
        <View class="rounded-(--radius-lg) shadow-lg">
          <StationArt station={s()} size={isPhone ? 112 : 96} radius="lg" />
        </View>
        <View class="flex-1 gap-1">
          <Text role="header" class="line-clamp-2 text-xl font-semibold tracking-tight text-foreground">
            {nameOf(s())}
          </Text>
          <Text class="line-clamp-1 text-sm text-muted-foreground">{`${placeOf(s())} · ${s().genre}`}</Text>
          <LocalSky station={s()} />
        </View>
      </View>
      <View class="flex-row items-center gap-3">
        <View class="flex-1">
          <Button
            label={playingHere() ? t("player.pause") : t("player.play")}
            icon={playingHere() ? "pause" : "play"}
            variant="primary"
            size="lg"
            onPress={() => {
              // Starting a station hands it to the mini player: the sheet goes and the record turns.
              const starting = !playingHere();
              playStation(s());
              if (starting) closeStation();
            }}
            busy={playingHere() && playState() === "waiting"}
            testID="detail-play"
          />
        </View>
        <FavoriteButton station={s()} variant="tinted" extent={isPhone ? 50 : 40} />
      </View>
      <If when={currentStation().id === s().id && playState() !== "idle"}>
        <PlaybackStatus />
      </If>
      <AboutStation station={s()} />
    </View>
  );
}
