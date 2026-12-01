// The language Roveband shows: the system's by default, or one the listener picks in Settings. Kept on the device.
import { effect, localeSettings, signal, Storage, untracked } from "nsh";
import { setLocale, t } from "nsh/i18n";

export type Language = "system" | "zh-Hans" | "zh-Hant" | "en" | "ja";

const KEY = "roveband.language";
const LANGUAGES: readonly Language[] = ["system", "zh-Hans", "zh-Hant", "en", "ja"];

// Read before any setLocale: setLocale puts the app's choice first in localeSettings().languages.
const deviceLanguage = untracked(() => localeSettings().languages[0] ?? "");

/** Android names Traditional Chinese by region (zh-TW, zh-HK, zh-MO), which would otherwise fall back to `zh`. */
function systemLocale(): string | null {
  return /^zh-(TW|HK|MO)\b/i.test(deviceLanguage) && !/-Hans\b/i.test(deviceLanguage) ? "zh-Hant" : null;
}

const language = signal<Language>("system");
const loaded = signal(false);

effect(() => setLocale(language() === "system" ? systemLocale() : language()));

effect(() => {
  if (!loaded()) return;
  Storage.setItem(KEY, language()).catch((error) => console.warn(`could not keep ${KEY}:`, error));
});

export async function loadLanguage() {
  const saved = await Storage.getItem(KEY);
  if (saved && (LANGUAGES as readonly string[]).includes(saved)) language.set(saved as Language);
  loaded.set(true);
}

export const currentLanguage = () => language();
export const setLanguage = (value: Language) => language.set(value);

// Each language is named in itself, so a listener finds their own whatever the app shows.
const NAMES: Record<Exclude<Language, "system">, string> = { "zh-Hans": "简体中文", "zh-Hant": "繁體中文", en: "English", ja: "日本語" };

/** The app's language the system's resolves to, named in itself; null when the app has none of the system's. */
function systemLanguageName(): string | null {
  const tag = deviceLanguage.toLowerCase();
  if (tag.startsWith("zh")) return systemLocale() || /-hant\b/.test(tag) ? NAMES["zh-Hant"] : NAMES["zh-Hans"];
  if (tag.startsWith("ja")) return NAMES.ja;
  if (tag.startsWith("en")) return NAMES.en;
  return null;
}

/** The choices in Settings; following the system notes which language that is. */
export const languageChoices = () => [
  { value: "system", title: t("language.system"), note: systemLanguageName() ?? undefined },
  ...(Object.keys(NAMES) as (keyof typeof NAMES)[]).map((value) => ({ value, title: NAMES[value] })),
];

/** The current choice as Settings shows it. */
export const languageLabel = () => (language() === "system" ? t("language.system") : NAMES[language() as keyof typeof NAMES]);
