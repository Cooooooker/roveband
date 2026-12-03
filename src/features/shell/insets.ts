// Page margins, and the room a page leaves at its foot for the phone's floating bars.
import { safeArea, signal } from "nsh";
import { currentSection } from "../../store/nav";
import { isPhone } from "../../ui/motion";

/** Height of the phone's floating tab bar. */
/** The floating tab bar: 62 points tall as iOS 26's (Files on iOS 26.5); its sides keep the pages' 16-point margin so
 * it lines up with the panels and cards above it. */
export const TAB_BAR = { height: 62, side: 16 } as const;
/** Height of the phone's player capsule. */
export const DOCK_HEIGHT = 56;

/** The tab bar's distance from the screen edge: it sits down in the home-indicator area as iOS 26's floating bar does,
 * and a little above the edge where there is no bottom inset. */
export const tabBarBottom = () => (safeArea().bottom > 0 ? 21 : 12);

const screen = signal(0);
/** The phone's screen height in points, as the shell's root laid out (0 before its first layout). */
export const screenHeight = () => screen();
export const setScreenHeight = (height: number) => screen.set(height);

/** What the phone's Discover stacks around its globe, in points: the city's header, the rail, the station's card and
 * their gaps (an iPhone 17 Pro). */
const TUNER_CHROME = 380;
/** The phone tuner's globe: as wide as the screen allows while the station's card under it stays clear of the tab bar;
 * short screens (an iPhone Duo is 678 points tall) take a smaller one, never under 200, so Play stays in reach. */
export const phoneGlobeSize = () =>
  Math.round(Math.max(200, Math.min(370, screen() - safeArea().top - tabBarBottom() - TAB_BAR.height - TUNER_CHROME)));

const card = signal(0);
/** The phone Discover's station card as it laid out (0 elsewhere): content scrolls clear of it, toasts rise above it. */
export const phoneCardHeight = () => (currentSection() === "discover" ? card() : 0);
export const setPhoneCardHeight = (height: number) => card.set(height);

/** Where a phone page's content ends: above the tab bar and, where it shows, the player capsule. */
export const phoneBottom = () => tabBarBottom() + TAB_BAR.height + 8 + (dockShown() ? DOCK_HEIGHT + 8 : 0);

/** The player sheet's height: up to a little under the status bar, whatever it holds; its content scrolls. */
export const sheetMaxHeight = () => (screen() ? screen() - safeArea().top - 8 : undefined);

/** The desktop's grid (DESIGN.md, Desktop layout): the window edge, the navigation capsule's width, the drag band, the
 * header's top, the player capsule's height. */
export const DESK = { edge: 16, nav: 52, band: 46, header: 52, player: 64 } as const;
/** Where desktop page content starts and ends: past the navigation capsule, above the player capsule. */
export const deskContent = {
  start: DESK.edge * 2 + DESK.nav,
  end: DESK.edge,
  bottom: DESK.edge * 2 + DESK.player,
} as const;

/** Whether the mini player shows: on phones everywhere but the tuner and the player; on the desktop but the player. */
export const dockShown = () => currentSection() !== "player" && (!isPhone || currentSection() !== "discover");
