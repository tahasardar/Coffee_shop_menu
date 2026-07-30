"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import ar from "./dictionaries/ar";
import en, { type Dictionary } from "./dictionaries/en";
import kmr from "./dictionaries/kmr";
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE,
  locales,
  resolveLocale,
  type Locale,
} from "./locales";

const dictionaries: Record<Locale, Dictionary> = { en, ar, kmr };

type Section = keyof Dictionary;

type TranslateOptions = Record<string, string | number>;

export type Translate = <S extends Section>(
  section: S,
  key: keyof Dictionary[S],
  values?: TranslateOptions,
) => string;

type LocaleContextValue = {
  locale: Locale;
  dir: "ltr" | "rtl";
  setLocale: (next: Locale) => void;
  t: Translate;
};

const LocaleContext = createContext<LocaleContextValue | null>(null);

function interpolate(template: string, values?: TranslateOptions): string {
  if (!values) return template;
  return template.replace(/\{(\w+)\}/g, (match, token: string) =>
    token in values ? String(values[token]) : match,
  );
}

function readLocaleCookie(): Locale | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(
    new RegExp(`(?:^|;\\s*)${LOCALE_COOKIE.replace(".", "\\.")}=([^;]*)`),
  );
  return match?.[1] ? resolveLocale(decodeURIComponent(match[1])) : null;
}

/**
 * The cookie is the single source of truth for locale, which makes it external
 * state as far as React is concerned. Subscribing to it through
 * `useSyncExternalStore` lets statically rendered pages hydrate against the
 * server's default and then settle on the reader's real choice, without the
 * mismatch that reading a cookie during render would cause.
 */
const listeners = new Set<() => void>();

function subscribeToLocale(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

export function LocaleProvider({
  children,
  initialLocale = DEFAULT_LOCALE,
}: {
  children: ReactNode;
  initialLocale?: Locale;
}) {
  const locale = useSyncExternalStore(
    subscribeToLocale,
    () => readLocaleCookie() ?? initialLocale,
    () => initialLocale,
  );

  const setLocale = useCallback((next: Locale) => {
    const { htmlLang, dir } = locales[next];
    document.cookie = `${LOCALE_COOKIE}=${encodeURIComponent(next)}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = htmlLang;
    document.documentElement.dir = dir;
    listeners.forEach((listener) => listener());
  }, []);

  const value = useMemo<LocaleContextValue>(() => {
    const dictionary = dictionaries[locale];
    const fallback = dictionaries[DEFAULT_LOCALE];
    return {
      locale,
      dir: locales[locale].dir,
      setLocale,
      t: (section, key, values) => {
        const active = dictionary[section] as Record<string, string>;
        const fallbackSection = fallback[section] as Record<string, string>;
        const template =
          active?.[key as string] ??
          fallbackSection?.[key as string] ??
          String(key);
        return interpolate(template, values);
      },
    };
  }, [locale, setLocale]);

  return (
    <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
  );
}

export function useLocale(): LocaleContextValue {
  const context = useContext(LocaleContext);
  if (!context) {
    throw new Error("useLocale must be used inside a LocaleProvider");
  }
  return context;
}

/**
 * Locale tag for `Intl` formatters. Badini has no reliable CLDR data, so dates
 * and numbers fall back to Arabic, which shares its script and conventions.
 */
export function intlLocale(locale: Locale): string {
  return locale === "kmr" ? "ar" : locale;
}
