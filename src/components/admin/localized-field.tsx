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

export function missingRequiredTranslation(value: LocalizedValue): boolean {
  return !value[REQUIRED_CONTENT_LOCALE]?.trim();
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
        <span className="admin-localized__label">{label}</span>
        {hint ? <span className="admin-localized__hint">{hint}</span> : null}
      </div>

      {shown.map((code) => {
        const meta = localeList.find((entry) => entry.code === code);
        const isRequired = required && code === REQUIRED_CONTENT_LOCALE;
        const inputId = `${label}-${code}`;
        return (
          <div className="admin-localized__row" key={code}>
            <label className="admin-localized__lang" htmlFor={inputId}>
              {meta?.nativeName ?? code}
              {isRequired ? (
                <span className="admin-localized__required">*</span>
              ) : (
                <span className="admin-localized__optional">
                  {t("common", "optional")}
                </span>
              )}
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
