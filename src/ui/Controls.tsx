// Value controls: slider, select, segmented choice, filter chips and the search field.
import { effect, type InputRef, type JSX, reduceMotion, Scroll, type ScrollRef, Text, untracked, View } from "nsh";
import { Input, Radio, RadioGroup, Select as BaseSelect, Slider as BaseSlider, Switch as BaseSwitch, Toggle, ToggleGroup } from "nsh/base";
import { glassStyle } from "./Glass";
import { Icon, type IconName } from "./Icon";
import { isPhone, reach, touch } from "./motion";
import { t } from "nsh/i18n";

const FOCUS = "focus-visible:ring-2 focus-visible:ring-ring";

/** A 0..1 slider with a leading icon. */
export function Slider(props: {
  value: number;
  onChange: (value: number) => void;
  label: string;
  icon?: IconName;
  tone?: "default" | "instrument";
  testID?: string;
}) {
  const instrument = () => props.tone === "instrument";
  return (
    <View class="flex-row items-center gap-2" style={{ minHeight: isPhone ? touch : 28 }}>
      <If when={props.icon}>{(name) => <Icon name={name()} size="sm" tone={instrument() ? "instrumentMuted" : "muted"} />}</If>
      <BaseSlider
        value={Math.round(props.value * 100)}
        min={0}
        max={100}
        step={1}
        accessibilityLabel={props.label}
        testID={props.testID}
        onChange={({ value }) => props.onChange((Array.isArray(value) ? value[0] : value) / 100)}
        class="flex-1"
        trackClass={`${isPhone ? (touch >= 48 ? "h-12" : "h-11") : "h-6"} justify-center group`}
        indicatorClass={`h-1 rounded-full ${instrument() ? "bg-instrument-line" : "bg-border"}`}
        rangeClass="rounded-full bg-primary"
        thumbClass={`size-3.5 rounded-full bg-primary border-2 ${instrument() ? "border-instrument" : "border-background"} transition-transform duration-150 hover:scale-110 active:scale-125 ${FOCUS}`}
      />
    </View>
  );
}

/** An on / off switch: a track that fills with the primary color, its thumb sliding across. */
export function Switch(props: { checked: boolean; onChange: (checked: boolean) => void; label: string; testID?: string }) {
  return (
    <BaseSwitch
      checked={props.checked}
      onChange={({ checked }) => props.onChange(checked)}
      accessibilityLabel={props.label}
      testID={props.testID}
      hitSlop={isPhone ? reach(31) : undefined}
      class={`rounded-full ${FOCUS}`}
      trackClass="h-[31px] w-[51px] justify-center rounded-full bg-raised-2 px-[2px] transition-colors duration-200 checked:bg-primary"
      thumbClass="size-[27px] rounded-full bg-segment-thumb shadow-sm transition-transform duration-200 checked:translate-x-[20px]"
    />
  );
}

export interface Choice {
  value: string;
  title: string;
}

/**
 * A compact select: a popup as wide as its trigger on the desktop, the system's sheet on phones. The `icon` variant
 * shows only its icon, with `display` (a countdown, say) beside it while `active`, tinted.
 */
export function Select(props: {
  value: string;
  items: Choice[];
  onChange: (value: string) => void;
  label: string;
  variant?: "plain" | "icon";
  icon?: IconName;
  display?: string;
  active?: boolean;
  testID?: string;
}) {
  const title = () => props.display ?? props.items.find((i) => i.value === props.value)?.title ?? "";
  const iconOnly = () => props.variant === "icon";
  return (
    <BaseSelect
      value={props.value}
      items={props.items}
      accessibilityLabel={props.label}
      testID={props.testID}
      onChange={({ value }) => value && props.onChange(value)}
      class={
        iconOnly()
          ? `flex-row items-center justify-center gap-1 rounded-(--radius-sm) px-2 hover:bg-hover active:bg-press ${FOCUS}`
          : `flex-row items-center gap-2 rounded-(--radius-sm) px-2.5 hover:bg-hover active:bg-press ${FOCUS}`
      }
      style={{ minHeight: isPhone ? touch : 30 }}
      popupClass="rounded-(--radius) border border-border bg-popover p-1 shadow-lg transition-all duration-150"
      popupStartingClass="opacity-0 scale-95 -translate-y-1"
      popupEndingClass="opacity-0 scale-95"
      itemClass="rounded-(--radius-sm) px-2.5 py-1.5 text-sm text-popover-foreground hover:bg-hover selected:text-primary"
      trigger={
        <View class="flex-row items-center gap-1.5">
          <If when={props.icon}>{(name) => <Icon name={name()} size="sm" tone={props.active ? "primary" : "muted"} />}</If>
          <If when={!iconOnly() || props.active}>
            <Text class={`text-sm tabular-nums ${props.active ? "font-medium text-primary" : "text-foreground"}`}>{title()}</Text>
          </If>
          <If when={!iconOnly()}>
            <Icon name="chevron-down" size="sm" tone="muted" />
          </If>
        </View>
      }
    />
  );
}

