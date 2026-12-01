// World: stations by country, a page each. Swipe between countries or pick one above; the pills follow the pages.
// Each page lists the band's own stations first, then the country's most listened from Radio Browser.
import { reduceMotion, resource, Scroll, type ScrollRef, signal, Text, View } from "nsh";
import { STATIONS } from "../../data/stations";
import { searchText } from "../../store/nav";
import { stationsOfCountry } from "../../store/radio-browser";
import { Button } from "../../ui/Button";
import { Chips } from "../../ui/Controls";
import { Caption, Empty, SectionLine } from "../../ui/Surfaces";
import { useInsets } from "../shell/insets";
import { StationList } from "../stations/StationList";
import { t } from "nsh/i18n";
import { placeOf } from "../../data/station-text";

const ALL = "ALL";

// China first, then the rest of the band west to east, then a few more to explore.
const CODES = [...new Set(["CN", "HK", ...[...STATIONS].sort((a, b) => a.lon - b.lon).map((s) => s.countryCode), "KR", "BR", "CA", "ES", "IT"])];
const PAGES = [ALL, ...CODES];
const countries = () => [{ value: ALL, title: t("world.all") }, ...CODES.map((code) => ({ value: code, title: t(`country.${code}`) }))];

export function World() {
  const insets = useInsets();
  const index = signal(0);
  const width = signal(0);
  let pager: ScrollRef | undefined;
  const select = (code: string) => {
    const i = Math.max(0, PAGES.indexOf(code));
    index.set(i);
    pager?.scrollTo({ x: i * width(), animated: !reduceMotion() });
  };
  return (
    <View class="flex-1" onLayout={({ bounds }) => width.set(bounds.size.width)}>
      <View class={`gap-3 pb-2 ${insets.contentClass}`}>
        <Caption>{t("world.browse")}</Caption>
        <Chips value={PAGES[index()]} items={countries()} onChange={select} label={t("world.countryLabel")} />
      </View>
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
                <CountryPage code={code()} />
              </If>
            </View>
          )}
        </Each>
      </Scroll>
    </View>
  );
}

function CountryPage(props: { code: string }) {
  const remote = resource(
    () => (props.code === ALL ? null : props.code),
    (code, { signal: abort }) => stationsOfCountry(code, abort),
  );
  const matches = (text: string) => {
    const q = searchText().trim().toLowerCase();
    return !q || text.toLowerCase().includes(q);
  };
  const stations = () => {
    const local = STATIONS.filter((s) => (props.code === ALL || s.countryCode === props.code) && matches(`${s.name} ${placeOf(s)} ${s.genre}`));
    if (props.code === ALL) return local;
    const ids = new Set(local.map((s) => s.id));
    return [...local, ...(remote() ?? []).filter((s) => !ids.has(s.id) && matches(`${s.name} ${placeOf(s)} ${s.genre}`))];
  };
  const title = () => (props.code === ALL ? t("world.titleAll") : t("world.titleCountry", { country: t(`country.${props.code}`) }));
  const note = () => (remote.state() === "pending" ? t("world.loading") : t("common.stations", { count: stations().length }));
  return (
    <StationList
      stations={stations()}
      testID={props.code === ALL ? "world" : `world-${props.code}`}
      header={
        <>
          <SectionLine title={title()} note={note()} />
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
