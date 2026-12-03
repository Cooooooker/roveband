// The station beside the tuner: what is tuned, play, volume and the neighboring channels.
import { createMotion, reduceMotion, signal, Text, View } from "nsh";
import { Button as BaseButton, Toggle } from "nsh/base";
import type { Station } from "../../data/stations";
import { tuningBand } from "../../store/band";
import { go, setPlayerSheetOpen } from "../../store/nav";
import { currentStation, isPlaying, togglePlay, tune } from "../../store/player";
import { PlayButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { distance, duration, easing, isPhone, reach, touch } from "../../ui/motion";
import { StationArt } from "../stations/StationArt";
import { neighbor } from "../tuner/TuningRail";
import { FavoriteButton, isConnecting, PlaybackError, StatusMark } from "./parts";
import { nowPlaying } from "../../store/tap";
import { t } from "nsh/i18n";
import { nameOf, placeOf } from "../../data/station-text";
import { distanceKm } from "../../geo/projection";
import { Glass } from "../../ui/Glass";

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
            style={{ minHeight: touch + 4 }}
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

const km = (a: Station, b: Station) => {
  const d = distanceKm(a, b);
  return Number.isFinite(d) ? `${Math.round(d).toLocaleString("en-US")} km` : "";
};

/** The desktop's glass card beside the globe: the station tuned, its state, what it plays now and the channels next
 * to it on the band with how far away they are. Playing is the player capsule's. */
export function Receiver() {
  const s = () => currentStation();
  const near = () => [-1, 1, 2].map((n) => neighbor(tuningBand(), s(), n));
  return (
    <Glass class="gap-4 p-4" testID="receiver">
      <View class="flex-row items-center gap-3">
        <StationArt station={s()} size={64} radius="lg" />
        <BaseButton
          onPress={openPlayer}
          accessibilityLabel={t("player.open", { name: nameOf(s()) })}
          class="group flex-1 gap-1 rounded-(--radius-sm) focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Text class="line-clamp-2 text-lg font-semibold leading-tight text-foreground group-hover:text-primary">{nameOf(s())}</Text>
          <Text class="line-clamp-1 text-xs text-muted-foreground">{`${s().genre} · ${placeOf(s())}`}</Text>
          <StatusMark />
        </BaseButton>
      </View>
      <PlaybackError />
      <If when={nowPlaying()}>
        {(title) => (
          <View class="gap-1 border-t border-glass-edge pt-3">
            <Text class="text-xs font-semibold text-muted-foreground">{t("player.nowPlaying")}</Text>
            <Text class="line-clamp-2 text-sm font-medium text-foreground">{title()}</Text>
          </View>
        )}
      </If>
      <View class="gap-1 border-t border-glass-edge pt-3">
        <Text role="header" class="pb-1 text-xs font-semibold text-muted-foreground">{t("tuner.neighbors")}</Text>
        <Each of={near()} key={(n: Station) => n.id}>
          {(n) => (
            <BaseButton
              onPress={() => tune(n())}
              accessibilityLabel={t("tuner.tuneTo", { name: nameOf(n()) })}
              class="-mx-2 flex-row items-center gap-3 rounded-(--radius) px-2 py-1.5 hover:bg-hover active:bg-press focus-visible:ring-2 focus-visible:ring-ring"
            >
              <StationArt station={n()} size={28} />
              <View class="flex-1">
                <Text class="line-clamp-1 text-sm font-medium text-foreground">{nameOf(n())}</Text>
                <Text class="line-clamp-1 text-xs text-muted-foreground">{placeOf(n())}</Text>
              </View>
              <Text class="font-mono text-xs tabular-nums text-muted-foreground">{km(s(), n())}</Text>
            </BaseButton>
          )}
        </Each>
      </View>
    </Glass>
  );
}

/** The phone's station card at the foot of Discover: cover, state and name, favorite and play; it opens upward into
 * the neighboring channels. */
export function CompactReceiver() {
  const s = () => currentStation();
  const open = signal(false);
  // The card is anchored at its foot, so it grows upward at once; only the neighbors move, rising in. A frame
  // animation of the whole card stretched it downward first.
  const reveal = createMotion();
  const toggle = () => {
    const next = !open();
    open.set(next);
    if (!next || reduceMotion()) return;
    reveal.opacity.set(0);
    reveal.translateY.set(distance.popup);
    reveal.opacity.timing(1, { duration: duration.base, easing: easing.enter });
    reveal.translateY.timing(0, { duration: duration.base, easing: easing.enter });
  };
  return (
    <Glass class="gap-2 px-3 pt-3" testID="receiver">
      <If when={open()}>
        <View style={reveal.style}>
          <Neighbors />
        </View>
      </If>
      <View class="flex-row items-center gap-3">
        <StationArt station={s()} size={52} radius="lg" />
        <BaseButton onPress={openPlayer} accessibilityLabel={t("player.open", { name: nameOf(s()) })} class="flex-1 justify-center gap-0.5" style={{ minHeight: touch }}>
          <StatusMark />
          <Text class="line-clamp-1 text-lg font-semibold text-foreground">{nameOf(s())}</Text>
          <Text class="line-clamp-1 text-xs text-muted-foreground">{nowPlaying() ?? `${placeOf(s())} · ${s().genre}`}</Text>
        </BaseButton>
        <FavoriteButton station={s()} variant="tinted" extent={44} />
        <PlayButton playing={isPlaying()} connecting={isConnecting()} onPress={togglePlay} extent={52} testID="play" />
      </View>
      <PlaybackError />
      {/* A toggle, so screen readers say whether the neighbors are shown. Drawn 28 tall, it takes presses at the
          touch target's height. */}
      <Toggle
        pressed={open()}
        onChange={toggle}
        accessibilityLabel={t("tuner.neighbors")}
        class="items-center justify-center rounded-full focus-visible:ring-2 focus-visible:ring-ring"
        style={{ height: 28 }}
        hitSlop={{ top: reach(28), bottom: reach(28) }}
        testID="neighbors-toggle"
      >
        <View class="transition-transform duration-200 motion-reduce:transition-none" style={{ transform: [{ rotate: open() ? "180deg" : "0deg" }] }}>
          <Icon name="chevron-down" size="sm" tone="muted" />
        </View>
      </Toggle>
    </Glass>
  );
}
