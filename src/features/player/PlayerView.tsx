// The full player: cover, the station, the live spectrum, transport and volume; what it plays now and what the
// station is below them. The sleep timer is the alarm beside the favorite.
import { cleanup, effect, signal, Text, View } from "nsh";
import { t } from "nsh/i18n";
import { aboutOf, nameOf, placeOf } from "../../data/station-text";
import type { Station } from "../../data/stations";
import { tuningBand } from "../../store/band";
import { currentVolume, setVolume } from "../../store/library";
import {
  currentStation,
  isPlaying,
  setSleepTimer,
  type SleepTimer,
  sleepTimerEndsAt,
  sleepTimerMinutes,
  togglePlay,
  tune,
} from "../../store/player";
import { nowPlaying, streamFormat } from "../../store/tap";
import { IconButton, PlayButton } from "../../ui/Button";
import { ChoiceSheet } from "../../ui/ChoiceSheet";
import { Select, Slider } from "../../ui/Controls";
import { Icon } from "../../ui/Icon";
import { isPhone } from "../../ui/motion";
import { Group, Row } from "../../ui/Surfaces";
import { toast } from "../../ui/Toast";
import { LocalSky } from "../stations/LocalSky";
import { StationArt } from "../stations/StationArt";
import { screenHeight } from "../shell/insets";
import { neighbor } from "../tuner/TuningRail";
import { FavoriteButton, isConnecting, PlaybackError, StatusMark } from "./parts";
import { Spectrum } from "./Spectrum";
import { Record } from "./Record";
import { Scroll } from "nsh";
import { Button } from "../../ui/Button";
import { go } from "../../store/nav";
import { DeskPage } from "../shell/DeskPage";
import { latLon } from "../tuner/TunerPanel";

const TIMER_MINUTES = [15, 30, 45, 60, 90] as const;

function timerChoices() {
  return [
    { value: "0", title: t("timer.off") },
    ...TIMER_MINUTES.map((count) => ({ value: String(count), title: t("timer.minutes", { count }) })),
    // Only a station that names its tracks can say when one ends.
    ...(nowPlaying() || sleepTimerMinutes() === "track" ? [{ value: "track", title: t("timer.track") }] : []),
  ];
}

function chooseTimer(value: string) {
  const timer = (value === "track" ? "track" : Number(value)) as SleepTimer;
  setSleepTimer(timer);
  toast(timer === "track" ? t("timer.setTrack") : timer ? t("timer.set", { count: timer }) : t("timer.cleared"));
}

/** The sleep timer as a small alarm beside the favorite: tinted with its countdown while it runs. */
function SleepTimerControl() {
  const now = signal(Date.now());
  const sheet = signal(false);
  effect(() => {
    if (!sleepTimerEndsAt()) return;
    now.set(Date.now());
    const id = setInterval(() => now.set(Date.now()), 1000);
    cleanup(() => clearInterval(id));
  });
  const on = () => sleepTimerMinutes() !== 0;
  /** The countdown (or "end of track") while it runs; empty when off. */
  const left = () => {
    const timer = sleepTimerMinutes();
    if (timer === "track") return t("timer.track");
    const end = sleepTimerEndsAt();
    if (!timer || !end) return "";
    const seconds = Math.max(0, Math.round((end - now()) / 1000));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  };
  const label = () => (on() ? `${t("timer.label")}, ${left()}` : t("timer.label"));
  return (
    <If
      when={isPhone}
      else={
        <Select
          variant="icon"
          icon="timer"
          display={left()}
          active={on()}
          value={String(sleepTimerMinutes())}
          items={timerChoices()}
          onChange={chooseTimer}
          label={label()}
          testID="sleep-timer"
        />
      }
    >
      <View class="flex-row items-center">
        <If when={on()}>
          <Text class="text-sm font-medium tabular-nums text-primary" testID="sleep-timer-left">
            {left()}
          </Text>
        </If>
        <IconButton icon="timer" label={label()} active={on()} variant="tinted" size="lg" extent={40} onPress={() => sheet.set(true)} testID="sleep-timer" />
      </View>
      <ChoiceSheet
        open={sheet()}
        onOpenChange={(open) => sheet.set(open)}
        title={t("timer.label")}
        value={String(sleepTimerMinutes())}
        items={timerChoices()}
        onChange={chooseTimer}
        testID="sleep-timer-option"
      />
    </If>
  );
}

/** A station's own words and facts: at the foot of the player, and in a station's details. */
export function AboutStation(props: { station: Station }) {
  const s = () => props.station;
  const facts = () =>
    [
      { title: t("player.place"), value: placeOf(s()) },
      { title: t("player.genre"), value: s().genre },
      { title: t("player.quality"), value: quality(s()) },
    ].filter((f) => f.value);
  return (
    <View class="gap-3" testID="about-station">
      <Text role="header" class="text-base font-semibold text-foreground">
        {t("player.about", { name: nameOf(s()) })}
      </Text>
      <If when={aboutOf(s())}>{(text) => <Text class="text-sm leading-relaxed text-muted-foreground">{text()}</Text>}</If>
      <Group>
        <Each of={facts()} key={(f) => f.title}>
          {(f, i) => <Row title={f().title} trailing={<Text class="shrink text-right text-sm text-muted-foreground">{f().value}</Text>} last={i() === facts().length - 1} />}
        </Each>
      </Group>
    </View>
  );
}

