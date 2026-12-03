// The two shells: the desktop's window with its collapsible icon sidebar, and the phone's page under a floating
// glass tab bar. Both show the same sections.
import {
  createAnimatedValue,
  createMotion,
  effect,
  platform,
  reduceMotion,
  safeArea,
  Scroll,
  signal,
  Text,
  token,
  untracked,
  View,
} from "nsh";
import { Button as BaseButton, Sheet } from "nsh/base";
import { BackHandler } from "nsh/mobile";
import {
  closeStation,
  currentSection,
  detailStation,
  go,
  isPlayerSheetOpen,
  sectionTitle,
  type Section,
  setPlayerSheetOpen,
} from "../../store/nav";
import { StationDetail } from "../stations/StationDetail";

import { Icon, type IconName } from "../../ui/Icon";
import { duration, easing } from "../../ui/motion";
import { Toaster } from "../../ui/Toast";
import { Dock } from "../player/Dock";
import { PlayerView } from "../player/PlayerView";
import { Discover } from "../pages/Discover";
import { Favorites, History } from "../pages/Library";
import { Settings } from "../pages/Settings";
import { World } from "../pages/World";
import { DESK, deskContent, DOCK_HEIGHT, dockShown, phoneCardHeight, setScreenHeight, sheetMaxHeight, TAB_BAR, tabBarBottom } from "./insets";
import { NightSky } from "./NightSky";
import { Glass } from "../../ui/Glass";
import { NavCapsule, type NavItem } from "../../ui/NavCapsule";
import { t } from "nsh/i18n";

const NAV: { section: Section; icon: IconName }[] = [
  { section: "discover", icon: "tune" },
  { section: "world", icon: "globe" },
  { section: "favorites", icon: "heart" },
  { section: "history", icon: "history" },
  { section: "settings", icon: "settings" },
];


/** The section's page. Sections cross-fade in when they change. */
function Pages() {
  const fade = createMotion();
  let last = currentSection();
  effect(() => {
    const now = currentSection();
    untracked(() => {
      if (now === last) return;
      last = now;
      if (reduceMotion()) return;
      fade.opacity.set(0);
      fade.translateY.set(6);
      fade.opacity.timing(1, { duration: duration.base, easing: easing.enter });
      fade.translateY.timing(0, { duration: duration.base, easing: easing.enter });
    });
  });
  return (
    <View class="flex-1" style={fade.style}>
      {(() => {
        switch (currentSection()) {
          case "discover":
            return <Discover />;
          case "world":
            return <World />;
          case "favorites":
            return <Favorites />;
          case "history":
            return <History />;
          case "settings":
            return <Settings />;
          case "player":
            return <PlayerView />;
        }
      })()}
    </View>
  );
}

const NAV_ITEMS = (): NavItem<Section>[] =>
  NAV.map((n) => ({ value: n.section, icon: n.icon, label: sectionTitle(n.section), apart: n.section === "settings" }));

/** The desktop window: a night sky under the page, the navigation capsule at its leading edge and the player capsule
 * along its foot, both floating as glass. */
export function DesktopShell() {
  return (
    <View class="flex-1 bg-background">
      <NightSky />
      <View desktop={{ windowDrag: true }} class="absolute inset-x-0 top-0" style={{ height: DESK.band }} />
      <Pages />
      <View class="absolute justify-center" style={{ left: DESK.edge, top: DESK.band, bottom: DESK.band, pointerEvents: "box-none" }}>
        <NavCapsule items={NAV_ITEMS()} value={currentSection() === "player" ? "discover" : currentSection()} onChange={go} />
      </View>
      <If when={dockShown()}>
        <Glass
          shape="capsule"
          class="absolute justify-center pl-3 pr-4"
          style={{ left: deskContent.start, right: deskContent.end, bottom: DESK.edge, height: DESK.player }}
        >
          <Dock />
        </Glass>
      </If>
      <Sheet
        open={detailStation() !== null}
        onOpenChange={(e) => e.open || closeStation()}
        side="right"
        accessibilityLabel={t("station.details")}
        popupClass="w-[400px] border-l border-border bg-background pt-6"
        backdropClass="bg-scrim"
      >
        <Scroll scrollbar={false} class="flex-1">
          <If when={detailStation()}>{(station) => <StationDetail station={station()} />}</If>
        </Scroll>
      </Sheet>
      <Toaster bottomInset={dockShown() ? deskContent.bottom : DESK.edge * 2} />
    </View>
  );
}

