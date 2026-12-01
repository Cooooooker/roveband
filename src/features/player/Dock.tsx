// The mini player at the foot of pages other than the tuner: the station, play, and on the desktop volume. On a phone
// it folds into a disc while the page scrolls: the station's cover turning like a record while it plays, a ring
// breathing around it; a tap on the disc opens the player.
import { Animated, cleanup, createAnimatedValue, Easing, effect, reduceMotion, Text, untracked, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { tuningBand } from "../../store/band";
import { currentVolume, setVolume } from "../../store/library";
import { go, setPlayerSheetOpen } from "../../store/nav";
import { currentStation, isOnAir, isPlaying, togglePlay, tune } from "../../store/player";
import { IconButton, PlayButton } from "../../ui/Button";
import { Slider } from "../../ui/Controls";
import { duration, easing, isPhone, touch } from "../../ui/motion";
import { LiveMark } from "../../ui/Surfaces";
import { StationArt } from "../stations/StationArt";
import { neighbor } from "../tuner/TuningRail";
import { isConnecting } from "./parts";
import { nowPlaying } from "../../store/tap";
import { t } from "nsh/i18n";
import { countryOf } from "../../data/station-text";

/** The disc's cover and the ring around it, in points. */
const COVER = 46;
const RING = 52;

export function Dock(props: { folded?: boolean }) {
  const s = () => currentStation();
  const open = () => (isPhone ? setPlayerSheetOpen(true) : go("player"));
  // 0 open, 1 folded: the row fades out as the disc fades in, natively, while the frame around them shrinks.
  const fold = createAnimatedValue(0);
  effect(() => {
    const to = props.folded ? 1 : 0;
    untracked(() => (reduceMotion() ? fold.set(to) : fold.timing(to, { duration: duration.base, easing: easing.move })));
  });
  return (
    <View class="flex-1 justify-center" testID="dock">
      <View class="flex-row items-center gap-3" style={{ opacity: fold.interpolate({ inputRange: [0, 0.6], outputRange: [1, 0] }), pointerEvents: props.folded ? "none" : "auto" }}>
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
      <If when={props.folded}>
        <View class="absolute inset-0 items-center justify-center" style={{ opacity: fold.interpolate({ inputRange: [0.3, 1], outputRange: [0, 1] }) }}>
          <Disc onPress={open} />
        </View>
      </If>
    </View>
  );
}

/** The folded player: the cover as a record that turns while it plays, with a ring breathing on air. */
function Disc(props: { onPress: () => void }) {
  const turn = createAnimatedValue(0);
  const breath = createAnimatedValue(0);
  effect(() => {
    if (!isPlaying() || reduceMotion()) return;
    const loops = [
      Animated.loop(Animated.timing(turn, { toValue: 1, duration: 12000, easing: Easing.linear })),
      Animated.loop(
        Animated.sequence([
          Animated.timing(breath, { toValue: 1, duration: 1100, easing: easing.move }),
          Animated.timing(breath, { toValue: 0, duration: 1100, easing: easing.move }),
        ]),
      ),
    ];
    for (const loop of loops) loop.start();
    cleanup(() => loops.forEach((loop) => loop.stop()));
  });
  return (
    <BaseButton
      onPress={props.onPress}
      accessibilityLabel={t("player.open", { name: currentStation().name })}
      class="items-center justify-center rounded-full focus-visible:ring-2 focus-visible:ring-ring"
      style={{ width: RING, height: RING }}
      testID="dock-disc"
    >
      <View
        class="absolute rounded-full border-2 border-primary"
        style={{ width: RING, height: RING, opacity: isPlaying() ? breath.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.9] }) : 0 }}
      />
      <View class="overflow-hidden rounded-full" style={{ width: COVER, height: COVER, transform: [{ rotate: turn.mul(360) }] }}>
        <StationArt station={currentStation()} size={COVER} />
      </View>
    </BaseButton>
  );
}
