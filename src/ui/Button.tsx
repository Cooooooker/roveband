// Buttons: text, icon-only and the round play control. Press, hover, focus and glyph motion live here.
import { Animated, cleanup, createAnimatedValue, createMotion, Easing, effect, reduceMotion, Text, View } from "nsh";
import { Button as BaseButton, Tooltip } from "nsh/base";
import { Icon, type IconName, type IconSize, type IconTone } from "./Icon";
import { glassStyle } from "./Glass";
import { duration, easing, isPhone, loopRate, motionBeat, reach, touch, unseen } from "./motion";
import { t } from "nsh/i18n";

/** `glass`: a pill floating over the desktop's page, beside search. */
export type ButtonVariant = "primary" | "secondary" | "ghost" | "outline" | "instrument" | "glass";
export type ButtonSize = "sm" | "md" | "lg";

const SURFACE: Record<ButtonVariant, string> = {
  primary: "bg-primary hover:bg-primary/90 active:bg-primary/80",
  secondary: "bg-raised-2 hover:bg-hover active:bg-press",
  ghost: "hover:bg-hover active:bg-press",
  outline: "border border-border hover:bg-hover active:bg-press",
  instrument: "border border-instrument-edge hover:bg-instrument-line active:bg-instrument-line",
  glass: "border border-glass-edge hover:bg-hover active:bg-press",
};
const LABEL: Record<ButtonVariant, string> = {
  primary: "text-primary-foreground font-semibold",
  secondary: "text-foreground font-medium",
  ghost: "text-foreground font-medium",
  outline: "text-foreground font-medium",
  instrument: "text-instrument-foreground font-medium",
  glass: "text-foreground font-medium",
};
const TONE: Record<ButtonVariant, IconTone> = {
  primary: "onPrimary",
  secondary: "default",
  ghost: "default",
  outline: "default",
  instrument: "instrument",
  glass: "default",
};
const PRESS = "transition-transform duration-150 active:scale-[0.97] motion-reduce:active:scale-100";
const PRESS_ICON = "transition-transform duration-150 active:scale-[0.95] motion-reduce:active:scale-100";
const FOCUS = "focus-visible:ring-2 focus-visible:ring-ring";

