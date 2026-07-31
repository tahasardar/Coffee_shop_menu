"use client";

import { useLocale } from "@/lib/i18n/context";
import { localeList, type Locale } from "@/lib/i18n/locales";

export type LocalizedValue = Partial<Record<Locale, string>>;

/**
 * Content language order. Badini is the origin language, so it is written first
 * and is the one the menu falls back to when a customer's language has no
 * translation.
 */
export const CONTENT_LOCALES: Locale[] = ["kmr", "ar", "en"];
/**
 * The menu's default language: always offered as an input and always kept in
 * the enabled set. It is *not* a required field — any single translation
 * satisfies a localized field, and rendering falls back to whichever exists.
 */
export const REQUIRED_CONTENT_LOCALE: Locale = "kmr";

/** Older drafts stored Kurdish under "ku". */
export function localizedValueFrom(
  source: Record<string, string> | undefined,
): LocalizedValue {
  const value: LocalizedValue = {};
  for (const locale of CONTENT_LOCALES) {
    const stored =
      source?.[locale] ?? (locale === "kmr" ? source?.ku : undefined);
    if (stored) value[locale] = stored;
  }
  return value;
}

/** Drops blanks so an untouched language never publishes as an empty string. */
export function compactLocalizedValue(
  value: LocalizedValue,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(value)
      .map(([locale, text]) => [locale, text?.trim() ?? ""])
      .filter(([, text]) => text.length > 0),
  );
}

/**
 * Badini is always present regardless of what is toggled: it is the language
 * every other one falls back to, so a menu without it has nothing to show a
 * customer whose language is missing.
 */
export function enabledContentLocales(
  enabled: readonly string[] | undefined,
): Locale[] {
  if (!enabled?.length) return CONTENT_LOCALES;
  const set = new Set(
    enabled.map((code) => (code === "ku" ? "kmr" : code)),
  );
  set.add(REQUIRED_CONTENT_LOCALE);
  return CONTENT_LOCALES.filter((code) => set.has(code));
}

/**
 * True when a field has no text in any language.
 *
 * The rule is "at least one", not "this specific language": every language
 * falls back to whichever translation exists, so one is enough to render, and
 * insisting on a particular one blocks an owner who only has their menu in
 * English from saving a price change.
 */
export function missingAllTranslations(value: LocalizedValue): boolean {
  return !CONTENT_LOCALES.some((locale) => value[locale]?.trim());
}

/**
 * One input per language, all visible together, so every translation for a
 * field can be written in a single pass without changing the interface
 * language.
 */
export function LocalizedField({
  label,
  hint,
  error,
  value,
  onChange,
  placeholder,
  multiline = false,
  required = true,
  locales,
}: {
  label: string;
  hint?: string;
  error?: string;
  value: LocalizedValue;
  onChange: (next: LocalizedValue) => void;
  placeholder?: string;
  multiline?: boolean;
  required?: boolean;
  /** Enabled menu languages. Disabled ones get no field at all. */
  locales?: Locale[];
}) {
  const { t } = useLocale();
  const shown = enabledContentLocales(locales);

  return (
    <div className="admin-localized">
      <div className="admin-localized__heading">
        {/* The requirement belongs to the group, not to one language: any
            single translation satisfies it. */}
        <span className="admin-localized__label">
          {label}
          {required ? (
            <span className="admin-localized__required">*</span>
          ) : null}
        </span>
        <span className="admin-localized__hint">
          {hint ?? (required ? t("common", "anyLanguageHint") : "")}
        </span>
      </div>

      {shown.map((code) => {
        const meta = localeList.find((entry) => entry.code === code);
        const inputId = `${label}-${code}`;
        return (
          <div className="admin-localized__row" key={code}>
            {/* No per-language required/optional marker: they are peers now. */}
            <label className="admin-localized__lang" htmlFor={inputId}>
              {meta?.nativeName ?? code}
            </label>
            {multiline ? (
              <textarea
                id={inputId}
                className="admin-textarea"
                /* The value is menu content, so its direction follows what was
                   typed rather than the interface language. */
                dir="auto"
                placeholder={placeholder}
                value={value[code] ?? ""}
                onChange={(event) =>
                  onChange({ ...value, [code]: event.target.value })
                }
              />
            ) : (
              <input
                id={inputId}
                className="admin-input"
                dir="auto"
                placeholder={placeholder}
                value={value[code] ?? ""}
                onChange={(event) =>
                  onChange({ ...value, [code]: event.target.value })
                }
              />
            )}
          </div>
        );
      })}

      {error ? (
        <p className="admin-localized__error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
