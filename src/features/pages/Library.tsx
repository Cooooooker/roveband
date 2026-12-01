// Favorites and History: what the listener kept and what they listened to, both on this device.
import { AlertDialog } from "nsh/base";
import { clearHistory, favoriteStations, historyEntries } from "../../store/library";
import { go, searchText } from "../../store/nav";
import { Button } from "../../ui/Button";
import { Empty, SectionLine } from "../../ui/Surfaces";
import { StationList } from "../stations/StationList";
import type { Station } from "../../data/stations";
import { View } from "nsh";
import { t } from "nsh/i18n";
import { placeOf } from "../../data/station-text";

const matches = (s: Station) => {
  const q = searchText().trim().toLowerCase();
  return !q || `${s.name} ${placeOf(s)} ${s.genre}`.toLowerCase().includes(q);
};

export function Favorites() {
  const list = () => favoriteStations().filter(matches);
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
