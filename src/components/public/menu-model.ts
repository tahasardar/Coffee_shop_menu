export type MenuLocale = "en" | "ar" | "kmr";

/** Kurdish was stored as "ku" before the app settled on the Badini tag. */
export const LEGACY_LOCALE_ALIASES: Record<string, MenuLocale> = { ku: "kmr" };

export const MENU_LOCALES: MenuLocale[] = ["kmr", "ar", "en"];

/**
 * `lang` and `dir` are per language, not per page: a language's own name has to
 * render in its own script and direction even while the page is in another
 * language. `kmr-Arab` carries the script subtag because bare `kmr` implies the
 * Latin orthography, which would mispronounce the name in a screen reader.
 *
 * Kept here rather than in a component so the menu, the language switcher and
 * the splash screen can all read it without importing each other.
 */
export const LANGUAGE_META: Record<
  string,
  { native: string; latin: string; lang: string; dir: "ltr" | "rtl" }
> = {
  en: { native: "English", latin: "English", lang: "en", dir: "ltr" },
  ar: { native: "العربية", latin: "Arabic", lang: "ar", dir: "rtl" },
  kmr: {
    native: "کوردی بادینی",
    latin: "Kurdish · Badini",
    lang: "kmr-Arab",
    dir: "rtl",
  },
};

export function normalizeLocale(value: unknown): MenuLocale | null {
  if (typeof value !== "string") return null;
  const lower = value.toLowerCase();
  const aliased = LEGACY_LOCALE_ALIASES[lower] ?? lower;
  return (MENU_LOCALES as string[]).includes(aliased)
    ? (aliased as MenuLocale)
    : null;
}

export type LocalizedValue = string | Record<string, string>;

export type MenuVariation = {
  id: string;
  name: LocalizedValue;
  price: number;
};

export type MenuAddOn = {
  id: string;
  name: LocalizedValue;
  price?: number;
};

export type MenuItemView = {
  id: string;
  categoryId: string;
  name: LocalizedValue;
  shortDescription: LocalizedValue;
  fullDescription: LocalizedValue;
  imageUrl: string;
  gallery: string[];
  price: number;
  compareAtPrice?: number;
  tags: LocalizedValue[];
  dietaryLabels: LocalizedValue[];
  allergens: LocalizedValue[];
  variations: MenuVariation[];
  addOns: MenuAddOn[];
  isAvailable: boolean;
  isFeatured: boolean;
  sortOrder: number;
};

export type MenuCategoryView = {
  id: string;
  name: LocalizedValue;
  description: LocalizedValue;
  imageUrl?: string;
  sortOrder: number;
};

export type OpeningPeriod = {
  opens: string;
  closes: string;
};

export type OpeningDay = {
  day: number;
  isClosed: boolean;
  periods: OpeningPeriod[];
};

export type MenuBusinessView = {
  name: LocalizedValue;
  shortDescription: LocalizedValue;
  about: LocalizedValue;
  logoUrl?: string;
  coverUrl: string;
  timezone: string;
  address: LocalizedValue;
  currency: {
    code: string;
    symbol?: string;
    symbolPosition: "before" | "after";
    decimalDigits: number;
  };
  contacts: {
    phone?: string;
    whatsapp?: string;
    email?: string;
    website?: string;
    instagram?: string;
    facebook?: string;
    snapchat?: string;
    tiktok?: string;
    maps?: string;
  };
  openingHours: OpeningDay[];
  defaultLanguage: string;
  languages: string[];
  primaryColor: string;
  accentColor: string;
};

export type PublicMenuView = {
  revision: number;
  publishedAt?: string;
  business: MenuBusinessView;
  categories: MenuCategoryView[];
  items: MenuItemView[];
};

const LOCAL_IMAGE_MAP: Record<string, string> = {
  "cafe-hero": "/images/cafe-hero.png",
  "cafe-hero.png": "/images/cafe-hero.png",
  cappuccino: "/images/cappuccino.png",
  "cappuccino.png": "/images/cappuccino.png",
  "iced-latte": "/images/iced-latte.png",
  "iced-latte.png": "/images/iced-latte.png",
  "pistachio-croissant": "/images/pistachio-croissant.png",
  "pistachio-croissant.png": "/images/pistachio-croissant.png",
  tiramisu: "/images/tiramisu.png",
  "tiramisu.png": "/images/tiramisu.png",
};

const recordOf = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : {};

const stringValue = (value: unknown, fallback = ""): string =>
  typeof value === "string" ? value : fallback;

const numberValue = (value: unknown, fallback = 0): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