/** The phone's floating glass tab bar: Liquid Glass on iOS 26, a blur on Android 12+, a readable solid elsewhere. */
function TabBar() {
  const index = () => Math.max(0, NAV.findIndex((n) => n.section === currentSection()));
  const slotWidth = signal(0);
  let slot = 0;
  const pill = createAnimatedValue(0);
  effect(() => {
    const i = index();
    untracked(() => {
      if (!slot) return;
      if (reduceMotion()) pill.set(i * slot);
      else pill.timing(i * slot, { duration: duration.base, easing: easing.move });
    });
  });
  const radius = platform.os === "android" ? 22 : TAB_BAR.height / 2;
  return (
    <View
      class="absolute flex-row border border-glass-edge p-1"
      style={{
        left: TAB_BAR.side,
        right: TAB_BAR.side,
        bottom: tabBarBottom(),
        height: TAB_BAR.height,
        borderRadius: radius,
        borderCurve: "continuous",
        glassEffect: "regular",
        backdropFilter: "blur(22px)",
        backgroundColor: platform.os === "ios" ? undefined : String(token("glass")),
      }}
      role="tablist"
      onLayout={({ bounds }) => {
        slot = (bounds.size.width - 8) / NAV.length;
        slotWidth.set(slot);
        pill.set(index() * slot);
      }}
    >
      <View
        class="absolute top-1 bg-glass-selected"
        style={{ left: 4, height: TAB_BAR.height - 10, width: slotWidth(), borderRadius: radius - 5, transform: [{ translateX: pill }] }}
      />
      <Each of={NAV}>
        {(n) => (
          <BaseButton
            onPress={() => go(n().section)}
            role="tab"
            selected={currentSection() === n().section}
            accessibilityLabel={sectionTitle(n().section)}
            class="flex-1 items-center justify-center gap-0.5 transition-transform duration-150 active:scale-[0.95]"
          >
            <Icon name={n().icon} size="xl" tone={currentSection() === n().section ? "primary" : "muted"} />
            <Text class={`text-[11px] ${currentSection() === n().section ? "font-semibold text-foreground" : "text-muted-foreground"}`}>
              {sectionTitle(n().section)}
            </Text>
          </BaseButton>
        )}
      </Each>
    </View>
  );
}

export function MobileShell() {
  // Android's back steps out of a section to the tuner before it leaves the app.
  BackHandler.on("press", () => {
    if (currentSection() !== "discover") go("discover");
  });
  return (
    <View class="flex-1 bg-background" style={{ paddingTop: safeArea().top }} onLayout={({ bounds }) => setScreenHeight(bounds.size.height)}>
      <NightSky />
      <Pages />
      <If when={dockShown()}>
        <Glass
          shape="capsule"
          class="absolute justify-center pl-2 pr-1.5"
          // Android's bars are rounded rectangles: the capsule takes the tab bar's corners there.
          style={{ left: TAB_BAR.side, right: TAB_BAR.side, bottom: tabBarBottom() + TAB_BAR.height + 8, height: DOCK_HEIGHT, ...(platform.os === "android" ? { borderRadius: 22 } : {}) }}
        >
          <Dock />
        </Glass>
      </If>
      <TabBar />
      <Sheet
        open={isPlayerSheetOpen()}
        onOpenChange={(e) => setPlayerSheetOpen(e.open)}
        side="bottom"
        grabber
        grabberClass="mt-2 mb-3 h-1.5 w-10 self-center rounded-full bg-muted-foreground/40"
        closeOnSwipe
        accessibilityLabel={t("nav.player")}
        popupClass="rounded-t-[22px] bg-background"
        popupStyle={{ height: sheetMaxHeight() }}
        backdropClass="bg-scrim"
      >
        <Scroll scrollbar={false} class="flex-1">
          <PlayerView />
          <View style={{ height: safeArea().bottom + 12 }} />
        </Scroll>
      </Sheet>
      <Sheet
        open={detailStation() !== null}
        onOpenChange={(e) => e.open || closeStation()}
        side="bottom"
        grabber
        grabberClass="mt-2 mb-3 h-1.5 w-10 self-center rounded-full bg-muted-foreground/40"
        closeOnSwipe
        accessibilityLabel={t("station.details")}
        popupClass="rounded-t-[22px] bg-background"
        popupStyle={{ maxHeight: sheetMaxHeight() }}
        backdropClass="bg-scrim"
      >
        <Scroll scrollbar={false} class="grow-0">
          <If when={detailStation()}>{(station) => <StationDetail station={station()} />}</If>
          <View style={{ height: safeArea().bottom + 12 }} />
        </Scroll>
      </Sheet>
      <Toaster bottomInset={tabBarBottom() - safeArea().bottom + TAB_BAR.height + (dockShown() ? DOCK_HEIGHT + 16 : 12) + phoneCardHeight()} />
    </View>
  );
}
