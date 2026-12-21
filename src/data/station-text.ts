// A station's name, place and country in the language the app shows. Favorites and history keep the copy saved when
// they were added, so built-in stations are looked up by id; stations from Radio Browser keep the directory's names.
import { t, type TranslationKey } from "nsh/i18n";
import { STATIONS, type Station } from "./stations";

const SLUGS = new Map(STATIONS.map((s) => [s.id, s.slug]));

// Built-in stations named in Chinese characters carry translated names (`name.<slug>`); the rest keep their own.
const NAMED = new Set(STATIONS.filter((s) => /[^\u0000-\u024f]/.test(s.name)).map((s) => s.id));

export const nameOf = (s: Station) => (NAMED.has(s.id) ? t(`name.${SLUGS.get(s.id)}` as TranslationKey) : s.name);

/** What a search matches a station by: its own name, the shown one, place and genre. */
export const searchTextOf = (s: Station) => `${s.name} ${nameOf(s)} ${s.city} ${placeOf(s)} ${s.genre}`.toLowerCase();

export const placeOf = (s: Station) => {
  const slug = SLUGS.get(s.id);
  return slug ? t(`place.${slug}` as TranslationKey) : s.place;
};

export const countryOf = (s: Station) => (SLUGS.has(s.id) ? t(`country.${s.countryCode}` as TranslationKey) : s.country);

/** What a built-in station is, in the app's language; null for stations from the directory. */
export const aboutOf = (s: Station): string | null => {
  const slug = SLUGS.get(s.id);
  return slug ? t(`about.${slug}` as TranslationKey) : null;
};
