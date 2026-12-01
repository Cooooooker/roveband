// Surfaces and text roles: groups of rows, captions, section lines, empty states, badges, progress, the live mark.
import { Animated, cleanup, createAnimatedValue, effect, reduceMotion, Text, View, type JSX } from "nsh";
import { Button as BaseButton, Progress } from "nsh/base";
import { Icon, type IconName } from "./Icon";
import { easing, isPhone } from "./motion";

/** The small uppercase label over a group: BROWSE BY COUNTRY, APP. */
export function Caption(props: { children: string }) {
  return <Text class="text-xs font-medium uppercase tracking-wide text-muted-foreground">{props.children}</Text>;
}

/** A section's title with an optional count or note at its end. */
export function SectionLine(props: { title: string; note?: string }) {
  return (
    <View class="flex-row items-center justify-between gap-2">
      <Text role="header" class="text-base font-bold text-foreground">{props.title}</Text>
      <If when={props.note}>
        <Text class="text-xs text-muted-foreground">{props.note}</Text>
      </If>
    </View>
  );
}

/** A raised group of rows (settings, information). */
export function Group(props: { children?: JSX.Element }) {
  return <View class="overflow-hidden rounded-(--radius-lg) border border-border bg-raised">{props.children}</View>;
}

const ROW_TITLE = isPhone ? "text-base text-foreground" : "text-sm font-medium text-foreground";
const ROW_PAD = isPhone ? "px-4" : "px-3.5";

/** One row of a group: a title, an optional description under it, a trailing control or value. */
export function Row(props: { title: string; description?: string; trailing?: JSX.Element; last?: boolean; testID?: string }) {
  return (
    <View
      testID={props.testID}
      class={`flex-row items-center justify-between gap-3 py-2.5 ${ROW_PAD} ${props.last ? "" : "border-b border-border"}`}
      style={{ minHeight: isPhone ? 52 : 46 }}
    >
      <View class="flex-1 gap-0.5">
        <Text class={ROW_TITLE}>{props.title}</Text>
        <If when={props.description}>
          <Text class="text-xs leading-snug text-muted-foreground">{props.description}</Text>
        </If>
      </View>
      {props.trailing}
    </View>
  );
}

/** A row that opens something (a sheet, a page): its value and a chevron at the end, the whole row pressable. */
export function NavRow(props: { title: string; description?: string; value: string; onPress: () => void; last?: boolean; testID?: string }) {
  return (
    <BaseButton
      onPress={props.onPress}
      accessibilityLabel={`${props.title}, ${props.value}`}
      testID={props.testID}
      class={`flex-row items-center justify-between gap-2 py-2.5 hover:bg-hover active:bg-press focus-visible:ring-2 focus-visible:ring-ring ${ROW_PAD} ${props.last ? "" : "border-b border-border"}`}
      style={{ minHeight: isPhone ? 52 : 46 }}
    >
      <View class="flex-1 gap-0.5">
        <Text class={ROW_TITLE}>{props.title}</Text>
        <If when={props.description}>
          <Text class="text-xs leading-snug text-muted-foreground">{props.description}</Text>
        </If>
      </View>
      <Text class={`${isPhone ? "text-base" : "text-sm"} text-muted-foreground`}>{props.value}</Text>
      <Icon name="chevron-right" size="sm" tone="muted" />
    </BaseButton>
  );
}

/** A value shown in the mono face: versions, builds, coordinates. */
export function Mono(props: { children: string; tone?: "muted" | "primary" | "instrument" }) {
  const tone = () =>
    props.tone === "primary" ? "text-primary" : props.tone === "instrument" ? "text-instrument-muted" : "text-muted-foreground";
  return <Text class={`font-mono text-xs ${tone()}`}>{props.children}</Text>;
}

/** An outlined tag in the accent color: OTA · 1.0.0. */
export function Badge(props: { children: string }) {
  return (
    <View class="self-start rounded-(--radius-sm) border border-primary px-1.5 py-1">
      <Text class="font-mono text-xs text-primary">{props.children}</Text>
    </View>
  );
}

/** Nothing to show yet: what the place is for and how to fill it. */
export function Empty(props: { icon: IconName; title: string; hint?: string; action?: JSX.Element }) {
  return (
    <View class="items-center gap-2 px-6 py-10">
      <Icon name={props.icon} size="xl" tone="muted" />
      <Text class="text-sm font-semibold text-foreground">{props.title}</Text>
      <If when={props.hint}>
        <Text class="text-center text-xs leading-relaxed text-muted-foreground">{props.hint}</Text>
      </If>
      {props.action}
    </View>
  );
}

export function ProgressBar(props: { value: number; label: string }) {
  return (
    <Progress
      value={props.value * 100}
      accessibilityLabel={props.label}
      trackClass="h-1.5 rounded-full bg-border overflow-hidden"
      indicatorClass="h-full rounded-full bg-primary transition-all duration-200"
    />
  );
}

/** The on-air mark: a dot that breathes while a stream plays, still when paused. */
export function LiveMark(props: { onAir: boolean; label: string; tone?: "default" | "instrument"; testID?: string }) {
  const glow = createAnimatedValue(1);
  effect(() => {
    if (!props.onAir || reduceMotion()) {
      glow.set(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, { toValue: 0.35, duration: 900, easing: easing.move }),
        Animated.timing(glow, { toValue: 1, duration: 900, easing: easing.move }),
      ]),
    );
    loop.start();
    cleanup(() => loop.stop());
  });
  const color = () => (props.onAir ? "text-on-air" : props.tone === "instrument" ? "text-instrument-muted" : "text-muted-foreground");
  return (
    <View class="flex-row items-center gap-1.5" testID={props.testID}>
      <View
        class={`size-[7px] rounded-full ${props.onAir ? "bg-on-air" : props.tone === "instrument" ? "bg-instrument-muted" : "bg-muted-foreground"}`}
        style={{ opacity: glow }}
      />
      <Text class={`text-xs font-medium ${color()}`}>{props.label}</Text>
    </View>
  );
}