const booleanValue = (value: unknown, fallback = false): boolean =>
  typeof value === "boolean" ? value : fallback;

const localizedValue = (
  value: unknown,
  fallback: string = "",
): LocalizedValue => {
  if (typeof value === "string") return value;
  const record = recordOf(value);
  const translations = Object.fromEntries(
    Object.entries(record).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
  return Object.keys(translations).length > 0 ? translations : fallback;
};

const arrayValue = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];

const idValue = (value: unknown, fallback: string): string =>
  typeof value === "string" && value.trim() ? value : fallback;

export function imageUrl(value: unknown, fallback = ""): string {
  if (typeof value !== "string" || !value.trim()) return fallback;
  const clean = value.trim();
  if (clean.startsWith("/") || clean.startsWith("http://") || clean.startsWith("https://")) {
    return clean;
  }
  if (LOCAL_IMAGE_MAP[clean]) return LOCAL_IMAGE_MAP[clean];
  return `/api/public/assets/${encodeURIComponent(clean)}`;
}

function normalizeCurrency(rawBusiness: Record<string, unknown>) {
  const raw = recordOf(rawBusiness.currency);
  const decimalDigits = Math.max(
    0,
    Math.min(3, numberValue(raw.decimalDigits, 0)),
  );
  return {
    code: stringValue(raw.code, "IQD"),
    symbol: stringValue(raw.symbol) || undefined,
    symbolPosition:
      raw.symbolPosition === "before"
        ? ("before" as const)
        : ("after" as const),
    decimalDigits,
  };
}

function normalizeOpeningHours(value: unknown): OpeningDay[] {
  const rows = arrayValue(value)
    .map((entry) => {
      const row = recordOf(entry);
      const periods = arrayValue(row.periods)
        .map((period) => {
          const item = recordOf(period);
          const opens = stringValue(item.opens || item.open);
          const closes = stringValue(item.closes || item.close);
          return opens && closes ? { opens, closes } : null;
        })
        .filter((period): period is OpeningPeriod => period !== null);
      return {
        day: numberValue(row.day, -1),
        isClosed: booleanValue(row.isClosed ?? row.closed, periods.length === 0),
        periods,
      };
    })
    .filter((row) => row.day >= 0 && row.day <= 6);

  if (rows.length > 0) return rows;

  return Array.from({ length: 7 }, (_, day) => ({
    day,
    isClosed: false,
    periods: [{ opens: "08:00", closes: "01:00" }],
  }));
}

function normalizePrice(
  item: Record<string, unknown>,
  key: "price" | "compareAtPrice",
): number | undefined {
  const raw = item[key];
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  const price = recordOf(raw);
  const amount =
    price.amount ??
    price.minorUnits ??
    price.value ??
    item[`${key}Minor`] ??
    item[`${key}Amount`];
  if (typeof amount === "number" && Number.isFinite(amount)) return amount;
  return key === "price" ? 0 : undefined;
}

function normalizeVariation(value: unknown, index: number): MenuVariation {
  const entry = recordOf(value);
  const nestedPrice = recordOf(entry.price);
  return {
    id: idValue(entry.id, `variation-${index}`),
    name: localizedValue(entry.name, `Option ${index + 1}`),
    price: numberValue(
      typeof entry.price === "number" ? entry.price : nestedPrice.amount,
      0,
    ),
  };
}

function normalizeAddOn(value: unknown, index: number): MenuAddOn {
  const entry = recordOf(value);
  const nestedPrice = recordOf(entry.price);
  const priceValue =
    typeof entry.price === "number" ? entry.price : nestedPrice.amount;
  return {
    id: idValue(entry.id, `addon-${index}`),
    name: localizedValue(entry.name, `Extra ${index + 1}`),
    price:
      typeof priceValue === "number" && Number.isFinite(priceValue)
        ? priceValue
        : undefined,
  };
}

function normalizeStringArray(value: unknown): LocalizedValue[] {
  return arrayValue(value).map((entry) => localizedValue(entry)).filter(Boolean);
}

