// Favorites and History: what the listener kept and what they listened to, both on this device.
import { AlertDialog } from "nsh/base";
import { clearHistory, favoriteStations, historyEntries, type HistoryEntry } from "../../store/library";
import { go, searchText } from "../../store/nav";
import { Button } from "../../ui/Button";
import { Empty, SectionLine } from "../../ui/Surfaces";
import { StationList } from "../stations/StationList";
import type { Station } from "../../data/stations";
import { Scroll, Text, View } from "nsh";
import { Glass } from "../../ui/Glass";
import { isPhone } from "../../ui/motion";
import { DeskPage } from "../shell/DeskPage";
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
    <Empty
      icon="heart"
      title={searchText() ? t("favorites.noMatch") : t("favorites.empty")}
      hint={t("favorites.emptyHint")}
      action={<Button label={t("favorites.goTune")} icon="tune" variant="outline" size="sm" onPress={() => go("discover")} />}
    />
  );
  if (!isPhone) {
    return (
      <DeskPage eyebrow={t("common.stations", { count: list().length })} title={t("nav.favorites")} search>
        <SkyWindows stations={list()} empty={<Glass class="items-center justify-center py-6">{empty()}</Glass>} testID="favorites" />
      </DeskPage>
    );
  }
  return (
    <StationList
      stations={list()}
      testID="favorites"
      header={<SectionLine title={t("favorites.title")} note={t("common.stations", { count: list().length })} />}
      empty={
        <Empty
          icon="heart"
          title={searchText() ? t("favorites.noMatch") : t("favorites.empty")}
          hint={t("favorites.emptyHint")}
          action={<Button label={t("favorites.goTune")} icon="tune" variant="outline" size="sm" onPress={() => go("discover")} />}
        />
      }
    />
  );
}

function ago(at: number): string {
  const minutes = Math.round((Date.now() - at) / 60000);
  if (minutes < 1) return t("time.justNow");
  if (minutes < 60) return t("time.minutesAgo", { count: minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return t("time.hoursAgo", { count: hours });
  return t("time.daysAgo", { count: Math.round(hours / 24) });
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

/** The desktop's History: the star chart of where the listening went, and the listens by day beside it. */
function DeskHistory(props: { confirmClear: () => void }) {
  const entries = () => historyEntries().filter((e) => matches(e.station));
  const groups = () => {
    const out: { day: string; items: HistoryEntry[] }[] = [];
    for (const e of entries()) {
      const day = dayOf(e.at);
      if (out[out.length - 1]?.day !== day) out.push({ day, items: [] });
      out[out.length - 1].items.push(e);
    }
    return out;
  };
  const stations = () => new Set(historyEntries().map((e) => e.station.id)).size;
  return (
    <DeskPage
      eyebrow={t("common.stations", { count: stations() })}
      title={t("nav.history")}
      actions={
        <If when={historyEntries().length}>
          <Button label={`${t("common.clear")}…`} size="sm" variant="glass" onPress={props.confirmClear} />
        </If>
      }
      search
    >
      <If
        when={entries().length}
        else={
          <Glass class="flex-1 items-center justify-center">
            <Empty icon="history" title={t("history.emptyTitle")} hint={t("history.emptyHint")} />
          </Glass>
        }
      >
        <View class="flex-1 flex-row gap-4">
          <Glass class="flex-1 p-2">
            <StarChart listens={[...historyEntries()].reverse().map((e) => e.station)} testID="star-chart" />
          </Glass>
          <Glass class="overflow-hidden" style={{ width: "40%", minWidth: 340, maxWidth: 440 }}>
            <Scroll class="flex-1" scrollbar={false} contentClass="px-2 pb-2" testID="history">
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
            </Scroll>
          </Glass>
        </View>
      </If>
    </DeskPage>
  );
}

export function History() {
  const entries = () => historyEntries().filter((e) => matches(e.station));
  const when = () => new Map(entries().map((e) => [e.station.id, e.at]));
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
  if (!isPhone) return <DeskHistory confirmClear={confirmClear} />;
  return (
    <StationList
      stations={entries().map((e) => e.station)}
      note={(s) => `${placeOf(s)} · ${ago(when().get(s.id) ?? Date.now())}`}
      testID="history"
      header={
        <View class="flex-row items-center justify-between gap-2">
          <View class="flex-1">
            <SectionLine title={t("history.recent")} note={t("common.stations", { count: entries().length })} />
          </View>
          <If when={historyEntries().length}>
            <Button label={t("common.clear")} size="sm" variant="ghost" onPress={confirmClear} />
          </If>
        </View>
      }
      empty={<Empty icon="history" title={t("history.emptyTitle")} hint={t("history.emptyHint")} />}
    />
  );
}
