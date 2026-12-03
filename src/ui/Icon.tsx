// The app's one icon family (src/ui/icons): 24pt grid, 1.65 stroke, round ends, tinted from tokens.
import { Image, token } from "nsh";
import cloud from "./icons/cloud.svg";
import cloudSun from "./icons/cloud-sun.svg";
import cloudMoon from "./icons/cloud-moon.svg";
import fog from "./icons/fog.svg";
import moon from "./icons/moon.svg";
import rain from "./icons/rain.svg";
import snow from "./icons/snow.svg";
import storm from "./icons/storm.svg";
import sun from "./icons/sun.svg";
import alert from "./icons/alert.svg";
import appearance from "./icons/appearance.svg";
import check from "./icons/check.svg";
import chevronDown from "./icons/chevron-down.svg";
import chevronLeft from "./icons/chevron-left.svg";
import chevronRight from "./icons/chevron-right.svg";
import close from "./icons/close.svg";
import directory from "./icons/directory.svg";
import globe from "./icons/globe.svg";
import heartFill from "./icons/heart-fill.svg";
import heart from "./icons/heart.svg";
import history from "./icons/history.svg";
import music from "./icons/music.svg";
import next from "./icons/next.svg";
import pause from "./icons/pause.svg";
import pin from "./icons/pin.svg";
import play from "./icons/play.svg";
import player from "./icons/player.svg";
import prev from "./icons/prev.svg";
import retry from "./icons/retry.svg";
import search from "./icons/search.svg";
import settings from "./icons/settings.svg";
import shuffle from "./icons/shuffle.svg";
import sidebar from "./icons/sidebar.svg";
import signal from "./icons/signal.svg";
import timer from "./icons/timer.svg";
import tune from "./icons/tune.svg";
import update from "./icons/update.svg";
import locate from "./icons/locate.svg";
import spinner from "./icons/spinner.svg";
import volumeOff from "./icons/volume-off.svg";
import volume from "./icons/volume.svg";

const ICONS = {
  cloud,
  "cloud-sun": cloudSun,
  "cloud-moon": cloudMoon,
  fog,
  moon,
  rain,
  snow,
  storm,
  sun,
  alert,
  appearance,
  check,
  "chevron-down": chevronDown,
  "chevron-left": chevronLeft,
  "chevron-right": chevronRight,
  close,
  directory,
  globe,
  heart,
  "heart-fill": heartFill,
  history,
  music,
  next,
  pause,
  pin,
  play,
  player,
  prev,
  retry,
  search,
  settings,
  shuffle,
  sidebar,
  signal,
  timer,
  tune,
  update,
  locate,
  spinner,
  volume,
  "volume-off": volumeOff,
} as const;

export type IconName = keyof typeof ICONS;
export type IconSize = "xs" | "sm" | "md" | "lg" | "xl";
/** `onNight` / `onDay`: over a city's sky (the favorites' windows), whatever the appearance. */
export type IconTone = "default" | "muted" | "primary" | "onPrimary" | "instrument" | "instrumentMuted" | "danger" | "onAir" | "onNight" | "onDay";

const SIZES: Record<IconSize, number> = { xs: 12, sm: 16, md: 18, lg: 21, xl: 24 };
const TONES: Record<IconTone, Parameters<typeof token>[0]> = {
  default: "foreground",
  muted: "muted-foreground",
  primary: "primary",
  onPrimary: "primary-foreground",
  instrument: "instrument-foreground",
  instrumentMuted: "instrument-muted",
  danger: "destructive",
  onAir: "on-air",
  onNight: "window-ink-on-night",
  onDay: "window-ink-on-day",
};

/** `size` is a step of the scale, or points where an icon sits beside display type (a title's cap height). */
export function Icon(props: { name: IconName; size?: IconSize | number; tone?: IconTone }) {
  const px = () => (typeof props.size === "number" ? props.size : SIZES[props.size ?? "md"]);
  return (
    <Image
      src={ICONS[props.name]}
      accessibilityElementsHidden
      style={{ width: px(), height: px(), tintColor: String(token(TONES[props.tone ?? "default"])) }}
    />
  );
}
