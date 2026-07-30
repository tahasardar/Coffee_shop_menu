export const LOCALE_COOKIE = "menu-studio.locale";

/**
 * Badini is Northern Kurdish written in Arabic script, so its BCP-47 tag needs
 * the explicit script subtag — `kmr` alone would imply the Latin orthography
 * used in Turkey and Syria, and screen readers would mispronounce it.
 */
export const locales = {
  kmr: {
    code: "kmr",
    htmlLang: "kmr-Arab",
    dir: "rtl",
    nativeName: "کوردی بادینی",
    englishName: "Kurdish (Badini)",
  },
  ar: {
    code: "ar",
    htmlLang: "ar",
    dir: "rtl",
    nativeName: "العربية",
    englishName: "Arabic",
  },
  en: {
    code: "en",
    htmlLang: "en",
    dir: "ltr",
    nativeName: "English",
    englishName: "English",
  },
} as const;

export type Locale = keyof typeof locales;
export type LocaleDirection = (typeof locales)[Locale]["dir"];

export const DEFAULT_LOCALE: Locale = "kmr";

export const localeList = Object.values(locales);

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && value in locales;
}

export function resolveLocale(value: unknown): Locale {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

export function localeDirection(locale: Locale): LocaleDirection {
  return locales[locale].dir;
}

/**
 * Runs before first paint so the document never flashes the wrong direction.
 * Kept dependency-free and defensive because it executes as a raw inline
 * script, ahead of every bundle.
 */
export function localeBootstrapScript(): string {
  const codes = Object.keys(locales);
  return `(function(){try{
var m=document.cookie.match(/(?:^|;\\s*)${LOCALE_COOKIE.replace(".", "\\\\.")}=([^;]*)/);
var l=m?decodeURIComponent(m[1]):"${DEFAULT_LOCALE}";
var t=${JSON.stringify(
    Object.fromEntries(
      Object.values(locales).map((entry) => [
        entry.code,
        { lang: entry.htmlLang, dir: entry.dir },
      ]),
    ),
  )};
if(${JSON.stringify(codes)}.indexOf(l)<0)l="${DEFAULT_LOCALE}";
document.documentElement.lang=t[l].lang;
document.documentElement.dir=t[l].dir;
}catch(e){}})();`;
}
