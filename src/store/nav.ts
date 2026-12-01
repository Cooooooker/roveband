// Where the listener is: the section shown, the search text, the phone's player sheet and a station's details.
import { batch, signal } from "nsh";
import type { Station } from "../data/stations";
import { t } from "nsh/i18n";

export type Section = "discover" | "world" | "favorites" | "history" | "settings" | "player";

export const sectionTitle = (section: Section) => t(`nav.${section}`);

const section = signal<Section>("discover");
const query = signal("");
const playerSheet = signal(false);
const detail = signal<Station | null>(null);

export const currentSection = () => section();
export const searchText = () => query();
export const isPlayerSheetOpen = () => playerSheet();

/** Opens a section; the search starts empty in each one. */
export function go(next: Section) {
  batch(() => {
    section.set(next);
    query.set("");
  });
}

export const setSearchText = (text: string) => query.set(text);
export const setPlayerSheetOpen = (open: boolean) => playerSheet.set(open);

/** The station whose details are open, from a list: looking at one never changes what plays. */
export const detailStation = () => detail();
export const openStation = (station: Station) => detail.set(station);
export const closeStation = () => detail.set(null);
