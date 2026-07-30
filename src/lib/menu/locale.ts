import type { LocalizedText } from "./types";

const RTL_LANGUAGES = new Set([
  "ar",
  "ckb",
  "dv",
  "fa",
  "he",
  "ku",
  "ps",
  "sd",
  "ug",
  "ur",
  "yi",
]);

function canonicalize(locale: string): string | undefined {
  try {
    return Intl.getCanonicalLocales(locale)[0];
  } catch {
    return undefined;
  }
}

/**
 * Resolves a visitor locale using exact match, base-language match, configured
 * default, then the first available language.
 */
export function resolveLocale(
  requestedLocale: string | null | undefined,
  availableLocales: readonly string[],
  defaultLocale: string,
): string {
  if (availableLocales.length === 0) return defaultLocale;

  const entries = availableLocales.map((locale) => ({
    original: locale,
    canonical: canonicalize(locale) ?? locale,
  }));
  const requested = requestedLocale
    ? canonicalize(requestedLocale)
    : undefined;

  if (requested) {
    const exact = entries.find(
      (entry) =>
        entry.canonical.toLowerCase() === requested.toLowerCase(),
    );
    if (exact) return exact.original;

    const requestedLanguage = requested.split("-")[0]?.toLowerCase();
    const languageMatch = entries.find(
      (entry) =>
        entry.canonical.split("-")[0]?.toLowerCase() === requestedLanguage,
    );
    if (languageMatch) return languageMatch.original;
  }

  const canonicalDefault = canonicalize(defaultLocale) ?? defaultLocale;
  const configuredDefault = entries.find(
    (entry) =>
      entry.canonical.toLowerCase() === canonicalDefault.toLowerCase(),
  );
  return configuredDefault?.original ?? entries[0]?.original ?? defaultLocale;
}

export function getLocalizedText(
  translations: LocalizedText | null | undefined,
  requestedLocale: string | null | undefined,
  defaultLocale: string,
  fallback = "",
): string {
  if (!translations) return fallback;

  const populatedLocales = Object.keys(translations).filter((locale) =>
    Boolean(translations[locale]?.trim()),
  );
  if (populatedLocales.length === 0) return fallback;

  const locale = resolveLocale(
    requestedLocale,
    populatedLocales,
    defaultLocale,
  );
  return translations[locale]?.trim() || fallback;
}

export function getTextDirection(locale: string): "ltr" | "rtl" {
  const language = (canonicalize(locale) ?? locale)
    .split("-")[0]
    ?.toLowerCase();
  return language && RTL_LANGUAGES.has(language) ? "rtl" : "ltr";
}

export function isRtlLocale(locale: string): boolean {
  return getTextDirection(locale) === "rtl";
}

