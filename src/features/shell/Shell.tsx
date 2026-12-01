// The two shells: the desktop's window with its collapsible icon sidebar, and the phone's page under a floating
// glass tab bar. Both show the same sections.
import {
  createAnimatedValue,
  createMotion,
  effect,
  Image,
  appInfo,
  LayoutAnimation,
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
import { titleBar } from "nsh/desktop";
import { BackHandler } from "nsh/mobile";
import iconImage from "../../../assets/icon/icon.png";
import { isSidebarExpanded, toggleSidebar } from "../../store/library";
import {
  closeStation,
  currentSection,
  detailStation,
  go,
  isPlayerSheetOpen,
  sectionTitle,
  type Section,
  searchText,
  setPlayerSheetOpen,
  setSearchText,
} from "../../store/nav";
import { StationDetail } from "../stations/StationDetail";
import { isScrolling } from "../../store/scrolling";

/** The folded mini player's side. */
const DISC = 56;
import { runningCode } from "../../store/updates";
import { Button, IconButton } from "../../ui/Button";
import { SearchField } from "../../ui/Controls";
import { Icon, type IconName } from "../../ui/Icon";
import { duration, easing, isPhone, touch } from "../../ui/motion";
import { Toaster } from "../../ui/Toast";
import { Dock } from "../player/Dock";
import { PlayerView } from "../player/PlayerView";
import { Discover } from "../pages/Discover";
import { Favorites, History } from "../pages/Library";
import { Settings } from "../pages/Settings";
import { World } from "../pages/World";
import { DOCK_HEIGHT, dockShown, setScreenHeight, sheetMaxHeight, TAB_BAR, tabBarBottom } from "./insets";
import { t } from "nsh/i18n";

const NAV: { section: Section; icon: IconName }[] = [
  { section: "discover", icon: "tune" },
  { section: "world", icon: "globe" },
  { section: "favorites", icon: "heart" },
  { section: "history", icon: "history" },
  { section: "settings", icon: "settings" },
];

const searchable = () => ["discover", "world", "favorites", "history"].includes(currentSection());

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
            return (
              <Scroll class="flex-1" contentClass="px-7" scrollbar={false}>
                <PlayerView />
              </Scroll>
            );
        }
      })()}
    </View>
  );
}

/** Phone header: the title with a search glyph; the search field opens across the whole row. */
function PhoneHeader() {
  const open = signal(false);
  const reveal = createMotion();
  const show = () => {
    open.set(true);
    if (reduceMotion()) return;
    reveal.opacity.set(0);
    reveal.translateX.set(16);
    reveal.opacity.timing(1, { duration: duration.base, easing: easing.enter });
    reveal.translateX.timing(0, { duration: duration.base, easing: easing.enter });
  };
  const close = () => {
    setSearchText("");
    open.set(false);
  };
  effect(() => {
    currentSection();
    untracked(() => open.set(false));
  });
  return (
    <View class="flex-row items-center gap-2 px-4 pb-2 pt-1" style={{ minHeight: touch + 8 }}>
      <If
        when={searchable() && (open() || !!searchText())}
        else={
          <>
            <Text role="header" class="flex-1 text-[22px] font-semibold tracking-tight text-foreground">
              {sectionTitle(currentSection())}
            </Text>
            <If when={searchable()}>
              <IconButton icon="search" label={t("search.open")} tone="muted" onPress={show} testID="search-open" />
            </If>
          </>
        }
      >
        <View class="flex-1 flex-row items-center gap-2" style={reveal.style}>
          <View class="flex-1">
            <SearchField value={searchText()} onChange={setSearchText} placeholder={t("search.placeholder")} autoFocus testID="search" />
          </View>
          <Button label={t("common.cancel")} variant="ghost" size="sm" onPress={close} />
        </View>
      </If>
    </View>
  );
}

/** The page's title and, where it applies, the search field. */
function Header() {
  if (isPhone) return <PhoneHeader />;
  return (
    <View class="flex-row items-center justify-between gap-3 px-7 pb-3 pt-3">
      <View class="flex-row items-center gap-1">
        <If when={currentSection() === "player"}>
          <IconButton icon="chevron-left" label={t("shell.backToDiscover")} size="sm" extent={30} onPress={() => go("discover")} />
        </If>
        <Text role="header" class="text-xl font-semibold tracking-tight text-foreground">
          {sectionTitle(currentSection())}
        </Text>
      </View>
      <If when={searchable()}>
        <View style={{ width: 220 }}>
          <SearchField value={searchText()} onChange={setSearchText} placeholder={t("search.placeholderShort")} testID="search" />
        </View>
      </If>
    </View>
  );
}

const versionLabel = () => {
  const code = runningCode();
  return code ? `v${code.version} · OTA` : t("shell.builtIn", { version: appInfo().version ?? "1.0.0" });
};

