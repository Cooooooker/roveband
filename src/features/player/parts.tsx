// Pieces every player surface shares: the status line, the error with its retry and the favorite toggle.
import { Text, View } from "nsh";
import { nameOf } from "../../data/station-text";
import type { Station } from "../../data/stations";
import { isFavorite } from "../../store/library";
import { isPlaying, playbackError, playbackStatus, playState, retry } from "../../store/player";
import { Button, IconButton } from "../../ui/Button";
import { isPhone, touch } from "../../ui/motion";
import { LiveMark, type LiveState } from "../../ui/Surfaces";
import { favoriteWithToast } from "../stations/StationRow";
import { t } from "nsh/i18n";

function statusLabel(): string {
  switch (playbackStatus()) {
    case "connecting":
      return t("status.connecting");
    case "reconnecting":
      return t("status.reconnecting");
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

export { statusLabel };

/** The playback state as the marks show it. */
const LIVE = { onAir: "on", waiting: "wait", error: "error", idle: "off" } as const;
export const liveState = (): LiveState => LIVE[playState()];

/** Listening, connecting, reconnecting, buffering, failed or paused. */
export function StatusMark(props: { tone?: "default" | "instrument" }) {
  return <LiveMark state={liveState()} label={statusLabel()} tone={props.tone} testID="live" />;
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
      label={t(saved() ? "station.unfavorite" : "station.favorite", { name: nameOf(props.station) })}
      onPress={() => favoriteWithToast(props.station)}
      extent={props.extent ?? (isPhone ? touch : 34)}
      testID="favorite"
    />
  );
}

/** Whether the listener asked to listen (for play buttons). */
export const wantsListen = () => isPlaying();
export const isConnecting = () => playState() === "waiting";
