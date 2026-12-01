// Motion tokens: every duration, curve and distance in the app comes from here.
import { Easing, platform } from "nsh";

export const duration = {
  instant: 120,
  fast: 160,
  base: 240,
  slow: 360,
  /** The globe turning to a station. */
  globe: 480,
} as const;

export const easing = {
  enter: Easing.out(Easing.cubic),
  move: Easing.inOut(Easing.cubic),
  leave: Easing.in(Easing.quad),
  /** The soft settle of a press. */
  settle: Easing.bezier(0.22, 1, 0.36, 1),
} as const;

export const distance = { label: 4, popup: 8, enter: 16 } as const;
export const scale = { press: 0.97, pressIcon: 0.95, enter: 0.96 } as const;

/** Touch targets: 44pt on iOS, 48dp on Android, compact pointer controls elsewhere. */
export const touch = platform.select({ ios: 44, android: 48, default: 36 }) as number;
export const isPhone = !platform.desktop;
