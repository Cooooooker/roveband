// A station in a list: cover, name and place, genre, favorite and play. The row keeps no state of its own.
import { platform, Text, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import type { Station } from "../../data/stations";
import { isFavorite, toggleFavorite } from "../../store/library";
import { openStation } from "../../store/nav";
import { currentStation, isPlaying, playState, playStation } from "../../store/player";
import { IconButton } from "../../ui/Button";
import { isPhone, touch } from "../../ui/motion";
import { LiveMark } from "../../ui/Surfaces";
import { toast } from "../../ui/Toast";
import { liveState, statusLabel } from "../player/parts";
import { StationArt } from "./StationArt";
import { t } from "nsh/i18n";
import { nameOf, placeOf } from "../../data/station-text";

export function favoriteWithToast(station: Station) {
  toast(toggleFavorite(station) ? t("station.added") : t("station.removed"));
}

export function StationRow(props: { station: Station; note?: string; last?: boolean }) {
  const isCurrent = () => currentStation().id === props.station.id;
  const playingHere = () => isCurrent() && isPlaying();
  const saved = () => isFavorite(props.station.id);
  const thumb = isPhone ? 44 : 36;
  return (
    <View
      class={
        isPhone
          ? `flex-row items-center gap-2.5 py-2 ${props.last ? "" : "border-b border-border"}`
          : `flex-row items-center gap-3 rounded-(--radius-lg) px-2 py-1 transition-colors duration-100 ${isCurrent() ? "bg-primary/10" : "hover:bg-hover"}`
      }
      style={{ minHeight: isPhone ? 62 : 52 }}
    >
      <StationArt station={props.station} size={thumb} />
      <BaseButton
        onPress={() => openStation(props.station)}
        accessibilityLabel={t("station.detailsOf", { name: nameOf(props.station) })}
        class="flex-1 justify-center rounded-(--radius-sm) py-1 pr-1 transition-opacity duration-150 active:opacity-70 focus-visible:ring-2 focus-visible:ring-ring"
        style={{ minHeight: touch }}
      >
        <Text class={`line-clamp-1 text-sm font-semibold ${isCurrent() ? "text-primary" : "text-foreground"}`}>
          {nameOf(props.station)}
        </Text>
        {/* The current station says what its stream is doing; the others where they are. */}
        <If
          when={isCurrent() && playState() !== "idle"}
          else={<Text class="line-clamp-1 mt-0.5 text-xs text-muted-foreground">{props.note ?? placeOf(props.station)}</Text>}
        >
          <View class="mt-0.5">
            <LiveMark state={liveState()} label={statusLabel()} testID="row-status" />
          </View>
        </If>
      </BaseButton>
      <If when={platform.desktop}>
        <Text class="line-clamp-1 w-28 text-xs text-muted-foreground">{props.station.genre}</Text>
      </If>
      {/* The row's actions, close together at its end: favorite quiet, play on a tint as the main one. */}
      <View class="flex-row items-center gap-0.5">
        <IconButton
          icon={saved() ? "heart-fill" : "heart"}
          active={saved()}
          tone="muted"
          label={t(saved() ? "station.unfavorite" : "station.favorite", { name: nameOf(props.station) })}
          onPress={() => favoriteWithToast(props.station)}
          extent={isPhone ? 40 : 32}
        />
        <IconButton
          icon={playingHere() ? "pause" : "play"}
          variant="tinted"
          tone={isCurrent() ? "primary" : "default"}
          label={t(playingHere() ? "station.pauseName" : "station.playName", { name: nameOf(props.station) })}
          onPress={() => playStation(props.station)}
          extent={isPhone ? 36 : 30}
        />
      </View>
    </View>
  );
}
