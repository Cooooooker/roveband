// Favorites and History: what the listener kept and what they listened to, both on this device.
import { AlertDialog } from "nsh/base";
import { clearHistory, favoriteStations, historyEntries, type HistoryEntry } from "../../store/library";
import { go, searchText } from "../../store/nav";
import { Button } from "../../ui/Button";
import { Empty } from "../../ui/Surfaces";
import type { Station } from "../../data/stations";
import { Scroll, Text, View } from "nsh";
import { Glass } from "../../ui/Glass";
import { isPhone } from "../../ui/motion";
import { DeskPage } from "../shell/DeskPage";
import { phoneBottom } from "../shell/insets";
import { PhonePage } from "../shell/PhonePage";
import { StationRow } from "../stations/StationRow";
import { SkyWindows } from "./SkyWindows";
import { StarChart } from "./StarChart";
import { t } from "nsh/i18n";
import { placeOf, searchTextOf } from "../../data/station-text";

const matches = (s: Station) => {
  const q = searchText().trim().toLowerCase();
  return !q || searchTextOf(s).includes(q);
};

export function Favorites() {
  const list = () => favoriteStations().filter(matches);
  const empty = () => (
    <Glass class="items-center justify-center py-6">
      <Empty
        icon="heart"
        title={searchText() ? t("favorites.noMatch") : t("favorites.empty")}
        hint={t("favorites.emptyHint")}
        action={<Button label={t("favorites.goTune")} icon="tune" variant="outline" size="sm" onPress={() => go("discover")} />}
      />
    </Glass>
  );
  const windows = <SkyWindows stations={list()} empty={empty()} bottom={isPhone ? phoneBottom() : 0} testID="favorites" />;
  const eyebrow = () => t("common.stations", { count: list().length });
  return (
    <If when={isPhone} else={<DeskPage eyebrow={eyebrow()} title={t("nav.favorites")} search>{windows}</DeskPage>}>
      <PhonePage eyebrow={eyebrow()} title={t("nav.favorites")} search>
        <View class="flex-1 px-4">{windows}</View>
      </PhonePage>
    </If>
  );
}

/** "Today", "Yesterday" or the date, for history's groups. */
function dayOf(at: number): string {
  const day = new Date(at);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (at >= start.getTime()) return t("time.today");
  if (at >= start.getTime() - 864e5) return t("time.yesterday");
  return t("time.date", { month: day.getMonth() + 1, day: day.getDate() });
}

const clock = (at: number) => {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/** The listens grouped by day, newest first. */
function HistoryDays(props: { entries: readonly HistoryEntry[] }) {
  const groups = () => {
    const out: { day: string; items: HistoryEntry[] }[] = [];
    for (const e of props.entries) {
      const day = dayOf(e.at);
      if (out[out.length - 1]?.day !== day) out.push({ day, items: [] });
      out[out.length - 1].items.push(e);
    }
    return out;
  };
  return (
    <Each of={groups()} key={(g) => g.day}>
      {(g) => (
        <View>
          <Text role="header" class="px-2 pb-1 pt-4 text-xs font-semibold text-muted-foreground">
            {g().day}
          </Text>
          <Each of={g().items} key={(e) => `${e.station.id}:${e.at}`}>
            {(e) => <StationRow station={e().station} note={`${clock(e().at)} · ${placeOf(e().station)}`} />}
          </Each>
        </View>
      )}
    </Each>
  );
}

/** History: the star chart of where the listening went beside (desktop) or above (phone) the listens by day. */
export function History() {
  const entries = () => historyEntries().filter((e) => matches(e.station));
  const stations = () => new Set(historyEntries().map((e) => e.station.id)).size;
  const confirmClear = async () => {
    const { action } = await AlertDialog.show({
      title: t("history.clearTitle"),
      description: t("history.clearBody"),
      actions: [
        { id: "cancel", label: t("common.cancel"), role: "cancel" },
        { id: "clear", label: t("common.clear"), role: "destructive" },
      ],
    });
    if (action === "clear") clearHistory();
  };
  const chart = () => <StarChart listens={[...historyEntries()].reverse().map((e) => e.station)} testID="star-chart" />;
  const clear = (
    <If when={historyEntries().length}>
      <Button label={`${t("common.clear")}…`} size="sm" variant="glass" onPress={confirmClear} />
    </If>
  );
  const empty = (
    <Glass class="items-center justify-center py-6">
      <Empty icon="history" title={t("history.emptyTitle")} hint={t("history.emptyHint")} />
    </Glass>
  );
  if (isPhone) {
    return (
      <PhonePage eyebrow={t("common.stations", { count: stations() })} title={t("nav.history")} actions={clear} search>
        <If when={entries().length} else={<View class="px-4">{empty}</View>}>
          <Scroll class="flex-1" scrollbar={false} contentClass="gap-3 px-4" testID="history">
            <Glass class="aspect-square p-1">{chart()}</Glass>
            <Glass class="px-2 pb-2">
              <HistoryDays entries={entries()} />
            </Glass>
            <View style={{ height: phoneBottom() }} />
          </Scroll>
        </If>
      </PhonePage>
    );
  }
  return (
    <DeskPage eyebrow={t("common.stations", { count: stations() })} title={t("nav.history")} actions={clear} search>
      <If when={entries().length} else={<View class="flex-1">{empty}</View>}>
        <View class="flex-1 flex-row gap-4">
          <Glass class="flex-1 p-2">{chart()}</Glass>
          <Glass class="overflow-hidden" style={{ width: "40%", minWidth: 340, maxWidth: 440 }}>
            <Scroll class="flex-1" scrollbar={false} contentClass="px-2 pb-2" testID="history">
              <HistoryDays entries={entries()} />
            </Scroll>
          </Glass>
        </View>
      </If>
    </DeskPage>
  );
}
