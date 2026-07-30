import { cookies } from "next/headers";

import { LOCALE_COOKIE, resolveLocale, type Locale } from "./locales";

/**
 * Reads the visitor's locale on the server so dynamically rendered pages can
 * hand `LocaleProvider` the right value up front, instead of hydrating with the
 * default and correcting afterwards.
 *
 * Only call this from routes that are already dynamic — `cookies()` opts a
 * route out of static rendering.
 */
export async function getRequestLocale(): Promise<Locale> {
  const store = await cookies();
  return resolveLocale(store.get(LOCALE_COOKIE)?.value);
}
