// A station's place and country in the language the app shows. Favorites and history keep the copy saved when they
// were added, so built-in stations are looked up by id; stations from Radio Browser keep the directory's names.
import { t } from "nsh/i18n";
import { STATIONS, type Station } from "./stations";

const SLUGS = new Map(STATIONS.map((s) => [s.id, s.slug]));

export const placeOf = (s: Station) => {
  const slug = SLUGS.get(s.id);
  return slug ? t(`place.${slug}`) : s.place;
};

export const countryOf = (s: Station) => (SLUGS.has(s.id) ? t(`country.${s.countryCode}`) : s.country);

/** What a built-in station is, in the app's language; null for stations from the directory. */
export const aboutOf = (s: Station): string | null => {
  const slug = SLUGS.get(s.id);
  return slug ? t(`about.${slug}`) : null;
};
