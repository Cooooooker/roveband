// Pieces every player surface shares: the status line, the error with its retry and the favorite toggle.
import { Text, View } from "nsh";
import type { Station } from "../../data/stations";
import { isFavorite } from "../../store/library";
import { isOnAir, isPlaying, playbackError, playbackStatus, retry } from "../../store/player";
import { Button, IconButton } from "../../ui/Button";
import { isPhone, touch } from "../../ui/motion";
import { LiveMark } from "../../ui/Surfaces";
import { favoriteWithToast } from "../stations/StationRow";
import { t } from "nsh/i18n";

function statusLabel(): string {
  switch (playbackStatus()) {
    case "connecting":
      return t("status.connecting");
    case "buffering":
      return t("status.buffering");
    case "playing":
      return t("status.onAir");
    case "error":
      return t("status.failed");
    default:
      return t("status.paused");
  }
}

/** Listening, connecting, buffering, failed or paused. */
export function StatusMark(props: { tone?: "default" | "instrument" }) {
  return <LiveMark onAir={isOnAir()} label={statusLabel()} tone={props.tone} testID="live" />;
}

/** Why the stream failed, with a retry; nothing while it plays. */
export function PlaybackError() {
  return (
    <If when={playbackError()}>
      {(message) => (
        <View class="flex-row flex-wrap items-center gap-2" testID="playback-error">
          <Text class="flex-1 text-xs text-destructive">{message()}</Text>
          <Button label={t("common.retry")} icon="retry" size="sm" variant="outline" onPress={retry} />
        </View>
      )}
    </If>
  );
}

/** The status mark with the error and its retry under it. */
export function PlaybackStatus(props: { tone?: "default" | "instrument" }) {
  return (
    <View class="gap-2">
      <StatusMark tone={props.tone} />
      <PlaybackError />
    </View>
  );
}

export function FavoriteButton(props: { station: Station; extent?: number; variant?: "ghost" | "tinted" }) {
  const saved = () => isFavorite(props.station.id);
  return (
    <IconButton
      icon={saved() ? "heart-fill" : "heart"}
      active={saved()}
      tone={props.variant === "tinted" ? "default" : "muted"}
      variant={props.variant}
      size={props.variant === "tinted" ? "lg" : undefined}
      label={t(saved() ? "station.unfavorite" : "station.favorite", { name: props.station.name })}
      onPress={() => favoriteWithToast(props.station)}
      extent={props.extent ?? (isPhone ? touch : 34)}
      testID="favorite"
    />
  );
}

/** Whether the listener asked to listen (for play buttons). */
export const wantsListen = () => isPlaying();
export const isConnecting = () => playbackStatus() === "connecting" || playbackStatus() === "buffering";
