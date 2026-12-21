// World: stations by country, a page each. Choose a country on the time band or swipe between them; the band follows.
// Each page lists the band's own stations first, then the country's most listened from Radio Browser.
import { reduceMotion, resource, Scroll, type ScrollRef, signal, Text, View } from "nsh";
import { STATIONS } from "../../data/stations";
import { searchText, sectionTitle } from "../../store/nav";
import { currentStation } from "../../store/player";
import { isPhone } from "../../ui/motion";
import { DeskPage } from "../shell/DeskPage";
import { PhonePage } from "../shell/PhonePage";
import { TimeBand } from "./TimeBand";
import { stationsOfCountry } from "../../store/radio-browser";
import { Button } from "../../ui/Button";
import { Empty, SectionLine } from "../../ui/Surfaces";
import { StationList } from "../stations/StationList";
import { t, type TranslationKey } from "nsh/i18n";
import { searchTextOf } from "../../data/station-text";

const ALL = "ALL";

// China first, then the rest of the band west to east, then a few more to explore.
const CODES = [...new Set(["CN", "HK", ...[...STATIONS].sort((a, b) => a.lon - b.lon).map((s) => s.countryCode), "KR", "BR", "CA", "ES", "IT"])];
const PAGES = [ALL, ...CODES];

export function World() {
  if (isPhone) {
    return (
      <PhonePage eyebrow={t("world.browse")} title={sectionTitle("world")} search>
        <WorldBand span={PHONE_BAND} />
      </PhonePage>
    );
  }
  return (
    <DeskPage eyebrow={t("world.browse")} title={sectionTitle("world")} search>
      <WorldBand />
    </DeskPage>
  );
}

/** The phone's band: about three screens of longitudes, so countries a few degrees apart keep their own marks. */
const PHONE_BAND = 1080;

/** The time band to choose a country and its stations under it; a sideways swipe on the list pages between countries.
 * `span`: the band scrolls (phones). */
function WorldBand(props: { span?: number }) {
  const index = signal(0);
  const width = signal(0);
  let pager: ScrollRef | undefined;
  const select = (code: string) => {
    const i = Math.max(0, PAGES.indexOf(code));
    index.set(i);
    pager?.scrollTo({ x: i * width(), animated: !reduceMotion() });
  };
  return (
    <View class={`flex-1 ${isPhone ? "gap-3 px-4" : "gap-4"}`}>
      <TimeBand codes={CODES} all={ALL} value={PAGES[index()]} onChange={select} span={props.span} home={currentStation().lon} />
      <View class="flex-1" onLayout={({ bounds }) => width.set(bounds.size.width)}>
        <Scroll
          ref={(ref) => (pager = ref)}
          horizontal
          pagingEnabled
          scrollbar={false}
          class="flex-1"
          onScrollEnd={({ offset }) => {
            if (width() > 0) index.set(Math.min(PAGES.length - 1, Math.max(0, Math.round(offset.x / width()))));
          }}
        >
          <Each of={PAGES} key={(code) => code}>
            {(code, i) => (
              <View class="self-stretch" style={{ width: width() }}>
                {/* The page in view and its neighbors are made; the rest wait, so a swipe never starts twenty requests. */}
                <If when={Math.abs(i() - index()) <= 1}>
                  <CountryPage code={code()} onAll={() => select(ALL)} />
                </If>
              </View>
            )}
          </Each>
        </Scroll>
      </View>
    </View>
  );
}

/** `onAll`: back to every country's stations, the visible way besides pressing the country's mark again. */
function CountryPage(props: { code: string; onAll: () => void }) {
  const remote = resource(
    () => (props.code === ALL ? null : props.code),
    (code, { signal: abort }) => stationsOfCountry(code, abort),
  );
  const matches = (text: string) => {
    const q = searchText().trim().toLowerCase();
    return !q || text.toLowerCase().includes(q);
  };
  const stations = () => {
    const local = STATIONS.filter((s) => (props.code === ALL || s.countryCode === props.code) && matches(searchTextOf(s)));
    if (props.code === ALL) return local;
    const ids = new Set(local.map((s) => s.id));
    return [...local, ...(remote() ?? []).filter((s) => !ids.has(s.id) && matches(searchTextOf(s)))];
  };
  const title = () => (props.code === ALL ? t("world.titleAll") : t("world.titleCountry", { country: t(`country.${props.code}` as TranslationKey) }));
  const note = () => (remote.state() === "pending" ? t("world.loading") : t("common.stations", { count: stations().length }));
  return (
    <StationList
      stations={stations()}
      testID={props.code === ALL ? "world" : `world-${props.code}`}
      header={
        <>
          <View class="flex-row items-center gap-2">
            <View class="flex-1">
              <SectionLine title={title()} note={note()} />
            </View>
            <If when={props.code !== ALL}>
              <Button label={t("world.all")} size="sm" variant="ghost" onPress={props.onAll} testID="world-all" />
            </If>
          </View>
          <If when={remote.error()}>
            <View class="flex-row items-center gap-2">
              <Text class="flex-1 text-xs text-destructive">{t("rb.unavailable")}</Text>
              <Button label={t("common.retry")} size="sm" variant="outline" onPress={remote.refetch} />
            </View>
          </If>
        </>
      }
      empty={
        <If when={remote.state() !== "pending"}>
          <Empty icon="globe" title={t("world.emptyTitle")} hint={t("world.emptyHint")} />
        </If>
      }
    />
  );
}
