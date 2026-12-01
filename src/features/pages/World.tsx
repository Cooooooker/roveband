// World: stations by country. The band's own stations first, then the country's most listened from Radio Browser.
import { resource, signal, Text, View } from "nsh";
import { STATIONS } from "../../data/stations";
import { searchText } from "../../store/nav";
import { stationsOfCountry } from "../../store/radio-browser";
import { Button } from "../../ui/Button";
import { Chips } from "../../ui/Controls";
import { Caption, Empty, SectionLine } from "../../ui/Surfaces";
import { StationList } from "../stations/StationList";
import { t } from "nsh/i18n";
import { placeOf } from "../../data/station-text";

const ALL = "ALL";

/** Countries of the band, in the order the band meets them west to east, then a few more to explore. */
// China first, then the rest of the band west to east.
const CODES = [...new Set(["CN", "HK", ...[...STATIONS].sort((a, b) => a.lon - b.lon).map((s) => s.countryCode), "KR", "BR", "CA", "ES", "IT"])];
const countries = () => [{ value: ALL, title: t("world.all") }, ...CODES.map((code) => ({ value: code, title: t(`country.${code}`) }))];

export function World() {
  const country = signal(ALL);
  const remote = resource(
    () => (country() === ALL ? null : country()),
    (code, { signal: abort }) => stationsOfCountry(code, abort),
  );
  const matches = (text: string) => {
    const q = searchText().trim().toLowerCase();
    return !q || text.toLowerCase().includes(q);
  };
  const stations = () => {
    const local = STATIONS.filter((s) => (country() === ALL || s.countryCode === country()) && matches(`${s.name} ${placeOf(s)} ${s.genre}`));
    if (country() === ALL) return local;
    const ids = new Set(local.map((s) => s.id));
    return [...local, ...(remote() ?? []).filter((s) => !ids.has(s.id) && matches(`${s.name} ${placeOf(s)} ${s.genre}`))];
  };
  const title = () => (country() === ALL ? t("world.titleAll") : t("world.titleCountry", { country: t(`country.${country()}`) }));
  const note = () => {
    if (remote.state() === "pending") return t("world.loading");
    return t("common.stations", { count: stations().length });
  };
  return (
    <StationList
      stations={stations()}
      testID="world"
      header={
        <>
          <Caption>{t("world.browse")}</Caption>
          <Chips value={country()} items={countries()} onChange={(v) => country.set(v)} label={t("world.countryLabel")} />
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
