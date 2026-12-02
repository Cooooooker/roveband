// Motion tokens: every duration, curve and distance in the app comes from here.
import { Easing, lifecycle, platform } from "nsh";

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

/** Half-periods of the playback loops (ms): sound on air breathes slowly, waiting for it pulses quicker. */
export const motionBeat = { onAir: 900, waiting: 700, ring: 1100 } as const;
/** One turn of the folded player's record while it plays (ms). */
export const recordTurn = 12000;
/**
 * The frame rates (Hz) the endless loops ask for: a slow breath, a slow turn and the city lights' flicker look the
 * same at these as at 60 or 120, and the display then draws that much less while they run.
 */
export const loopRate = { breath: 30, turn: 30, twinkle: 15, weather: 30, drift: 15 } as const;

/** Nothing on screen shows the app (it plays on in the background): loops and live shaders rest, as no one sees them. */
export const unseen = () => lifecycle() === "background";

/** Touch targets: 44pt on iOS, 48dp on Android, compact pointer controls elsewhere. */
export const touch = platform.select({ ios: 44, android: 48, default: 36 }) as number;
export const isPhone = !platform.desktop;
/** How far presses reach past a phone control drawn smaller than the touch target, so a finger still lands. */
export const reach = (side: number) => (isPhone && side < touch ? Math.ceil((touch - side) / 2) : 0);