/** What the stream says about itself (when it is the one playing): codec, bit rate, sample rate, channels. */
function quality(s: Station): string {
  const f = currentStation().id === s.id ? streamFormat() : null;
  const parts: string[] = [];
  const codec = f ? f.codec.toUpperCase() : s.codec;
  // The analyzer reports bits per second; the directory, kilobits.
  const bitrate = f?.bitrate ? Math.round(f.bitrate / 1000) : s.bitrate;
  if (codec) parts.push(codec);
  if (bitrate) parts.push(`${bitrate} kbps`);
  if (f) {
    parts.push(`${Math.round(f.sampleRate / 100) / 10} kHz`);
    parts.push(f.channels > 1 ? t("player.stereo") : t("player.mono"));
  }
  return parts.join(" · ");
}

/** The desktop's Player: the record beside everything about what plays, the live spectrum under the name. */
function DeskPlayer() {
  const s = () => currentStation();
  return (
    <DeskPage
      eyebrow={[latLon(s()), quality(s())].filter(Boolean).join(" · ")}
      title={nameOf(s())}
      actions={<Button label={t("shell.backToDiscover")} icon="chevron-left" size="sm" variant="glass" onPress={() => go("discover")} />}
    >
      <View class="flex-1 flex-row items-center gap-12 px-6" testID="player">
        <Record station={s()} size={300} />
        <Scroll class="flex-1" scrollbar={false} contentClass="gap-5 py-4">
          <View class="gap-1">
            <Text class="line-clamp-2 text-lg font-medium text-foreground">{nowPlaying() ?? `${placeOf(s())} · ${s().genre}`}</Text>
            <LocalSky station={s()} />
          </View>
          <Spectrum height={88} testID="spectrum" />
          <View class="flex-row items-center gap-3">
            <StatusMark />
            <PlaybackError />
          </View>
          <View class="flex-row items-center gap-4">
            <IconButton icon="prev" label={t("player.prevStation")} size="lg" onPress={() => tune(neighbor(tuningBand(), s(), -1))} />
            <PlayButton playing={isPlaying()} connecting={isConnecting()} onPress={togglePlay} extent={56} testID="player-play" />
            <IconButton icon="next" label={t("player.nextStation")} size="lg" onPress={() => tune(neighbor(tuningBand(), s(), 1))} />
            <View class="ml-4 flex-1" style={{ maxWidth: 200 }}>
              <Slider value={currentVolume()} onChange={setVolume} label={t("common.volume")} icon="volume" testID="volume" />
            </View>
            <SleepTimerControl />
            <FavoriteButton station={s()} variant="tinted" extent={36} />
          </View>
          <View class="border-t border-glass-edge pt-5">
            <AboutStation station={s()} />
          </View>
        </Scroll>
      </View>
    </DeskPage>
  );
}

export function PlayerView() {
  if (!isPhone) return <DeskPlayer />;
  const s = () => currentStation();
  // On a shorter phone the cover gives way first, so the controls stay in the sheet's first view.
  const art = () => (isPhone ? Math.round(Math.max(180, Math.min(264, (screenHeight() || 932) * 0.27))) : 200);
  return (
    <View class={isPhone ? "gap-5 px-4 pb-6 pt-1" : "w-full max-w-sm gap-5 self-center py-2"} testID="player">
      <View class="items-center">
        <View class="rounded-(--radius-lg) shadow-xl">
          <StationArt station={s()} size={art()} radius="lg" />
        </View>
      </View>

      <View class="flex-row items-start gap-2">
        <View class="flex-1 gap-1">
          <Text role="header" class={`line-clamp-2 font-semibold tracking-tight text-foreground ${isPhone ? "text-2xl" : "text-xl"}`}>
            {nameOf(s())}
          </Text>
          <Text class="line-clamp-1 text-sm text-muted-foreground">{`${placeOf(s())} · ${s().genre}`}</Text>
          <LocalSky station={s()} />
        </View>
        {/* Centered on the name's first line (a 32-point line), beside it. */}
        <View class="flex-row items-center gap-2" style={{ marginTop: isPhone ? -4 : -6 }}>
          <SleepTimerControl />
          <FavoriteButton station={s()} variant="tinted" extent={40} />
        </View>
      </View>

      <View class="gap-2">
        <Spectrum height={isPhone ? 56 : 48} testID="spectrum" />
        <View class="flex-row items-center justify-between gap-3">
          <StatusMark />
          <Text class="line-clamp-1 shrink font-mono text-xs text-muted-foreground">{quality(s())}</Text>
        </View>
        <PlaybackError />
      </View>

      <View class="flex-row items-center justify-center gap-6">
        <IconButton icon="prev" label={t("player.prevStation")} size="lg" onPress={() => tune(neighbor(tuningBand(), s(), -1))} />
        <PlayButton playing={isPlaying()} connecting={isConnecting()} onPress={togglePlay} extent={isPhone ? 68 : 56} testID="player-play" />
        <IconButton icon="next" label={t("player.nextStation")} size="lg" onPress={() => tune(neighbor(tuningBand(), s(), 1))} />
      </View>

      <Slider value={currentVolume()} onChange={setVolume} label={t("common.volume")} icon="volume" />

      {/* Below the controls, so a title that arrives late opens downward instead of moving them. */}
      <If when={nowPlaying()}>
        {(track) => (
          <View class="flex-row items-center gap-2.5 rounded-(--radius) bg-raised px-3 py-2.5" testID="now-playing">
            <Icon name="music" size="sm" tone="primary" />
            <View class="flex-1 gap-0.5">
              <Text class="text-xs text-muted-foreground">{t("player.nowPlaying")}</Text>
              <Text class="line-clamp-2 text-sm font-medium text-foreground">{track()}</Text>
            </View>
          </View>
        )}
      </If>

      <AboutStation station={s()} />
    </View>
  );
}