/** One choice of a list, each on its own row with an optional note under it; the chosen one is checked. For sheets. */
export function RadioList(props: { value: string; items: (Choice & { note?: string })[]; onChange: (value: string) => void; label: string; testID?: string }) {
  return (
    <RadioGroup accessibilityLabel={props.label} testID={props.testID} class="overflow-hidden rounded-(--radius-lg) border border-border bg-raised">
      <Each of={props.items}>
        {(item, index) => (
          <Radio
            checked={props.value === item().value}
            onChange={() => props.onChange(item().value)}
            testID={`${props.testID ?? "radio"}-${item().value}`}
            class={`group flex-row items-center gap-3 px-4 py-3 hover:bg-hover active:bg-press ${FOCUS} ${index() < props.items.length - 1 ? "border-b border-border" : ""}`}
            style={{ minHeight: isPhone ? touch + 8 : 44 }}
          >
            <View class="flex-1 gap-0.5">
              <Text class="text-[15px] text-foreground group-checked:font-semibold">{item().title}</Text>
              <If when={item().note}>
                <Text class="text-xs text-muted-foreground">{item().note!}</Text>
              </If>
            </View>
            <View class="opacity-0 transition-opacity duration-150 group-checked:opacity-100">
              <Icon name="check" size="sm" tone="primary" />
            </View>
          </Radio>
        )}
      </Each>
    </RadioGroup>
  );
}

/** One choice of a few, shown side by side, with one selection that slides between them. */
export function Segmented(props: { value: string; items: Choice[]; onChange: (value: string) => void; label: string }) {
  return (
    <ToggleGroup class="flex-row rounded-[10px] bg-raised-2 p-[3px]">
      <Each of={props.items} key={(i) => i.value}>
        {(item) => {
          const on = () => props.value === item().value;
          return (
            <Toggle
              pressed={on()}
              accessibilityLabel={item().title}
              onChange={({ pressed }) => pressed && props.onChange(item().value)}
              hitSlop={isPhone ? { top: reach(34), bottom: reach(34) } : undefined}
              class={`min-w-[64px] items-center justify-center rounded-[8px] px-3.5 transition-colors duration-150 ${FOCUS} ${
                on() ? "bg-segment-thumb shadow-sm" : "hover:bg-hover"
              }`}
              style={{ height: isPhone ? 34 : 28 }}
            >
              <Text class={`text-sm ${on() ? "font-semibold text-foreground" : "font-medium text-muted-foreground"}`}>{item().title}</Text>
            </Toggle>
          );
        }}
      </Each>
    </ToggleGroup>
  );
}

/** One choice of a few shown as pictures (the appearance's previews): the chosen one ringed in the accent. */
export function ChoiceCards(props: { value: string; items: (Choice & { preview: JSX.Element })[]; onChange: (value: string) => void; label: string }) {
  return (
    <ToggleGroup class="flex-row gap-3">
      <Each of={props.items} key={(i) => i.value}>
        {(item) => {
          const on = () => props.value === item().value;
          return (
            <Toggle
              pressed={on()}
              accessibilityLabel={item().title}
              onChange={({ pressed }) => pressed && props.onChange(item().value)}
              class={`group flex-1 items-center gap-2 rounded-(--radius-lg) transition-transform duration-150 active:scale-[0.97] motion-reduce:active:scale-100 ${FOCUS}`}
            >
              <View
                class={`w-full rounded-(--radius-lg) border-2 p-0.5 transition-colors duration-150 ${on() ? "border-primary" : "border-transparent group-hover:border-border"}`}
              >
                {item().preview}
              </View>
              <Text class={`text-xs ${on() ? "font-semibold text-foreground" : "text-muted-foreground"}`}>{item().title}</Text>
            </Toggle>
          );
        }}
      </Each>
    </ToggleGroup>
  );
}

