// The desktop's navigation: a vertical glass capsule of icon buttons, one amber selection sliding between them.
import { createAnimatedValue, effect, reduceMotion, Text, untracked, View } from "nsh";
import { Button as BaseButton, Tooltip } from "nsh/base";
import { Glass } from "./Glass";
import { Icon, type IconName } from "./Icon";
import { duration, easing } from "./motion";

export interface NavItem<T extends string> {
  value: T;
  icon: IconName;
  label: string;
  /** Starts a group of its own, set apart from the items above it. */
  apart?: boolean;
}

/** An item's side; the capsule's padding keeps its round ends concentric with the items'. */
const ITEM = 40;
const PAD = 6;

export function NavCapsule<T extends string>(props: { items: NavItem<T>[]; value: T; onChange: (value: T) => void }) {
  const offsets = new Map<T, number>();
  const highlight = createAnimatedValue(0);
  const place = (instant: boolean) => {
    const y = offsets.get(props.value);
    if (y === undefined) return;
    if (instant || reduceMotion()) highlight.set(y);
    else highlight.timing(y, { duration: duration.base, easing: easing.move });
  };
  effect(() => {
    props.value;
    untracked(() => place(false));
  });
  return (
    <Glass shape="capsule" style={{ padding: PAD }}>
      <View role="navigation" class="gap-1">
        <View class="absolute inset-x-0 rounded-full bg-primary" style={{ height: ITEM, transform: [{ translateY: highlight }] }} />
        <Each of={props.items} key={(i) => i.value}>
          {(item) => {
            const on = () => props.value === item().value;
            return (
              <BaseButton
                onPress={() => props.onChange(item().value)}
                accessibilityLabel={item().label}
                selected={on()}
                onLayout={({ bounds }) => {
                  offsets.set(item().value, bounds.origin.y);
                  if (on()) place(true);
                }}
                class={`group items-center justify-center rounded-full transition-transform duration-150 active:scale-[0.95] motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-ring ${
                  item().apart ? "mt-4" : ""
                }`}
                style={{ width: ITEM, height: ITEM }}
                tooltip={
                  <Tooltip
                    placement="right"
                    offset={12}
                    delay={600}
                    class="rounded-(--radius-sm) border border-border bg-popover px-2 py-1 transition-opacity duration-150"
                    startingClass="opacity-0"
                    endingClass="opacity-0"
                  >
                    <Text class="text-xs text-popover-foreground">{item().label}</Text>
                  </Tooltip>
                }
              >
                {/* The wash is a view of its own, there only while the item is not chosen: a button whose hover classes
                    came and went with the choice kept a stale wash after it was left. */}
                <If when={!on()}>
                  <View class="absolute inset-0 rounded-full group-hover:bg-hover group-active:bg-press" />
                </If>
                <Icon name={item().icon} size="md" tone={on() ? "onPrimary" : "muted"} />
              </BaseButton>
            );
          }}
        </Each>
      </View>
    </Glass>
  );
}
