// The tuning rail under the globe: five call signs in longitude order around the tuned one, a fixed needle,
// and steps to the neighbors. A change slides the rail by one slot toward where the tuning went; a horizontal drag turns
// it like a dial, a station per slot, the rail following the finger.
import { createAnimatedValue, effect, PanResponder, reduceMotion, signal, Text, untracked, View } from "nsh";
import { nameOf } from "../../data/station-text";
import { Button as BaseButton } from "nsh/base";
import type { Station } from "../../data/stations";
import { IconButton } from "../../ui/Button";
import { duration, easing, isPhone, touch } from "../../ui/motion";
import { t } from "nsh/i18n";

/** The band in longitude order, west to east. */
export const bandOrder = (band: readonly Station[]) => [...band].sort((a, b) => a.lon - b.lon || a.name.localeCompare(b.name));

export function neighbor(band: readonly Station[], current: Station, step: number): Station {
  const order = bandOrder(band);
  const index = Math.max(0, order.findIndex((s) => s.id === current.id));
  return order[(((index + step) % order.length) + order.length) % order.length];
}

export function TuningRail(props: {
  band: readonly Station[];
  current: Station;
  onTune: (station: Station) => void;
  /** On the instrument panel, or on the page itself. */
  tone: "instrument" | "app";
}) {
  const inst = () => props.tone === "instrument";
  const slot = signal(0);
  const shift = createAnimatedValue(0);
  let lastIndex: number | null = null;
  let dragging = false;
  let from: Station = props.current;
  let steps = 0;
  const pan = PanResponder.create({
    // Only a sideways drag: a tap still tunes a call sign, and a vertical one scrolls the page.
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      dragging = true;
      from = props.current;
      steps = 0;
    },
    onPanResponderMove: (_, g) => {
      const width = slot();
      if (!width) return;
      const next = Math.round(-g.dx / width);
      if (next !== steps) {
        steps = next;
        props.onTune(neighbor(props.band, from, steps));
      }
      shift.set(g.dx + steps * width);
    },
    onPanResponderRelease: () => {
      dragging = false;
      if (reduceMotion()) shift.set(0);
      else shift.timing(0, { duration: duration.base, easing: easing.move });
    },
    onPanResponderTerminate: () => {
      dragging = false;
      shift.set(0);
    },
  });

  const window = () => [-2, -1, 0, 1, 2].map((n) => ({ n, station: neighbor(props.band, props.current, n) }));

  effect(() => {
    const order = bandOrder(props.band);
    const index = order.findIndex((s) => s.id === props.current.id);
    untracked(() => {
      if (lastIndex !== null && lastIndex !== index && !reduceMotion() && !dragging) {
        let step = index - lastIndex;
        if (step > order.length / 2) step -= order.length;
        if (step < -order.length / 2) step += order.length;
        const from = Math.max(-2, Math.min(2, step)) * slot();
        shift.set(from);
        shift.timing(0, { duration: duration.base, easing: easing.move });
      }
      lastIndex = index;
    });
  });

  return (
    <View class={`flex-row items-center gap-1.5 border-t pt-2 ${inst() ? "border-instrument-line" : "mx-1.5 border-border"}`}>
      <IconButton icon="prev" label={t("tuner.prevChannel")} variant={inst() ? "instrument" : "ghost"} tone={inst() ? "instrumentMuted" : "muted"} size="sm" onPress={() => props.onTune(neighbor(props.band, props.current, -1))} />
      <View {...pan.panHandlers} testID="rail" class="flex-1 overflow-hidden" onLayout={({ bounds }) => slot.set(bounds.size.width / 5)}>
        <View class={`absolute top-0 h-0.5 w-3 ${inst() ? "bg-globe-target" : "bg-primary"}`} style={{ left: "50%", marginLeft: -6 }} />
        <View class="flex-row" style={{ transform: [{ translateX: shift }] }}>
          <Each of={window()} key={(w) => `${w.n}:${w.station.id}`}>
            {(w) => (
              <BaseButton
                onPress={() => props.onTune(w().station)}
                accessibilityLabel={t("tuner.tuneTo", { name: nameOf(w().station) })}
                selected={w().n === 0}
                class="flex-1 items-center gap-1 rounded-none py-0.5 focus-visible:ring-2 focus-visible:ring-ring"
                style={{ minHeight: isPhone ? touch : 38 }}
              >
                <View class={w().n === 0 ? (inst() ? "w-px bg-globe-target" : "w-px bg-primary") : inst() ? "w-px bg-instrument-tick" : "w-px bg-border"} style={{ height: w().n === 0 ? 17 : 10 }} />
                <Text
                  class={`line-clamp-1 font-mono text-[10px] ${w().n === 0 ? (inst() ? "font-bold text-globe-target" : "font-bold text-primary") : inst() ? "text-instrument-muted" : "text-muted-foreground"}`}
                >
                  {w().station.code}
                </Text>
              </BaseButton>
            )}
          </Each>
        </View>
      </View>
      <IconButton icon="next" label={t("tuner.nextChannel")} variant={inst() ? "instrument" : "ghost"} tone={inst() ? "instrumentMuted" : "muted"} size="sm" onPress={() => props.onTune(neighbor(props.band, props.current, 1))} />
    </View>
  );
}