/** A row of filter chips that scrolls sideways; one is chosen. */
/**
 * Filter pills in a row that scrolls past the page's margins to the screen's edges, so the next pill shows it can
 * slide; the first lines up with the page. The selected pill is filled with the accent, the rest sit on a quiet
 * tint without outlines. The selected pill scrolls to the middle whenever it changes, by a tap or from elsewhere.
 */
export function Chips(props: { value: string; items: Choice[]; onChange: (value: string) => void; label: string }) {
  const inset = isPhone ? 16 : 28;
  let scroll: ScrollRef | undefined;
  let viewport = 0;
  const spots = new Map<string, { x: number; width: number }>();
  const reveal = (animated: boolean) => {
    const spot = spots.get(props.value);
    if (!spot || !viewport) return;
    scroll?.scrollTo({ x: Math.max(0, inset + spot.x + spot.width / 2 - viewport / 2), animated });
  };
  effect(() => {
    props.value;
    untracked(() => reveal(!reduceMotion()));
  });
  return (
    <Scroll
      ref={(ref) => (scroll = ref)}
      onLayout={({ bounds }) => {
        viewport = bounds.size.width;
      }}
      horizontal
      scrollbar={false}
      class={`grow-0 ${isPhone ? "-mx-4" : "-mx-7"}`}
      contentClass={isPhone ? "px-4" : "px-7"}
    >
      <ToggleGroup class="flex-row gap-2 py-0.5">
        <Each of={props.items} key={(i) => i.value}>
          {(item) => {
            const on = () => props.value === item().value;
            return (
              <Toggle
                pressed={on()}
                accessibilityLabel={item().title}
                onChange={() => props.onChange(item().value)}
                onLayout={({ bounds }) => {
                  spots.set(item().value, { x: bounds.origin.x, width: bounds.size.width });
                }}
                hitSlop={isPhone ? { top: reach(34), bottom: reach(34) } : undefined}
                class={`items-center justify-center rounded-full px-4 transition-colors duration-150 ${FOCUS} ${
                  on() ? "bg-primary" : "bg-raised-2 hover:bg-hover active:bg-press"
                }`}
                style={{ height: isPhone ? 34 : 30 }}
              >
                <Text class={`text-sm ${on() ? "font-semibold text-primary-foreground" : "font-medium text-foreground"}`}>{item().title}</Text>
              </Toggle>
            );
          }}
        </Each>
      </ToggleGroup>
    </Scroll>
  );
}

/** The search field: a native input with the search glyph and a clear button. `glass`: a capsule floating over the
 * desktop's page. */
export function SearchField(props: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  autoFocus?: boolean;
  variant?: "field" | "glass";
  testID?: string;
}) {
  let input: InputRef | undefined;
  const glass = () => props.variant === "glass";
  return (
    <View
      class={`flex-row items-center gap-2 border focus-within:border-ring ${glass() ? "rounded-full border-glass-edge px-3" : "rounded-(--radius) border-border bg-sidebar px-2.5"}`}
      style={{ height: isPhone ? touch : glass() ? 32 : 34, ...(glass() ? glassStyle() : {}) }}
    >
      <Icon name="search" size="sm" tone="muted" />
      <Input
        ref={input}
        value={props.value}
        onChange={({ value }) => props.onChange(value)}
        placeholder={props.placeholder}
        accessibilityLabel={props.placeholder}
        returnKeyType="search"
        autoFocus={props.autoFocus}
        autoCapitalize="none"
        autoCorrect={false}
        testID={props.testID}
        class="flex-1 text-sm text-foreground placeholder:text-muted-foreground"
      />
      <If when={props.value}>
        <View
          role="button"
          accessibilityLabel={t("search.clear")}
          onPress={() => {
            props.onChange("");
            input?.focus();
          }}
          class="items-center justify-center rounded-full hover:bg-hover active:bg-press"
          style={{ width: 22, height: 22 }}
          hitSlop={reach(22)}
        >
          <Icon name="close" size="xs" tone="muted" />
        </View>
      </If>
    </View>
  );
}