/** The desktop sidebar: 68pt of icons, or 155pt with names; one selection slides to the current section. */
function Sidebar() {
  const expanded = () => isSidebarExpanded();
  const offsets: Partial<Record<Section, number>> = {};
  const highlight = createAnimatedValue(0);
  const place = (instant: boolean) => {
    const y = offsets[currentSection()];
    if (y === undefined) return;
    if (instant || reduceMotion()) highlight.set(y);
    else highlight.timing(y, { duration: duration.base, easing: easing.move });
  };
  effect(() => {
    currentSection();
    untracked(() => place(false));
  });
  const item = (entry: { section: Section; icon: IconName }) => (
    <BaseButton
      onPress={() => go(entry.section)}
      accessibilityLabel={sectionTitle(entry.section)}
      selected={currentSection() === entry.section}
      onLayout={({ bounds }) => {
        offsets[entry.section] = bounds.origin.y;
        if (entry.section === currentSection()) place(true);
      }}
      class={`h-[46px] flex-row items-center gap-2.5 rounded-(--radius-sm) hover:bg-hover active:scale-[0.97] transition-transform duration-150 focus-visible:ring-2 focus-visible:ring-ring ${expanded() ? "px-3" : "justify-center"}`}
    >
      <Icon name={entry.icon} size="lg" tone={currentSection() === entry.section ? "primary" : "muted"} />
      <If when={expanded()}>
        <Text class={`text-sm ${currentSection() === entry.section ? "font-semibold text-foreground" : "text-muted-foreground"}`}>{sectionTitle(entry.section)}</Text>
      </If>
    </BaseButton>
  );
  return (
    <View
      class="border-r border-sidebar-border bg-sidebar px-2.5 pb-3"
      style={{ width: expanded() ? 155 : 68, paddingTop: 8 }}
      role="navigation"
    >
      <View class={`mb-4 flex-row items-center gap-2 ${expanded() ? "px-1.5" : "justify-center"}`}>
        <Image src={iconImage} style={{ width: 30, height: 30, borderRadius: 7 }} accessibilityElementsHidden />
        <If when={expanded()}>
          <Text class="text-base font-bold tracking-tight text-foreground">Roveband</Text>
        </If>
      </View>
      <View class="flex-1">
        <View class="absolute inset-x-0 h-[46px] rounded-(--radius-sm) bg-raised-2" style={{ transform: [{ translateY: highlight }] }} />
        <View class="flex-1 gap-1">
          {item(NAV[0])}
          {item(NAV[1])}
          <View class="mx-auto my-3 h-px w-7 bg-border" />
          {item(NAV[2])}
          {item(NAV[3])}
          <View class="flex-1" />
          {item(NAV[4])}
        </View>
      </View>
      <If when={expanded()}>
        <Text class="px-2 pt-2 font-mono text-[11px] text-muted-foreground">{versionLabel()}</Text>
      </If>
    </View>
  );
}

export function DesktopShell() {
  const bar = () => titleBar();
  return (
    <View class="flex-1 bg-background">
      <View
        desktop={{ windowDrag: true }}
        class="flex-row items-center gap-3 border-b border-border bg-sidebar pr-4"
        style={{ height: bar().height || 46, paddingLeft: (bar().left || 0) + 12 }}
      >
        <IconButton
          icon="sidebar"
          label={isSidebarExpanded() ? t("shell.collapseSidebar") : t("shell.expandSidebar")}
          size="sm"
          extent={30}
          tone="muted"
          onPress={() => {
            LayoutAnimation.configureNext(LayoutAnimation.create(reduceMotion() ? 0 : duration.base, "easeInEaseOut"));
            toggleSidebar();
          }}
          testID="sidebar-toggle"
        />
        <Text class="text-[13px] font-semibold text-foreground">Roveband</Text>
        <View class="flex-1" />
        <Text class="font-mono text-xs text-muted-foreground">{`NSH · ${platform.os === "macos" ? "macOS" : platform.os}`}</Text>
      </View>
      <View class="flex-1 flex-row">
        <Sidebar />
        <View class="flex-1">
          <Header />
          <Pages />
          <If when={dockShown()}>
            <View class="border-t border-border bg-sidebar px-5 py-2.5">
              <Dock />
            </View>
          </If>
        </View>
      </View>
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
      <Toaster bottomInset={dockShown() ? 84 : 20} />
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
  // The mini player rests as a disc out of the way; a tap on it opens the full row, which folds again as soon as a
  // page scrolls or the section changes.
  const folded = signal(true);
  const setFolded = (fold: boolean) => {
    if (fold === folded()) return;
    LayoutAnimation.configureNext(LayoutAnimation.create(reduceMotion() ? 0 : duration.slow, "easeInEaseOut"));
    folded.set(fold);
  };
  effect(() => {
    if (isScrolling()) untracked(() => setFolded(true));
  });
  effect(() => {
    currentSection();
    untracked(() => setFolded(true));
  });
  return (
    <View class="flex-1 bg-background" style={{ paddingTop: safeArea().top }} onLayout={({ bounds }) => setScreenHeight(bounds.size.height)}>
      <Header />
      <Pages />
      <If when={dockShown()}>
        <View
          class={`absolute justify-center overflow-hidden border border-glass-edge ${folded() ? "" : "px-2.5"}`}
          style={{
            // Folded it keeps its right edge and shrinks to a disc; the frame's change is animated natively.
            left: folded() ? undefined : TAB_BAR.side,
            right: TAB_BAR.side,
            width: folded() ? DISC : undefined,
            bottom: tabBarBottom() + TAB_BAR.height + 8,
            height: folded() ? DISC : DOCK_HEIGHT,
            borderRadius: folded() ? DISC / 2 : 18,
            borderCurve: "continuous",
            glassEffect: "regular",
            backdropFilter: "blur(22px)",
            backgroundColor: platform.os === "ios" ? undefined : String(token("glass")),
          }}
        >
          <Dock folded={folded()} onExpand={() => setFolded(false)} />
        </View>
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
      <Toaster bottomInset={tabBarBottom() - safeArea().bottom + TAB_BAR.height + (dockShown() ? DOCK_HEIGHT + 16 : 12)} />
    </View>
  );
}