export function Button(props: {
  label: string;
  icon?: IconName;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  busy?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const variant = () => props.variant ?? "secondary";
  /** `lg`: a page's main action, as a full pill. */
  const height = () => (props.size === "lg" ? (isPhone ? 50 : 40) : isPhone ? touch : props.size === "sm" ? 30 : 36);
  return (
    <BaseButton
      onPress={props.onPress}
      disabled={props.disabled}
      busy={props.busy}
      accessibilityLabel={props.label}
      testID={props.testID}
      class={`flex-row items-center justify-center gap-2 px-3.5 disabled:opacity-45 ${props.size === "lg" || variant() === "glass" ? "rounded-full" : "rounded-(--radius-sm)"} ${SURFACE[variant()]} ${PRESS} ${FOCUS}`}
      style={{ minHeight: variant() === "glass" ? 32 : height(), ...(variant() === "glass" ? glassStyle() : {}) }}
    >
      <If when={props.busy} else={<If when={props.icon}>{(name) => <Icon name={name()} size="sm" tone={TONE[variant()]} />}</If>}>
        <Spinner tone={TONE[variant()]} />
      </If>
      <Text class={`${props.size === "sm" ? "text-xs" : props.size === "lg" ? "text-base font-semibold" : "text-sm"} ${LABEL[variant()]}`}>{props.label}</Text>
    </BaseButton>
  );
}

/** A busy control's turning arc, natively animated; under reduced motion it holds still. */
function Spinner(props: { tone: IconTone }) {
  const turn = createAnimatedValue(0);
  effect(() => {
    if (reduceMotion() || unseen()) return;
    const loop = Animated.loop(Animated.timing(turn, { toValue: 1, duration: 900, easing: Easing.linear }));
    loop.start();
    cleanup(() => loop.stop());
  });
  return (
    <View style={{ transform: [{ rotate: turn.mul(360) }] }}>
      <Icon name="spinner" size="sm" tone={props.tone} />
    </View>
  );
}

export function IconButton(props: {
  icon: IconName;
  label: string;
  onPress: () => void;
  tone?: IconTone;
  size?: IconSize;
  /** On / selected look: a favorite that is set, a toggle that is on. */
  active?: boolean;
  disabled?: boolean;
  /** `tinted`: a round button on a quiet tint, for actions that sit beside a title; `glass`: a round one floating over
   * the desktop's page. */
  variant?: "ghost" | "instrument" | "tinted" | "glass";
  /** The control's side in points; defaults to the platform's touch target. */
  extent?: number;
  testID?: string;
}) {
  const side = () => props.extent ?? touch;
  const surface = () =>
    props.variant === "instrument"
      ? "rounded-(--radius-sm) hover:bg-instrument-line active:bg-instrument-line"
      : props.variant === "tinted"
        ? "rounded-full bg-raised-2 hover:bg-hover active:bg-press"
        : props.variant === "glass"
          ? "rounded-full border border-glass-edge hover:bg-hover active:bg-press"
          : "rounded-(--radius-sm) hover:bg-hover active:bg-press";
  return (
    <BaseButton
      onPress={props.onPress}
      disabled={props.disabled}
      accessibilityLabel={props.label}
      selected={props.active}
      testID={props.testID}
      class={`items-center justify-center disabled:opacity-45 ${surface()} ${PRESS_ICON} ${FOCUS}`}
      style={{ width: side(), height: side(), ...(props.variant === "glass" ? glassStyle() : {}) }}
      hitSlop={reach(side())}
      tooltip={
        isPhone ? undefined : (
          <Tooltip
            delay={600}
            class="rounded-(--radius-sm) border border-border bg-popover px-2 py-1 transition-opacity duration-150"
            startingClass="opacity-0"
            endingClass="opacity-0"
          >
            <Text class="text-xs text-popover-foreground">{props.label}</Text>
          </Tooltip>
        )
      }
    >
      <Icon name={props.icon} size={props.size ?? "md"} tone={props.active ? "primary" : (props.tone ?? "default")} />
    </BaseButton>
  );
}

function glyphMotion(visible: boolean) {
  return createMotion({ initial: { opacity: visible ? 1 : 0, scale: visible ? 1 : 0.4 } });
}

function showGlyph(m: ReturnType<typeof createMotion>, on: boolean, instant: boolean) {
  if (instant) {
    m.opacity.set(on ? 1 : 0);
    m.scale.set(on ? 1 : 0.4);
    return;
  }
  const options = { duration: duration.base, easing: on ? easing.enter : easing.leave };
  m.opacity.timing(on ? 1 : 0, options);
  m.scale.timing(on ? 1 : 0.4, options);
}

/**
 * The round play control. Play becomes pause by the old glyph shrinking and fading while the new one grows in;
 * while a stream connects a ring breathes around the glyph.
 */
export function PlayButton(props: {
  playing: boolean;
  connecting?: boolean;
  onPress: () => void;
  extent?: number;
  testID?: string;
}) {
  const side = () => props.extent ?? 49;
  const glyphSize = (): IconSize => (side() >= 55 ? "xl" : side() >= 44 ? "lg" : "md");
  const playGlyph = glyphMotion(!props.playing);
  const pauseGlyph = glyphMotion(props.playing);
  let first = true;
  effect(() => {
    const on = props.playing;
    const instant = first || reduceMotion();
    first = false;
    showGlyph(pauseGlyph, on, instant);
    showGlyph(playGlyph, !on, instant);
  });

  const breath = createAnimatedValue(0);
  effect(() => {
    if (!props.connecting || reduceMotion() || unseen()) {
      breath.set(props.connecting ? 0.6 : 0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breath, { toValue: 1, duration: motionBeat.waiting, easing: easing.move, frameRate: loopRate.breath }),
        Animated.timing(breath, { toValue: 0.25, duration: motionBeat.waiting, easing: easing.move, frameRate: loopRate.breath }),
      ]),
    );
    loop.start();
    cleanup(() => {
      loop.stop();
      breath.set(0);
    });
  });

  return (
    <BaseButton
      onPress={props.onPress}
      accessibilityLabel={props.playing ? t("player.pause") : t("player.play")}
      testID={props.testID}
      class={`items-center justify-center rounded-full bg-primary hover:bg-primary/90 active:bg-primary/80 ${PRESS_ICON} ${FOCUS}`}
      style={{ width: side(), height: side() }}
      hitSlop={reach(side())}
    >
      <View
        class="absolute rounded-full border-2 border-primary-foreground"
        style={{ width: side() - 8, height: side() - 8, opacity: breath.interpolate({ inputRange: [0, 1], outputRange: [0, 0.45] }) }}
      />
      <View class="absolute" style={playGlyph.style}>
        <Icon name="play" size={glyphSize()} tone="onPrimary" />
      </View>
      <View class="absolute" style={pauseGlyph.style}>
        <Icon name="pause" size={glyphSize()} tone="onPrimary" />
      </View>
    </BaseButton>
  );
}
