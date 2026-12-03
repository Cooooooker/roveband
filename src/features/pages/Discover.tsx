// Discover: the world tuner with the station beside it; typing in search swaps it for results from Radio Browser.
import { cleanup, effect, resource, Scroll, signal, Text, View } from "nsh";
import { tuningBand } from "../../store/band";
import { nearestStation } from "../../store/location";
import { currentStation, tune } from "../../store/player";
import { useWeather } from "../../store/weather";
import { IconButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { DeskPage } from "../shell/DeskPage";
import { DESK, deskContent } from "../shell/insets";
import { LocalSky } from "../stations/LocalSky";
import { Globe } from "../tuner/Globe";
import { TuningRail } from "../tuner/TuningRail";
import { WeatherSky } from "../tuner/WeatherSky";
import { latLon, useRisingTitle } from "../tuner/TunerPanel";
import { type Station, STATIONS } from "../../data/stations";
import { favoriteStations } from "../../store/library";
import { searchText } from "../../store/nav";
import { searchStations } from "../../store/radio-browser";
import { Button } from "../../ui/Button";
import { isPhone } from "../../ui/motion";
import { Empty, SectionLine } from "../../ui/Surfaces";
import { CompactReceiver, Receiver } from "../player/Receiver";
import { phoneBottom, phoneCardHeight, phoneGlobeSize, screenHeight, setPhoneCardHeight } from "../shell/insets";
import { PhonePage } from "../shell/PhonePage";
import { pickRandom, RandomTuneButton } from "../tuner/RandomTune";
import { UpdateBar } from "../shell/UpdateReady";
import { StationList } from "../stations/StationList";
import { t } from "nsh/i18n";
import { placeOf, searchTextOf } from "../../data/station-text";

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

/** The desktop's Discover: the tuned city over its sky, the globe as large as the window allows, the rail under it and
 * the station's card beside it. */
/** The station card's width beside the globe. */
const CARD = 280;

function DeskDiscover() {
  const station = () => currentStation();
  const weather = useWeather(station);
  const temperature = () => {
    const w = weather();
    return w ? `${Math.round(w.temperature)}°` : null;
  };
  const title = useRisingTitle(() => station().city);
  const region = signal({ width: 0, height: 0 });
  // The globe starts under the header as it laid out, so its rim never runs through the place line.
  const headerBottom = signal(DESK.header + 120);
  // The sphere fills the region's shorter side, past its halo (Globe adds 16 on each side).
  const globeSize = () => Math.max(240, Math.floor(Math.min(region().width, region().height)) - 32);
  return (
    <View class="flex-1" testID="discover">
      {/* The sky stays over the globe's column: its pixels are its cost, and glass over a moving shader redraws with it.
          It fades out before the station's card. */}
      <WeatherSky
        station={station()}
        style={{ right: deskContent.end + CARD + 16, bottom: deskContent.bottom, maskImage: "linear-gradient(90deg, #000 0%, #000 82%, transparent 100%)" }}
      />
      <DeskPage
        eyebrow={`${t("tuner.title")} · ${latLon(station())}`}
        title={station().city}
        titleSize="display"
        titleStyle={title.style}
        lead={
          <If when={nearestStation()?.id === station().id}>
            <View accessibilityLabel={t("tuner.nearest")} testID="nearest-mark">
              <Icon name="locate" size={36} tone="primary" />
            </View>
          </If>
        }
        below={
          <View class="flex-row flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <Text class="text-xs text-muted-foreground">{placeOf(station())}</Text>
            <LocalSky station={station()} separated testID="local-sky" />
          </View>
        }
        actions={<IconButton icon="shuffle" label={t("shuffle.button")} variant="glass" size="sm" extent={32} onPress={pickRandom} testID="random-play" />}
        search
        headerOver
        headerClear={CARD + 16}
        onHeaderBottom={(y) => headerBottom.set(y)}
      >
        <View class="flex-1 flex-row gap-4">
          <View class="flex-1" style={{ paddingTop: headerBottom() + 8 }}>
            <View class="flex-1 items-center justify-center" onLayout={({ bounds }) => region.set({ width: bounds.size.width, height: bounds.size.height })}>
              <If when={region().height > 0}>
                <Globe band={tuningBand()} current={station()} onTune={tune} maxSize={globeSize()} palette="atlas" note={temperature()} testID="globe" />
              </If>
            </View>
            <TuningRail band={tuningBand()} current={station()} onTune={tune} tone="app" />
          </View>
          <View class="gap-3" style={{ width: CARD, paddingTop: DESK.header }}>
            <Receiver />
            <UpdateBar />
          </View>
        </View>
      </DeskPage>
    </View>
  );
}

/** Where the phone's weather sky ends: above the station's card at rest, so the card's glass never sits on it. */
const PHONE_CARD = 140;

/** The phone's Discover: the city as the page's title, the globe as wide as the screen, the rail, and the station's
 * card at the foot. */
function PhoneDiscover() {
  const station = () => currentStation();
  const weather = useWeather(station);
  const temperature = () => {
    const w = weather();
    return w ? `${Math.round(w.temperature)}°` : null;
  };
  const title = useRisingTitle(() => station().city);
  const searching = () => !!searchText().trim();
  return (
    <View class="flex-1" testID="discover">
      <If when={!searching()}>
        <WeatherSky station={station()} style={{ bottom: phoneBottom() + PHONE_CARD }} />
      </If>
      <PhonePage
        eyebrow={`${t("tuner.title")} · ${latLon(station())}`}
        title={station().city}
        titleSize="display"
        titleStyle={title.style}
        lead={
          <If when={nearestStation()?.id === station().id}>
            <View accessibilityLabel={t("tuner.nearest")} testID="nearest-mark">
              <Icon name="locate" size={30} tone="primary" />
            </View>
          </If>
        }
        below={
          <View class="flex-row flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <Text class="text-xs text-muted-foreground">{placeOf(station())}</Text>
            <LocalSky station={station()} separated testID="local-sky" />
          </View>
        }
        actions={<RandomTuneButton framed={false} />}
        search
      >
        <If when={!searching()} else={<SearchResults />}>
          {/* It scrolls when an update bar or a short screen leaves the globe and the rail no room above the card: the
              globe keeps its size, as its shaders draw blank after a resize. */}
          <Scroll class="flex-1" scrollbar={false} contentClass="px-4">
            <UpdateBar />
            <If when={screenHeight() > 0}>
              <Globe band={tuningBand()} current={station()} onTune={tune} maxSize={phoneGlobeSize()} palette="atlas" note={temperature()} testID="globe" />
            </If>
            <TuningRail band={tuningBand()} current={station()} onTune={tune} tone="app" />
            <View style={{ height: phoneBottom() + phoneCardHeight() + 8 }} />
          </Scroll>
        </If>
      </PhonePage>
      <If when={!searching()}>
        <View class="absolute" style={{ left: 12, right: 12, bottom: phoneBottom() }} onLayout={({ bounds }) => setPhoneCardHeight(bounds.size.height)}>
          <CompactReceiver />
        </View>
      </If>
    </View>
  );
}

export function Discover() {
  if (isPhone) return <PhoneDiscover />;
  return (
    <If when={!searchText().trim()} else={<DeskPage title={t("discover.results")} search><SearchResults /></DeskPage>}>
      <DeskDiscover />
    </If>
  );
}
