// The mini player at the foot of pages other than the tuner: the station, play, and on the desktop volume. On a phone
// it rests as a disc: the station's cover turning like a record only while sound plays, an amber ring pulsing while it
// waits for sound, a red one when it failed; a tap on the disc opens the full row.
import { Animated, cleanup, createAnimatedValue, Easing, effect, reduceMotion, Text, untracked, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { tuningBand } from "../../store/band";
import { currentVolume, setVolume } from "../../store/library";
import { go, setPlayerSheetOpen } from "../../store/nav";
import { currentStation, isOnAir, isPlaying, playState, togglePlay, tune } from "../../store/player";
import { IconButton, PlayButton } from "../../ui/Button";
import { Slider } from "../../ui/Controls";
import { duration, easing, isPhone, loopRate, motionBeat, recordTurn, touch, unseen } from "../../ui/motion";
import { StationArt } from "../stations/StationArt";
import { neighbor } from "../tuner/TuningRail";
import { FavoriteButton, isConnecting, StatusMark, statusLabel } from "./parts";
import { nowPlaying } from "../../store/tap";
import { t } from "nsh/i18n";
import { countryOf, nameOf } from "../../data/station-text";

/** The disc's cover and the ring around it, in points. */
const COVER = 46;
const RING = 52;

export function Dock(props: { folded?: boolean; onExpand?: () => void }) {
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
      <StationArt station={s()} size={isPhone ? 42 : 40} radius={isPhone ? "sm" : "full"} />
      <BaseButton
        onPress={open}
        accessibilityLabel={t("player.open", { name: nameOf(s()) })}
        class="flex-1 justify-center rounded-(--radius-sm) focus-visible:ring-2 focus-visible:ring-ring"
        style={{ minHeight: touch }}
      >
        <Text class="line-clamp-1 text-sm font-semibold text-foreground">{nameOf(s())}</Text>
        <If
          when={isPhone && (playState() === "waiting" || playState() === "error")}
          else={<Text class="line-clamp-1 mt-0.5 text-xs text-muted-foreground">{nowPlaying() ?? `${s().genre} · ${countryOf(s())}`}</Text>}
        >
          <Text class={`line-clamp-1 mt-0.5 text-xs font-medium ${playState() === "error" ? "text-destructive" : "text-primary"}`} testID="dock-status">
            {statusLabel()}
          </Text>
        </If>
      </BaseButton>
      <If when={!isPhone}>
        <View class="w-28">
          <StatusMark />
        </View>
        <IconButton icon="prev" label={t("player.prevStation")} size="sm" extent={32} onPress={() => tune(neighbor(tuningBand(), s(), -1))} />
      </If>
      <PlayButton playing={isPlaying()} connecting={isConnecting()} onPress={togglePlay} extent={isPhone ? touch : 44} testID={isPhone ? "dock-play" : "play"} />
      <If when={!isPhone}>
        <IconButton icon="next" label={t("player.nextStation")} size="sm" extent={32} onPress={() => tune(neighbor(tuningBand(), s(), 1))} />
        <View class="ml-4" style={{ width: 140 }}>
          <Slider value={currentVolume()} onChange={setVolume} label={t("common.volume")} icon="volume" testID="volume" />
        </View>
        <FavoriteButton station={s()} extent={32} />
      </If>
      </View>
      <If when={props.folded}>
        <View class="absolute inset-0 items-center justify-center" style={{ opacity: fold.interpolate({ inputRange: [0.3, 1], outputRange: [0, 1] }) }}>
          <Disc onPress={props.onExpand ?? open} />
        </View>
      </If>
    </View>
  );
}

/**
 * The folded player: the cover as a record that turns only while sound plays and stops where it is on a pause; the
 * ring around it pulses amber while waiting for sound, rests sage on air, and shows red when it failed.
 */
function Disc(props: { onPress: () => void }) {
  // Each lap of the loop runs 0 to 1; where a pause stopped it moves into `rest`, so the record goes on from there.
  const turn = createAnimatedValue(0);
  const rest = createAnimatedValue(0);
  let rested = 0;
  const breath = createAnimatedValue(0);
  effect(() => {
    if (!isOnAir() || reduceMotion() || unseen()) return;
    const loop = Animated.loop(Animated.timing(turn, { toValue: 1, duration: recordTurn, easing: Easing.linear, frameRate: loopRate.turn }));
    loop.start();
    cleanup(() => {
      loop.stop();
      turn.getValue().then((lap) => {
        rested = (rested + lap) % 1;
        rest.set(rested);
        turn.set(0);
      });
    });
  });
  effect(() => {
    const waiting = playState() === "waiting";
    if (!waiting || reduceMotion() || unseen()) {
      breath.set(waiting ? 0.7 : 0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breath, { toValue: 1, duration: motionBeat.waiting, easing: easing.move, frameRate: loopRate.breath }),
        Animated.timing(breath, { toValue: 0.25, duration: motionBeat.waiting, easing: easing.move, frameRate: loopRate.breath }),
      ]),
    );
    loop.start();
    cleanup(() => loop.stop());
  });
  const ring = () => ({ onAir: "border-on-air", waiting: "border-primary", error: "border-destructive", idle: "border-transparent" })[playState()];
  return (
    <BaseButton
      onPress={props.onPress}
      accessibilityLabel={`${t("player.expandDock", { name: nameOf(currentStation()) })}, ${statusLabel()}`}
      class="items-center justify-center rounded-full focus-visible:ring-2 focus-visible:ring-ring"
      style={{ width: RING, height: RING }}
      testID="dock-disc"
    >
      <View
        class={`absolute rounded-full border-2 ${ring()}`}
        style={{ width: RING, height: RING, opacity: playState() === "waiting" ? breath : playState() === "idle" ? 0 : 0.6 }}
      />
      <View class="overflow-hidden rounded-full" style={{ width: COVER, height: COVER, transform: [{ rotate: turn.add(rest).mul(360) }] }}>
        <StationArt station={currentStation()} size={COVER} />
      </View>
    </BaseButton>
  );
}
