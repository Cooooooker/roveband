// Discover: the world tuner with the station beside it; typing in search swaps it for results from Radio Browser.
import { cleanup, effect, resource, Scroll, signal, Text, View } from "nsh";
import { type Station, STATIONS } from "../../data/stations";
import { favoriteStations } from "../../store/library";
import { searchText } from "../../store/nav";
import { searchStations } from "../../store/radio-browser";
import { Button } from "../../ui/Button";
import { isPhone } from "../../ui/motion";
import { Empty, SectionLine } from "../../ui/Surfaces";
import { CompactReceiver, Receiver } from "../player/Receiver";
import { phoneGlobeSize, screenHeight, useInsets } from "../shell/insets";
import { UpdateBar } from "../shell/UpdateReady";
import { StationList } from "../stations/StationList";
import { TunerPanel } from "../tuner/TunerPanel";
import { t } from "nsh/i18n";
import { searchTextOf } from "../../data/station-text";

/** Local stations that match, then Radio Browser's, without repeats. */
function SearchResults() {
  // The query settles for 350ms before a request: one request per pause in typing.
  const settled = signal(searchText().trim());
  effect(() => {
    const text = searchText().trim();
    const timer = setTimeout(() => settled.set(text), 350);
    cleanup(() => clearTimeout(timer));
  });
  const remote = resource(
    () => (settled().length >= 2 ? settled() : null),
    (text, { signal: abort }) => searchStations(text, abort),
  );
  const local = () => {
    const q = searchText().trim().toLowerCase();
    const seen = new Set<string>();
    return [...STATIONS, ...favoriteStations()].filter(
      (s) => !seen.has(s.id) && (seen.add(s.id), true) && searchTextOf(s).includes(q),
    );
  };
  const all = (): Station[] => {
    const mine = local();
    const ids = new Set(mine.map((s) => s.id));
    return [...mine, ...(remote() ?? []).filter((s) => !ids.has(s.id))];
  };
  const searching = () => remote.state() === "pending" || remote.state() === "refreshing" || settled() !== searchText().trim();
  return (
    <StationList
      stations={all()}
      testID="search-results"
      header={
        <>
          <SectionLine title={t("discover.results")} note={searching() ? t("discover.searching") : t("common.stations", { count: all().length })} />
          <If when={remote.error()}>
            <View class="flex-row items-center gap-2">
              <Text class="flex-1 text-xs text-destructive">{t("rb.unavailable")}</Text>
              <Button label={t("common.retry")} size="sm" variant="outline" onPress={remote.refetch} />
            </View>
          </If>
        </>
      }
      empty={
        <If when={!searching()}>
          <Empty icon="search" title={t("discover.emptyTitle")} hint={t("discover.emptyHint")} />
        </If>
      }
    />
  );
}

export function Discover() {
  const insets = useInsets();
  return (
    <If when={!searchText().trim()} else={<SearchResults />}>
      <Scroll class="flex-1" contentClass={insets.contentClass} scrollbar={false} testID="discover">
        <UpdateBar />
        <If
          when={isPhone}
          else={
            <View class="flex-row items-start gap-6">
              <View class="flex-1">
                <TunerPanel globeSize={400} />
              </View>
              <View style={{ width: 250 }}>
                <Receiver />
              </View>
            </View>
          }
        >
          <View class="gap-3">
            {/* The globe waits for the screen's height: its shaders draw blank after a resize, so it is made at its size. */}
            <If when={screenHeight() > 0}>
              <TunerPanel globeSize={phoneGlobeSize()} />
            </If>
            <CompactReceiver />
          </View>
        </If>
        <View style={{ height: insets.bottom() }} />
      </Scroll>
    </If>
  );
}