export function normalizePublicMenu(input: unknown): PublicMenuView {
  const wrapper = recordOf(input);
  const menu =
    "menu" in wrapper && typeof wrapper.menu === "object"
      ? recordOf(wrapper.menu)
      : wrapper;
  const rawBusiness = recordOf(menu.business);
  const contacts = recordOf(rawBusiness.contacts);
  const theme = recordOf(rawBusiness.theme);
  const rawAddress = recordOf(rawBusiness.address);
  const categories = arrayValue(menu.categories)
    .map((value, index): MenuCategoryView => {
      const category = recordOf(value);
      const fileId =
        category.imageFileId ?? category.imageUrl ?? category.image;
      return {
        id: idValue(category.id, `category-${index}`),
        name: localizedValue(category.name, `Category ${index + 1}`),
        description: localizedValue(category.description),
        imageUrl: imageUrl(fileId) || undefined,
        sortOrder: numberValue(category.sortOrder, index),
      };
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const items = arrayValue(menu.items)
    .map((value, index): MenuItemView => {
      const item = recordOf(value);
      const fileId =
        item.imageFileId ?? item.imageUrl ?? item.mainImage ?? item.image;
      const galleryIds =
        item.galleryFileIds ?? item.galleryUrls ?? item.gallery ?? [];
      return {
        id: idValue(item.id, `item-${index}`),
        categoryId: idValue(item.categoryId, categories[0]?.id || ""),
        name: localizedValue(item.name, `Menu item ${index + 1}`),
        shortDescription: localizedValue(
          item.shortDescription ?? item.description,
        ),
        fullDescription: localizedValue(
          item.fullDescription ?? item.description ?? item.shortDescription,
        ),
        imageUrl: imageUrl(
          fileId,
          index % 2
            ? "/images/iced-latte.png"
            : "/images/cappuccino.png",
        ),
        gallery: arrayValue(galleryIds)
          .map((galleryId) => imageUrl(galleryId))
          .filter(Boolean),
        price: normalizePrice(item, "price") ?? 0,
        compareAtPrice: normalizePrice(item, "compareAtPrice"),
        tags: normalizeStringArray(item.tags),
        dietaryLabels: normalizeStringArray(
          item.dietaryLabels ?? item.dietary,
        ),
        allergens: normalizeStringArray(item.allergens),
        variations: arrayValue(item.variations).map(normalizeVariation),
        addOns: arrayValue(item.addOns ?? item.addons).map(normalizeAddOn),
        isAvailable: booleanValue(
          item.isAvailable ?? item.available,
          true,
        ),
        isFeatured: booleanValue(item.isFeatured ?? item.featured, false),
        sortOrder: numberValue(item.sortOrder, index),
      };
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const languages = arrayValue(
    rawBusiness.languages ?? menu.languages,
  ).filter((locale): locale is string => typeof locale === "string");
  const defaultLanguage = stringValue(
    rawBusiness.defaultLanguage ?? menu.defaultLanguage,
    "en",
  );

  return {
    revision: numberValue(menu.revision, 1),
    publishedAt: stringValue(menu.publishedAt) || undefined,
    business: {
      name: localizedValue(rawBusiness.name, "Daily Dose Cafe"),
      shortDescription: localizedValue(
        rawBusiness.shortDescription,
        "Your daily coffee, made with care.",
      ),
      about: localizedValue(rawBusiness.about),
      logoUrl:
        imageUrl(rawBusiness.logoFileId ?? rawBusiness.logoUrl) || undefined,
      coverUrl: imageUrl(
        rawBusiness.coverFileId ??
          rawBusiness.coverUrl ??
          rawBusiness.coverImage,
        "/images/cafe-hero.png",
      ),
      timezone: stringValue(rawBusiness.timezone, "Asia/Baghdad"),
      address: localizedValue(
        rawAddress.displayText ?? rawAddress.label ?? rawBusiness.address,
      ),
      currency: normalizeCurrency(rawBusiness),
      contacts: {
        phone: stringValue(contacts.phone) || undefined,
        whatsapp: stringValue(contacts.whatsapp) || undefined,
        email: stringValue(contacts.email) || undefined,
        website: stringValue(contacts.website) || undefined,
        instagram: stringValue(contacts.instagram) || undefined,
        facebook: stringValue(contacts.facebook) || undefined,
        snapchat: stringValue(contacts.snapchat) || undefined,
        tiktok: stringValue(contacts.tiktok) || undefined,
        maps:
          stringValue(contacts.maps ?? contacts.googleMaps) ||
          stringValue(
            rawBusiness.mapsUrl ??
              rawBusiness.googleMapsLink ??
              rawAddress.googleMapsUrl,
          ) ||
          undefined,
      },
      openingHours: normalizeOpeningHours(rawBusiness.openingHours),
      defaultLanguage,
      languages:
        languages.length > 0
          ? Array.from(new Set([defaultLanguage, ...languages]))
          : [...MENU_LOCALES],
      primaryColor: stringValue(theme.primaryColor, "#6f4e37"),
      accentColor: stringValue(theme.accentColor, "#cf9d5b"),
    },
    categories,
    items,
  };
}

export function resolveText(
  value: LocalizedValue | undefined,
  locale: string,
  fallbackLocale = "kmr",
): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  // Legacy records may still key Kurdish as "ku", so both spellings are tried
  // before falling through to the menu's own default language.
  const alias = locale === "kmr" ? "ku" : undefined;
  return (
    value[locale] ||
    (alias ? value[alias] : "") ||
    value[fallbackLocale] ||
    (fallbackLocale === "kmr" ? value.ku : "") ||
    Object.values(value).find(Boolean) ||
    ""
  );
}

/**
 * The stored symbol is whatever the owner typed, which for Iraqi dinar is the
 * Arabic "\u0639.\u062f". That is right in the Arabic and Badini menus but reads as an
 * unfamiliar glyph in the English one, so a Latin-script menu falls back to the
 * ISO code ("IQD"). Tested by script rather than by currency so any non-Latin
 * symbol an owner enters behaves the same way.
 */
function displayCurrencySymbol(
  currency: MenuBusinessView["currency"],
  locale: string,
): string {
  const symbol = currency.symbol?.trim() || currency.code;
  if (locale !== "en" || !currency.code) return symbol;
  return /[^\p{Script=Latin}\p{Script=Common}]/u.test(symbol)
    ? currency.code
    : symbol;
}

export function formatMenuPrice(
  amount: number,
  currency: MenuBusinessView["currency"],
  locale: string,
): string {
  const divisor = 10 ** currency.decimalDigits;
  const displayAmount = amount / divisor;
  // Badini groups digits like the region but keeps Latin numerals, matching the
  // 24-hour clock above; `ar-IQ` would render Arabic-Indic digits instead.
  const localeCode = locale === "ar" ? "ar-IQ" : "en-IQ";
  const number = new Intl.NumberFormat(localeCode, {
    minimumFractionDigits: currency.decimalDigits,
    maximumFractionDigits: currency.decimalDigits,
  }).format(displayAmount);
  const symbol = displayCurrencySymbol(currency, locale);
  return currency.symbolPosition === "before"
    ? `${symbol}\u00a0${number}`
    : `${number}\u00a0${symbol}`;
}

export function clockLabel(
  time: string,
  locale: string,
  options: { asClosingTime?: boolean } = {},
): string {
  if (!/^\d{2}:\d{2}$/.test(time)) return time;
  const [rawHour, minute] = time.split(":").map(Number);
  /*
    Midnight is stored as "00:00", which as a closing time reads as the start of
    the day rather than the end of it — a cafe open until midnight appeared to
    close at 00:00. End-of-day is shown as 24:00 on the 24-hour clock, and as
    12 AM where a day-part marker is used.
  */
  const hour =
    options.asClosingTime && rawHour === 0 && minute === 0 ? 24 : rawHour;
  /*
    Intl has no Kurdish data, so Badini used to be routed through `ar-IQ` and
    rendered Arabic day-part markers ("ص"/"م") inside a Kurdish menu. Rather
    than invent Badini abbreviations, it uses an unambiguous 24-hour clock.
  */
  if (locale === "kmr") {
    return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  }
  const date = new Date(2020, 0, 1, hour === 24 ? 0 : hour, minute);
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-IQ" : "en-US", {
    hour: "numeric",
    minute: minute ? "2-digit" : undefined,
  }).format(date);
}

export function getBusinessStatus(
  openingHours: OpeningDay[],
  timezone: string,
) {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date());
    const weekday = parts.find((part) => part.type === "weekday")?.value;
    const dayMap: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
    const day = dayMap[weekday || ""] ?? new Date().getDay();
    const hour = Number(parts.find((part) => part.type === "hour")?.value || 0);
    const minute = Number(
      parts.find((part) => part.type === "minute")?.value || 0,
    );
    const now = hour * 60 + minute;
    const today = openingHours.find((row) => row.day === day);
    if (!today || today.isClosed || today.periods.length === 0) {
      return { isOpen: false, closes: undefined, day };
    }
    const activePeriod = today.periods.find((period) => {
      const [openHour, openMinute] = period.opens.split(":").map(Number);
      const [closeHour, closeMinute] = period.closes.split(":").map(Number);
      const opens = openHour * 60 + openMinute;
      let closes = closeHour * 60 + closeMinute;
      if (closes === 0 || closes <= opens) closes += 24 * 60;
      const adjustedNow = now < opens && closes > 24 * 60 ? now + 24 * 60 : now;
      return adjustedNow >= opens && adjustedNow < closes;
    });
    return {
      isOpen: Boolean(activePeriod),
      closes: activePeriod?.closes,
      day,
    };
  } catch {
    return { isOpen: false, closes: undefined, day: new Date().getDay() };
  }
}
