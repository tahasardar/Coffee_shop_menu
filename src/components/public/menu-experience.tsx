"use client";

import Image from "next/image";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUpRight,
  Check,
  ChevronDown,
  Clock3,
  Coffee,
  ExternalLink,
  Globe2,
  Mail,
  MapPin,
  Phone,
  Search,
  Sparkles,
  Wheat,
  X,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  type CSSProperties,
  type KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  FacebookIcon,
  InstagramIcon,
  SnapchatIcon,
  TikTokIcon,
} from "./brand-icons";
import {
  clockLabel,
  LANGUAGE_META,
  MENU_LOCALES,
  normalizeLocale,
  formatMenuPrice,
  getBusinessStatus,
  type MenuItemView,
  type MenuLocale,
  normalizePublicMenu,
  resolveText,
} from "./menu-model";
import { SplashScreen } from "./splash-screen";

type PublicMenuExperienceProps = {
  initialMenu: unknown;
  /**
   * Set when a visitor returns from a category page, which carries the language
   * in the query string because locale is component state rather than a cookie.
   */
  initialLocale?: string;
  /**
   * Decided on the server from the absence of `?lang`, so the splash never
   * flashes for a visitor who already picked a language and never mismatches
   * between the server and client renders.
   */
  showSplash?: boolean;
};

export type Labels = {
  menu: string;
  visit: string;
  primaryNav: string;
  explore: string;
  findUs: string;
  heroKicker: string;
  open: string;
  closed: string;
  until: string;
  search: string;
  searchLabel: string;
  clearSearch: string;
  categories: string;
  menuTitle: string;
  menuTitleEmphasis: string;
  featuredEyebrow: string;
  featuredTitle: string;
  allItems: string;
  viewDetails: string;
  soldOut: string;
  popular: string;
  noResults: string;
  noResultsCopy: string;
  clear: string;
  emptyTitle: string;
  emptyCopy: string;
  details: string;
  closeDetails: string;
  from: string;
  options: string;
  extras: string;
  dietary: string;
  allergens: string;
  contains: string;
  unavailable: string;
  visitTitle: string;
  hours: string;
  closedDay: string;
  contact: string;
  directions: string;
  getDirections: string;
  follow: string;
  language: string;
  backToTop: string;
  madeWith: string;
  seeAll: string;
  seeAllCount: string;
  backToMenu: string;
};

export const LABELS: Record<MenuLocale, Labels> = {
  en: {
    menu: "Menu",
    visit: "Visit",
    primaryNav: "Primary navigation",
    explore: "Explore the menu",
    findUs: "Find us",
    heroKicker: "Coffee · pastry · pause",
    open: "Open now",
    closed: "Closed now",
    until: "until",
    search: "Search coffee, pastry, dessert…",
    searchLabel: "Search the menu",
    clearSearch: "Clear search",
    categories: "Menu categories",
    menuTitle: "Made for",
    menuTitleEmphasis: "this moment.",
    featuredEyebrow: "House favourites",
    featuredTitle: "A little something special",
    allItems: "Full menu",
    viewDetails: "View details for",
    soldOut: "Sold out",
    popular: "Featured",
    noResults: "Nothing matched that search",
    noResultsCopy: "Try another name, ingredient, or category.",
    clear: "Clear search",
    emptyTitle: "Today’s menu is being prepared",
    emptyCopy: "Please check back shortly for the latest selection.",
    details: "Item details",
    closeDetails: "Close details",
    from: "from",
    options: "Sizes & options",
    extras: "Available extras",
    dietary: "Good to know",
    allergens: "Allergens",
    contains: "Contains",
    unavailable: "Temporarily unavailable",
    visitTitle: "Come spend a little time with us",
    hours: "Opening hours",
    closedDay: "Closed",
    contact: "Contact",
    directions: "Find the café",
    getDirections: "Open in Maps",
    follow: "Follow along",
    language: "Language",
    backToTop: "Back to top",
    madeWith: "Coffee, made thoughtfully.",
    seeAll: "See all",
    seeAllCount: "See all {count} items",
    backToMenu: "Back to menu",
  },
  ar: {
    menu: "القائمة",
    visit: "زيارتنا",
    primaryNav: "التنقل الرئيسي",
    explore: "استكشف القائمة",
    findUs: "موقعنا",
    heroKicker: "قهوة · معجنات · استراحة",
    open: "مفتوح الآن",
    closed: "مغلق الآن",
    until: "حتى",
    search: "ابحث عن قهوة أو حلوى…",
    searchLabel: "البحث في القائمة",
    clearSearch: "مسح البحث",
    categories: "أقسام القائمة",
    menuTitle: "حضّرناه لهذه",
    menuTitleEmphasis: "اللحظة.",
    featuredEyebrow: "اختيارات المقهى",
    featuredTitle: "شيء مميز لك",
    allItems: "القائمة الكاملة",
    viewDetails: "عرض تفاصيل",
    soldOut: "نفد حالياً",
    popular: "مميز",
    noResults: "لا توجد نتائج",
    noResultsCopy: "جرّب اسماً أو مكوّناً أو قسماً آخر.",
    clear: "مسح البحث",
    emptyTitle: "نحضّر قائمة اليوم",
    emptyCopy: "عد قريباً للاطلاع على أحدث الاختيارات.",
    details: "تفاصيل الصنف",
    closeDetails: "إغلاق التفاصيل",
    from: "من",
    options: "الأحجام والخيارات",
    extras: "إضافات متاحة",
    dietary: "معلومات مهمة",
    allergens: "مسببات الحساسية",
    contains: "يحتوي على",
    unavailable: "غير متوفر مؤقتاً",
    visitTitle: "اقضِ معنا وقتاً جميلاً",
    hours: "ساعات العمل",
    closedDay: "مغلق",
    contact: "تواصل معنا",
    directions: "موقع المقهى",
    getDirections: "فتح الخريطة",
    follow: "تابعنا",
    language: "اللغة",
    backToTop: "العودة للأعلى",
    madeWith: "قهوة محضّرة بعناية.",
    seeAll: "عرض الكل",
    seeAllCount: "عرض كل الأصناف ({count})",
    backToMenu: "العودة إلى القائمة",
  },
  kmr: {
    menu: "مینو",
    visit: "سەرەدان",
    primaryNav: "لیستا سەرەکی",
    explore: "تەماشەی مینویێ بکە",
    findUs: "مە ببینە",
    heroKicker: "قەهوە · شیرینی · بێهنڤەدان",
    open: "نوکە ڤەکریە",
    closed: "نوکە دایخستیە",
    until: "هەتا",
    search: "ل قەهوێ، شیرینیان، دەسێرتان بگەڕیێ...",
    searchLabel: "ل مینویێ بگەڕیێ",
    clearSearch: "لێگەڕیانێ پاقژ بکە",
    categories: "پشکێن مینویێ",
    menuTitle: "هاتیە دروستکرن بۆ",
    menuTitleEmphasis: "ڤێ گاڤێ.",
    featuredEyebrow: "دلخوازێن مە",
    featuredTitle: "تشتەکێ بچویک یێ تایبەت",
    allItems: "هەمی مینو",
    viewDetails: "تەماشەی وردەکاریان بکە بۆ",
    soldOut: "نەمایە",
    popular: "دیارکری",
    noResults: "چ تشت ب ڤێ لێگەڕیانێ نەهاتنە دیتن",
    noResultsCopy: "ناڤەک، پێکهاتەیەک، یان پشکەکا دی تاقی بکە.",
    clear: "لێگەڕیانێ پاقژ بکە",
    emptyTitle: "مینویێ ئەڤرۆ دهێتە ئامادەکرن",
    emptyCopy:
      "هیڤیە پشتی دەمەکێ کورت سەرەدانا مە بکە بۆ دیتنا هەلبژارتنێن نوی.",
    details: "وردەکاریێن تشتان",
    closeDetails: "وردەکاریان بگرە",
    from: "ژ",
    options: "قەبارە و هەلبژارتن",
    extras: "زێدەکرنێن بەردەست",
    dietary: "باشە بهێتە زانین",
    allergens: "حەساسیەت (ئەلێرجی)",
    contains: "پێک دهێت ژ",
    unavailable: "ب شێوەیەکێ کاتی بەردەست نینە",
    visitTitle: "وەرە دەمەکێ کورت دگەل مە دەرباز بکە",
    hours: "دەمێن کارکرنێ",
    closedDay: "دایخستیە",
    contact: "پەیوەندی",
    directions: "جهێ کافێیێ ببینە",
    getDirections: "د نەخشەی دا ڤەکە",
    follow: "دویڤچوونێ بکە",
    language: "زمان",
    backToTop: "بزڤڕە سەرڤە",
    madeWith: "قەهوە، ب هویری هاتیە دروستکرن.",
    seeAll: "هەمیان ببینە",
    seeAllCount: "هەمی {count} تشتان ببینە",
    backToMenu: "زڤڕین بۆ مینوی",
  },
};

const LANGUAGE_NAMES: Record<string, string> = {
  en: "EN",
  ar: "العربية",
  kmr: "کوردی بادینی",
};

/**
 * Intl ships no Kurdish weekday data, so Badini was being formatted with
 * `ar-IQ` and the hours panel listed Arabic day names inside a Kurdish menu.
 * These are the same names the admin dictionary uses, indexed from Sunday to
 * match `OpeningDay.day`.
 */
/**
 * Cards shown per category before the rest move to the category page. Three
 * full rows on the widest grid, so the preview never ends mid-row.
 */
const CATEGORY_PREVIEW_LIMIT = 9;

const BADINI_WEEKDAYS = [
  "ئێک شەمبی",
  "دووشەمبی",
  "سێشەمبی",
  "چارشەمبی",
  "پێنچشەمبی",
  "ئینی",
  "شەمبی",
] as const;

const TAG_TRANSLATIONS: Record<string, Record<MenuLocale, string>> = {
  popular: { en: "Popular", ar: "الأكثر طلباً", kmr: "بەناڤبانگ" },
  "barista's choice": {
    en: "Barista's Choice",
    ar: "اختيار الباريستا",
    kmr: "هەلبژارتنا باریستا",
  },
  "fresh today": {
    en: "Fresh today",
    ar: "طازج اليوم",
    kmr: "ئەڤرۆ تازەیە",
  },
  new: { en: "New", ar: "جديد", kmr: "نوی" },
  spicy: { en: "Spicy", ar: "حار", kmr: "تویژ" },
};

const fallbackItemImages = [
  "/images/cappuccino.png",
  "/images/iced-latte.png",
  "/images/pistachio-croissant.png",
  "/images/tiramisu.png",
];

function safeHref(value: string | undefined, kind?: "phone" | "mail") {
  if (!value) return "";
  if (kind === "phone") return `tel:${value.replace(/[^\d+]/g, "")}`;
  if (kind === "mail") return `mailto:${value}`;
  if (/^https?:\/\//i.test(value)) return value;
  return `https://${value}`;
}

function whatsappHref(value: string | undefined) {
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  return `https://wa.me/${value.replace(/\D/g, "")}`;
}

export function animationProps(reduceMotion: boolean | null, delay = 0) {
  return reduceMotion
    ? {}
    : {
        initial: { opacity: 0, y: 18 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, margin: "-50px" },
        transition: { duration: 0.55, delay, ease: "easeOut" as const },
      };
}

function displayTag(
  value: MenuItemView["tags"][number],
  locale: MenuLocale,
  fallbackLocale: string,
) {
  const tag = resolveText(value, locale, fallbackLocale);
  return TAG_TRANSLATIONS[tag.toLocaleLowerCase("en")]?.[locale] || tag;
}

/**
 * Menu photos are already WebP, resized at upload to the largest size any
 * layout uses, and served from our own route with a one-year immutable cache.
 * Running them through Vercel's optimizer re-encodes work that is already done
 * and bills a transformation per width *per format* — which is what exhausted
 * the monthly quota. Only remote images, which we do not control, still go
 * through it.
 */
function isPreOptimizedAsset(source: string): boolean {
  return /^https?:\/\//i.test(source) || source.startsWith("/api/");
}

function DynamicMenuImage({
  src,
  fallback,
  alt,
  sizes,
  priority = false,
}: {
  src: string;
  fallback: string;
  alt: string;
  sizes: string;
  priority?: boolean;
}) {
  const [source, setSource] = useState(src || fallback);
  const [renderedSrc, setRenderedSrc] = useState(src);

  // The detail dialog reuses one instance for whichever item is opened, and a
  // useState initialiser only runs on first mount — so without this reset the
  // first item's photo stays on screen for every item opened afterwards.
  // Adjusting state during render is React's supported way to react to a
  // changed prop, and avoids the extra paint an effect would cause.
  if (src !== renderedSrc) {
    setRenderedSrc(src);
    setSource(src || fallback);
  }

  return (
    <Image
      src={source}
      alt={alt}
      fill
      sizes={sizes}
      priority={priority}
      unoptimized={isPreOptimizedAsset(source)}
      onError={() => setSource(fallback)}
    />
  );
}

function Price({
  item,
  locale,
  currency,
  prefix,
  className = "",
}: {
  item: MenuItemView;
  locale: string;
  currency: ReturnType<typeof normalizePublicMenu>["business"]["currency"];
  prefix?: string;
  className?: string;
}) {
  return (
    <div className={`pm-price ${className}`}>
      {prefix ? <span className="pm-price-prefix">{prefix}</span> : null}
      <span>{formatMenuPrice(item.price, currency, locale)}</span>
      {item.compareAtPrice && item.compareAtPrice > item.price ? (
        <del>{formatMenuPrice(item.compareAtPrice, currency, locale)}</del>
      ) : null}
    </div>
  );
}

export function ItemCard({
  item,
  index,
  locale,
  fallbackLocale,
  currency,
  labels,
  onOpen,
}: {
  item: MenuItemView;
  index: number;
  locale: MenuLocale;
  fallbackLocale: string;
  currency: ReturnType<typeof normalizePublicMenu>["business"]["currency"];
  labels: Labels;
  onOpen: (item: MenuItemView) => void;
}) {
  const reduceMotion = useReducedMotion();
  const name = resolveText(item.name, locale, fallbackLocale);
  const description = resolveText(
    item.shortDescription,
    locale,
    fallbackLocale,
  );
  const tag = item.tags[0]
    ? displayTag(item.tags[0], locale, fallbackLocale)
    : "";

  return (
    <motion.article
      className={`pm-item-card ${!item.isAvailable ? "is-sold-out" : ""}`}
      {...animationProps(reduceMotion, Math.min(index * 0.045, 0.22))}
    >
      <button
        className="pm-item-card-button"
        type="button"
        aria-label={`${labels.viewDetails} ${name}${
          item.isAvailable ? "" : ` — ${labels.soldOut}`
        }`}
        aria-haspopup="dialog"
        onClick={() => onOpen(item)}
      >
        <span className="pm-card-image">
          <DynamicMenuImage
            src={item.imageUrl}
            fallback={fallbackItemImages[index % fallbackItemImages.length]}
            alt={name}
            sizes="(max-width: 700px) 42vw, (max-width: 1100px) 33vw, 290px"
          />
          <span className="pm-card-image-shade" aria-hidden="true" />
          {!item.isAvailable ? (
            <span className="pm-sold-badge">{labels.soldOut}</span>
          ) : tag ? (
            <span className="pm-card-tag">{tag}</span>
          ) : item.isFeatured ? (
            <span className="pm-card-tag">{labels.popular}</span>
          ) : null}
        </span>
        <span className="pm-card-body">
          <span className="pm-card-copy">
            <span className="pm-card-title">{name}</span>
            {description ? (
              <span className="pm-card-description">{description}</span>
            ) : null}
          </span>
          <span className="pm-card-footer">
            <Price item={item} locale={locale} currency={currency} />
            <span className="pm-card-arrow" aria-hidden="true">
              <ArrowUpRight size={16} strokeWidth={1.8} />
            </span>
          </span>
        </span>
      </button>
    </motion.article>
  );
}

function FeaturedCard({
  item,
  index,
  locale,
  fallbackLocale,
  currency,
  labels,
  onOpen,
}: {
  item: MenuItemView;
  index: number;
  locale: MenuLocale;
  fallbackLocale: string;
  currency: ReturnType<typeof normalizePublicMenu>["business"]["currency"];
  labels: Labels;
  onOpen: (item: MenuItemView) => void;
}) {
  const reduceMotion = useReducedMotion();
  const name = resolveText(item.name, locale, fallbackLocale);
  const description = resolveText(
    item.shortDescription,
    locale,
    fallbackLocale,
  );

  return (
    <motion.article
      className={`pm-feature-card ${!item.isAvailable ? "is-sold-out" : ""}`}
      {...animationProps(reduceMotion, index * 0.08)}
    >
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`${labels.viewDetails} ${name}${
          item.isAvailable ? "" : ` — ${labels.soldOut}`
        }`}
        onClick={() => onOpen(item)}
      >
        <span className="pm-feature-image">
          <DynamicMenuImage
            src={item.imageUrl}
            fallback={fallbackItemImages[index % fallbackItemImages.length]}
            alt={name}
            sizes="(max-width: 760px) 88vw, 44vw"
          />
          <span className="pm-feature-overlay" aria-hidden="true" />
          <span className="pm-feature-number" aria-hidden="true">
            0{index + 1}
          </span>
          <span className="pm-feature-content">
            <span className="pm-feature-kicker">
              <Sparkles size={14} />
              {item.isAvailable ? labels.popular : labels.soldOut}
            </span>
            <span className="pm-feature-name">{name}</span>
            {description ? (
              <span className="pm-feature-description">{description}</span>
            ) : null}
            <span className="pm-feature-bottom">
              <Price item={item} locale={locale} currency={currency} />
              <span className="pm-round-arrow" aria-hidden="true">
                <ArrowUpRight size={19} />
              </span>
            </span>
          </span>
        </span>
      </button>
    </motion.article>
  );
}

export function ItemDialog({
  item,
  locale,
  fallbackLocale,
  currency,
  labels,
  onDismiss,
}: {
  item: MenuItemView | null;
  locale: MenuLocale;
  fallbackLocale: string;
  currency: ReturnType<typeof normalizePublicMenu>["business"]["currency"];
  labels: Labels;
  onDismiss: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (item && dialog && !dialog.open) dialog.showModal();
  }, [item]);

  if (!item) return null;

  const name = resolveText(item.name, locale, fallbackLocale);
  const fullDescription =
    resolveText(item.fullDescription, locale, fallbackLocale) ||
    resolveText(item.shortDescription, locale, fallbackLocale);

  /*
    Imported menus often carry nothing but a name, a price and a photo. The
    two-column layout then reserves half the dialog for an empty column, so a
    bare item gets a single-column card instead: the photo, then the name and
    price beneath it.
  */
  const hasDetails =
    Boolean(fullDescription) ||
    item.variations.length > 0 ||
    item.addOns.length > 0 ||
    item.dietaryLabels.length > 0 ||
    item.allergens.length > 0;

  const close = () => {
    dialogRef.current?.close();
  };

  const onDialogKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className={`pm-dialog ${hasDetails ? "" : "pm-dialog--compact"}`}
      aria-label={`${labels.details}: ${name}`}
      onClose={onDismiss}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onKeyDown={onDialogKeyDown}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <motion.div
        className={`pm-dialog-panel ${hasDetails ? "" : "pm-dialog-panel--compact"}`}
        initial={reduceMotion ? false : { opacity: 0, y: 32, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 360, damping: 34 }}
      >
        <button
          type="button"
          className="pm-dialog-close"
          onClick={close}
          aria-label={labels.closeDetails}
          autoFocus
        >
          <X size={19} />
        </button>
        <div className="pm-dialog-image">
          <DynamicMenuImage
            src={item.imageUrl}
            fallback="/images/cappuccino.png"
            alt={name}
            sizes="(max-width: 700px) 100vw, 48vw"
            priority
          />
          <div className="pm-dialog-image-wash" aria-hidden="true" />
          {!item.isAvailable ? (
            <span className="pm-dialog-status">{labels.unavailable}</span>
          ) : null}
        </div>
        <div className="pm-dialog-content">
          <div className="pm-dialog-heading">
            <div>
              {item.tags.length > 0 ? (
                <p className="pm-eyebrow">
                  {displayTag(item.tags[0], locale, fallbackLocale)}
                </p>
              ) : null}
              <h2>{name}</h2>
            </div>
            <Price
              item={item}
              locale={locale}
              currency={currency}
              prefix={item.variations.length > 0 ? labels.from : undefined}
              className="pm-dialog-price"
            />
          </div>
          {fullDescription ? (
            <p className="pm-dialog-description">{fullDescription}</p>
          ) : null}

          {item.variations.length > 0 ? (
            <div className="pm-detail-group">
              <h3>{labels.options}</h3>
              <div className="pm-option-list">
                {item.variations.map((variation) => (
                  <div className="pm-option" key={variation.id}>
                    <span>
                      {resolveText(variation.name, locale, fallbackLocale)}
                    </span>
                    <span>
                      {formatMenuPrice(variation.price, currency, locale)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {item.addOns.length > 0 ? (
            <div className="pm-detail-group">
              <h3>{labels.extras}</h3>
              <div className="pm-chip-list">
                {item.addOns.map((addOn) => (
                  <span className="pm-detail-chip" key={addOn.id}>
                    {resolveText(addOn.name, locale, fallbackLocale)}
                    {typeof addOn.price === "number" && addOn.price > 0
                      ? ` · ${formatMenuPrice(addOn.price, currency, locale)}`
                      : ""}
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          {item.dietaryLabels.length > 0 || item.allergens.length > 0 ? (
            <div className="pm-detail-facts">
              {item.dietaryLabels.length > 0 ? (
                <div>
                  <span className="pm-fact-icon">
                    <Wheat size={17} />
                  </span>
                  <span>
                    <strong>{labels.dietary}</strong>
                    {item.dietaryLabels
                      .map((label) =>
                        resolveText(label, locale, fallbackLocale),
                      )
                      .join(" · ")}
                  </span>
                </div>
              ) : null}
              {item.allergens.length > 0 ? (
                <div>
                  <span className="pm-fact-icon">i</span>
                  <span>
                    <strong>{labels.allergens}</strong>
                    {labels.contains}{" "}
                    {item.allergens
                      .map((label) =>
                        resolveText(label, locale, fallbackLocale),
                      )
                      .join(", ")}
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </motion.div>
    </dialog>
  );
}

function OpeningHoursPanel({
  hours,
  locale,
  labels,
  currentDay,
}: {
  hours: ReturnType<typeof normalizePublicMenu>["business"]["openingHours"];
  locale: MenuLocale;
  labels: Labels;
  currentDay: number;
}) {
  const dayNames = Array.from({ length: 7 }, (_, day) => {
    if (locale === "kmr") return BADINI_WEEKDAYS[day];
    const date = new Date(2024, 0, 7 + day);
    return new Intl.DateTimeFormat(locale === "ar" ? "ar-IQ" : "en-US", {
      weekday: "long",
    }).format(date);
  });

  return (
    <div className="pm-hours-list">
      {hours
        .slice()
        .sort((a, b) => ((a.day + 6) % 7) - ((b.day + 6) % 7))
        .map((row) => (
          <div
            className={`pm-hours-row ${row.day === currentDay ? "is-today" : ""}`}
            key={row.day}
          >
            <span className="pm-day">
              {row.day === currentDay ? (
                <span className="pm-today-dot" aria-hidden="true" />
              ) : null}
              {dayNames[row.day]}
            </span>
            <span>
              {row.isClosed || row.periods.length === 0
                ? labels.closedDay
                : row.periods
                    .map(
                      (period) =>
                        `${clockLabel(period.opens, locale)} – ${clockLabel(period.closes, locale, {
                            asClosingTime: true,
                          })}`,
                    )
                    .join(", ")}
            </span>
          </div>
        ))}
    </div>
  );
}

/**
 * Native `<select>` popups cannot be styled, so the three languages rendered in
 * the OS list with its own typography and highlight colour — jarring next to the
 * menu, and worse for the two right-to-left names, which the OS lays out with a
 * fallback font. This is the standard listbox pattern instead: a button that
 * owns an `aria-activedescendant` list, so the options can carry each language's
 * own script, direction and font while keyboard and screen-reader behaviour
 * stays what people expect from a select.
 */
export function LanguageMenu({
  locale,
  languages,
  label,
  reduceMotion,
  onSelect,
}: {
  locale: MenuLocale;
  languages: MenuLocale[];
  label: string;
  reduceMotion: boolean | null;
  onSelect: (next: MenuLocale) => void;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selectedIndex = Math.max(0, languages.indexOf(locale));

  const openMenu = () => {
    setActiveIndex(selectedIndex);
    setOpen(true);
  };

  const close = (returnFocus = true) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  // The list itself holds focus and drives selection through
  // aria-activedescendant, so the highlighted row has to be scrolled into view
  // by hand rather than by the browser following focus.
  useEffect(() => {
    if (!open) return;
    listRef.current?.focus();
    listRef.current
      ?.querySelectorAll<HTMLElement>("[role='option']")
      [activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex]);

  const onListKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setActiveIndex((index) => (index + 1) % languages.length);
        break;
      case "ArrowUp":
        event.preventDefault();
        setActiveIndex(
          (index) => (index - 1 + languages.length) % languages.length,
        );
        break;
      case "Home":
        event.preventDefault();
        setActiveIndex(0);
        break;
      case "End":
        event.preventDefault();
        setActiveIndex(languages.length - 1);
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        onSelect(languages[activeIndex]);
        close();
        break;
      case "Escape":
        event.preventDefault();
        close();
        break;
      case "Tab":
        setOpen(false);
        break;
      default:
        break;
    }
  };

  return (
    <div className="pm-language" ref={rootRef}>
      <button
        type="button"
        ref={triggerRef}
        className="pm-language__trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${LANGUAGE_META[locale]?.native ?? locale}`}
        onClick={() => (open ? close(false) : openMenu())}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            openMenu();
          }
        }}
      >
        <Globe2 size={16} aria-hidden="true" />
        <span className="pm-language__current" aria-hidden="true">
          {LANGUAGE_NAMES[locale] || locale.toUpperCase()}
        </span>
        <ChevronDown
          size={13}
          aria-hidden="true"
          className="pm-language__chevron"
        />
      </button>

      <AnimatePresence>
        {open ? (
          <motion.ul
            ref={listRef}
            className="pm-language__menu"
            role="listbox"
            tabIndex={-1}
            aria-label={label}
            aria-activedescendant={`pm-language-option-${languages[activeIndex]}`}
            onKeyDown={onListKeyDown}
            initial={
              reduceMotion ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.96 }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              reduceMotion ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.96 }
            }
            transition={{
              duration: reduceMotion ? 0.01 : 0.18,
              ease: [0.22, 1, 0.36, 1],
            }}
          >
            {languages.map((language, index) => {
              const meta = LANGUAGE_META[language];
              const isSelected = language === locale;
              return (
                <li
                  key={language}
                  id={`pm-language-option-${language}`}
                  role="option"
                  aria-selected={isSelected}
                  className="pm-language__option"
                  data-active={index === activeIndex || undefined}
                  data-selected={isSelected || undefined}
                  onClick={() => {
                    onSelect(language);
                    close();
                  }}
                  onMouseEnter={() => setActiveIndex(index)}
                >
                  <span
                    className="pm-language__native"
                    lang={meta?.lang ?? language}
                    dir={meta?.dir ?? "ltr"}
                  >
                    {meta?.native ?? language.toUpperCase()}
                  </span>
                  <span className="pm-language__latin">
                    {meta?.latin ?? ""}
                  </span>
                  <Check
                    size={15}
                    aria-hidden="true"
                    className="pm-language__check"
                  />
                </li>
              );
            })}
          </motion.ul>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/**
 * Shared by the menu and the category page. The hrefs are props because the
 * menu links to in-page anchors while the category page has to navigate home
 * first, and the credit must not drift between the two.
 */
export function SiteFooter({
  name,
  labels,
  publishedAt,
  logoUrl,
  brandHref,
  menuHref,
  visitHref,
  backToTopHref,
}: {
  name: string;
  labels: Labels;
  publishedAt?: string | null;
  logoUrl?: string;
  brandHref: string;
  menuHref: string;
  visitHref: string;
  backToTopHref?: string;
}) {
  const year =
    (publishedAt ? new Date(publishedAt).getFullYear() : 0) ||
    new Date().getFullYear();

  return (
    <footer className="pm-footer">
      <div className="pm-footer__top">
        <div className="pm-footer__brand">
          {/* The café's own mark when there is one; the coffee cup is only a
              stand-in for menus that have not uploaded a logo. */}
          <div
            className={`pm-footer-mark ${logoUrl ? "pm-footer-mark--image" : ""}`}
            aria-hidden="true"
          >
            {logoUrl ? (
              <Image
                src={logoUrl}
                alt=""
                fill
                sizes="46px"
                unoptimized={isPreOptimizedAsset(logoUrl)}
              />
            ) : (
              <Coffee size={23} strokeWidth={1.35} />
            )}
          </div>
          <div>
            <Link href={brandHref} className="pm-footer__name">
              {name}
            </Link>
            <p>{labels.madeWith}</p>
          </div>
        </div>
        <nav className="pm-footer__links" aria-label={labels.primaryNav}>
          <Link href={menuHref}>{labels.menu}</Link>
          <Link href={visitHref}>{labels.visit}</Link>
          {backToTopHref ? (
            <Link href={backToTopHref} className="pm-footer__top-link">
              {labels.backToTop}
              <ArrowDown className="pm-arrow-up" size={14} aria-hidden="true" />
            </Link>
          ) : null}
        </nav>
      </div>

      <div className="pm-footer__bar">
        <span>
          © {year} {name}
        </span>
        {/*
          The credit stays in Latin script in every locale: it is a personal
          name and a handle, so transliterating it would break the link between
          what is shown and the account it points at.
        */}
        <span className="pm-footer__credit" dir="ltr">
          Developed by
          <a
            className="pm-footer__credit-link"
            href="https://instagram.com/taha._.sardar"
            target="_blank"
            rel="noopener noreferrer"
          >
            <InstagramIcon size={14} />
            Taha Sardar
            <span className="pm-footer__handle">@taha._.sardar</span>
          </a>
        </span>
      </div>
    </footer>
  );
}

export function PublicMenuExperience({
  initialMenu,
  initialLocale,
  showSplash = false,
}: PublicMenuExperienceProps) {
  const menu = useMemo(() => normalizePublicMenu(initialMenu), [initialMenu]);
  const [locale, setLocale] = useState<MenuLocale>(() => {
    const configured = menu.business.defaultLanguage;
    return (
      normalizeLocale(initialLocale) ?? normalizeLocale(configured) ?? "kmr"
    );
  });
  const [splashOpen, setSplashOpen] = useState(showSplash);

  const chooseSplashLocale = (next: MenuLocale) => {
    setLocale(next);
    setSplashOpen(false);
    // Writing the choice into the URL means a reload, a share, or a return trip
    // from a category page skips the splash and keeps the language, without
    // needing a cookie or storage read that could disagree with the server.
    window.history.replaceState(null, "", `/?lang=${next}`);
  };
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState(
    menu.categories[0]?.id || "",
  );
  const [selectedItem, setSelectedItem] = useState<MenuItemView | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const reduceMotion = useReducedMotion();
  const categoryBarRef = useRef<HTMLDivElement>(null);

  const labels = LABELS[locale];
  const direction = locale === "en" ? "ltr" : "rtl";
  const fallbackLocale = menu.business.defaultLanguage || "en";
  const name = resolveText(menu.business.name, locale, fallbackLocale);
  const shortDescription = resolveText(
    menu.business.shortDescription,
    locale,
    fallbackLocale,
  );
  const about = resolveText(menu.business.about, locale, fallbackLocale);
  const address = resolveText(menu.business.address, locale, fallbackLocale);
  const status = getBusinessStatus(
    menu.business.openingHours,
    menu.business.timezone,
  );

  useEffect(() => {
    const saved = window.localStorage.getItem("cafe-menu-locale");
    const timer = window.setTimeout(() => {
      const restored = normalizeLocale(saved);
      if (restored) setLocale(restored);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    window.localStorage.setItem("cafe-menu-locale", locale);
  }, [locale]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 92);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const normalizedQuery = query.trim().toLocaleLowerCase(locale);
  const filteredByCategory = useMemo(() => {
    const values = new Map<string, MenuItemView[]>();
    menu.categories.forEach((category) => {
      const categoryText = [
        resolveText(category.name, locale, fallbackLocale),
        resolveText(category.description, locale, fallbackLocale),
      ]
        .join(" ")
        .toLocaleLowerCase(locale);
      const matchingItems = menu.items.filter((item) => {
        if (item.categoryId !== category.id) return false;
        if (!normalizedQuery) return true;
        const searchable = [
          resolveText(item.name, locale, fallbackLocale),
          resolveText(item.shortDescription, locale, fallbackLocale),
          ...item.tags.map((tag) => resolveText(tag, locale, fallbackLocale)),
          ...item.dietaryLabels.map((label) =>
            resolveText(label, locale, fallbackLocale),
          ),
        ]
          .join(" ")
          .toLocaleLowerCase(locale);
        return (
          searchable.includes(normalizedQuery) ||
          categoryText.includes(normalizedQuery)
        );
      });
      if (matchingItems.length > 0) values.set(category.id, matchingItems);
    });
    return values;
  }, [fallbackLocale, locale, menu.categories, menu.items, normalizedQuery]);

  const visibleCategories = useMemo(
    () =>
      menu.categories.filter((category) => filteredByCategory.has(category.id)),
    [filteredByCategory, menu.categories],
  );
  const visibleCategoryIds = useMemo(
    () => visibleCategories.map((category) => category.id),
    [visibleCategories],
  );
  const featured = menu.items
    .filter((item) => item.isFeatured)
    .filter((item) => {
      if (!normalizedQuery) return true;
      return Array.from(filteredByCategory.values()).some((items) =>
        items.some((match) => match.id === item.id),
      );
    })
    .slice(0, 3);

  useEffect(() => {
    const sections = visibleCategoryIds
      .map((categoryId) =>
        document.getElementById(`menu-category-${categoryId}`),
      )
      .filter((section): section is HTMLElement => Boolean(section));
    if (sections.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible) {
          const id = visible.target.id.replace("menu-category-", "");
          setActiveCategory(id);
          const tab = document.querySelector<HTMLElement>(
            `[data-category-tab="${CSS.escape(id)}"]`,
          );
          tab?.scrollIntoView({
            behavior: reduceMotion ? "auto" : "smooth",
            block: "nearest",
            inline: "center",
          });
        }
      },
      { rootMargin: "-28% 0px -58% 0px", threshold: [0, 0.1, 0.3] },
    );
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [reduceMotion, visibleCategoryIds]);

  const displayedActiveCategory = visibleCategoryIds.includes(activeCategory)
    ? activeCategory
    : visibleCategoryIds[0] || "";

  const scrollToCategory = (id: string) => {
    setActiveCategory(id);
    document.getElementById(`menu-category-${id}`)?.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "start",
    });
  };

  const languages = Array.from(
    new Set(
      [
        menu.business.defaultLanguage,
        ...menu.business.languages,
        ...MENU_LOCALES,
      ]
        .map((language) => normalizeLocale(language))
        .filter((language): language is MenuLocale => Boolean(language)),
    ),
  );

  const themeStyle = {
    "--pm-primary": menu.business.primaryColor,
    "--pm-accent": menu.business.accentColor,
  } as CSSProperties;

  const hasMenu = menu.categories.length > 0 && menu.items.length > 0;
  const hasContacts =
    menu.business.contacts.phone ||
    menu.business.contacts.whatsapp ||
    menu.business.contacts.email ||
    menu.business.contacts.website;
  const hasSocial =
    menu.business.contacts.instagram ||
    menu.business.contacts.facebook ||
    menu.business.contacts.snapchat ||
    menu.business.contacts.tiktok;

  return (
    <div
      className="public-menu"
      style={themeStyle}
      dir={direction}
      lang={locale === "kmr" ? "kmr-Arab" : locale}
    >
      <AnimatePresence>
        {splashOpen ? (
          <SplashScreen
            name={name}
            logoUrl={menu.business.logoUrl}
            languages={languages}
            onSelect={chooseSplashLocale}
          />
        ) : null}
      </AnimatePresence>

      <header className={`pm-header ${scrolled ? "is-compact" : ""}`}>
        <a className="pm-brand" href="#top" aria-label={`${name} — home`}>
          {menu.business.logoUrl ? (
            <span className="pm-brand-logo pm-brand-logo-image">
              <Image
                src={menu.business.logoUrl}
                alt=""
                fill
                loading="eager"
                sizes="42px"
                unoptimized={isPreOptimizedAsset(menu.business.logoUrl)}
              />
            </span>
          ) : (
            <span className="pm-brand-logo" aria-hidden="true">
              <Coffee size={20} strokeWidth={1.6} />
            </span>
          )}
          <span className="pm-brand-name">{name}</span>
        </a>
        <nav className="pm-header-links" aria-label={labels.primaryNav}>
          <a href="#menu">{labels.menu}</a>
          <a href="#visit">{labels.visit}</a>
        </nav>
        <LanguageMenu
          locale={locale}
          languages={languages}
          label={labels.language}
          reduceMotion={reduceMotion}
          onSelect={setLocale}
        />
      </header>

      <main>
        <section className="pm-hero" id="top" aria-labelledby="hero-title">
          <div className="pm-hero-media" aria-hidden="true">
            <DynamicMenuImage
              src={menu.business.coverUrl}
              fallback="/images/cafe-hero.png"
              alt=""
              sizes="100vw"
              priority
            />
          </div>
          <div className="pm-hero-scrim" aria-hidden="true" />
          <div className="pm-hero-grain" aria-hidden="true" />
          <motion.div
            className="pm-hero-content"
            initial={reduceMotion ? false : { opacity: 0, y: 22 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
          >
            <motion.div
              className="pm-hero-mark"
              initial={reduceMotion ? false : { opacity: 0, scale: 0.88 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.08, duration: 0.6 }}
              aria-hidden="true"
            >
              {menu.business.logoUrl ? (
                <Image
                  src={menu.business.logoUrl}
                  alt=""
                  fill
                  loading="eager"
                  sizes="76px"
                  unoptimized={isPreOptimizedAsset(menu.business.logoUrl)}
                />
              ) : (
                <>
                  <span className="pm-mark-line" />
                  <Coffee size={31} strokeWidth={1.25} />
                  <span className="pm-mark-line" />
                </>
              )}
            </motion.div>
            <div
              className={`pm-open-pill ${status.isOpen ? "is-open" : "is-closed"}`}
            >
              <span aria-hidden="true" />
              {status.isOpen ? labels.open : labels.closed}
              {status.isOpen && status.closes
                ? ` · ${labels.until} ${clockLabel(status.closes, locale, {
                    asClosingTime: true,
                  })}`
                : ""}
            </div>
            <p className="pm-hero-overline">
              <span />
              {labels.heroKicker}
            </p>
            <h1 id="hero-title">{name}</h1>
            {shortDescription ? (
              <p className="pm-hero-description">{shortDescription}</p>
            ) : null}
            <div className="pm-hero-actions">
              <a className="pm-button pm-button-light" href="#menu">
                {labels.explore}
                <ArrowDown size={17} />
              </a>
              {(address || menu.business.contacts.maps) && (
                <a className="pm-button pm-button-ghost" href="#visit">
                  <MapPin size={17} />
                  {labels.findUs}
                </a>
              )}
            </div>
          </motion.div>
          <a className="pm-scroll-cue" href="#menu" aria-label={labels.explore}>
            <span>{labels.menu}</span>
            <i>
              <ArrowDown size={16} />
            </i>
          </a>
        </section>

        <section className="pm-menu-section" id="menu">
          <div className="pm-menu-intro">
            <motion.div
              className="pm-section-heading"
              {...animationProps(reduceMotion)}
            >
              <p className="pm-eyebrow">{labels.allItems}</p>
              <h2>
                {labels.menuTitle} <em>{labels.menuTitleEmphasis}</em>
              </h2>
            </motion.div>
            <motion.div
              className="pm-search-wrap"
              {...animationProps(reduceMotion, 0.08)}
            >
              <Search size={20} aria-hidden="true" />
              <label className="pm-sr-only" htmlFor="menu-search">
                {labels.searchLabel}
              </label>
              <input
                id="menu-search"
                type="search"
                inputMode="search"
                autoComplete="off"
                placeholder={labels.search}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <AnimatePresence>
                {query ? (
                  <motion.button
                    type="button"
                    className="pm-search-clear"
                    aria-label={labels.clearSearch}
                    onClick={() => setQuery("")}
                    initial={{ opacity: 0, scale: 0.7 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.7 }}
                  >
                    <X size={15} />
                  </motion.button>
                ) : null}
              </AnimatePresence>
            </motion.div>
          </div>

          {hasMenu ? (
            <>
              <div className="pm-category-sticky" ref={categoryBarRef}>
                <nav className="pm-category-nav" aria-label={labels.categories}>
                  {visibleCategories.map((category) => (
                    <button
                      key={category.id}
                      type="button"
                      data-category-tab={category.id}
                      aria-current={
                        displayedActiveCategory === category.id
                          ? "true"
                          : undefined
                      }
                      className={
                        displayedActiveCategory === category.id
                          ? "is-active"
                          : ""
                      }
                      onClick={() => scrollToCategory(category.id)}
                    >
                      {resolveText(category.name, locale, fallbackLocale)}
                    </button>
                  ))}
                </nav>
              </div>

              {featured.length > 0 ? (
                <section
                  className="pm-featured"
                  aria-labelledby="featured-heading"
                >
                  <motion.div
                    className="pm-featured-heading"
                    {...animationProps(reduceMotion)}
                  >
                    <div>
                      <p className="pm-eyebrow">{labels.featuredEyebrow}</p>
                      <h2 id="featured-heading">{labels.featuredTitle}</h2>
                    </div>
                  </motion.div>
                  <div className="pm-feature-grid">
                    {featured.map((item, index) => (
                      <FeaturedCard
                        key={item.id}
                        item={item}
                        index={index}
                        locale={locale}
                        fallbackLocale={fallbackLocale}
                        currency={menu.business.currency}
                        labels={labels}
                        onOpen={setSelectedItem}
                      />
                    ))}
                  </div>
                </section>
              ) : null}

              <div className="pm-category-sections">
                {visibleCategories.map((category, categoryIndex) => {
                  const categoryItems =
                    filteredByCategory.get(category.id) || [];
                  /*
                    A long category would otherwise bury every category below
                    it, so the menu shows a preview row and sends the rest to
                    the category page. While a search is running the cap is
                    lifted: those items are matches the visitor asked for, and
                    the category page does not carry the query.
                  */
                  const isTruncated =
                    !normalizedQuery &&
                    categoryItems.length > CATEGORY_PREVIEW_LIMIT;
                  const shownItems = isTruncated
                    ? categoryItems.slice(0, CATEGORY_PREVIEW_LIMIT)
                    : categoryItems;
                  const description = resolveText(
                    category.description,
                    locale,
                    fallbackLocale,
                  );
                  return (
                    <section
                      className="pm-category-section"
                      id={`menu-category-${category.id}`}
                      key={category.id}
                      aria-labelledby={`category-heading-${category.id}`}
                    >
                      <motion.div
                        className="pm-category-heading"
                        {...animationProps(reduceMotion)}
                      >
                        <div className="pm-category-count" aria-hidden="true">
                          {String(categoryIndex + 1).padStart(2, "0")}
                        </div>
                        <div>
                          <h2 id={`category-heading-${category.id}`}>
                            {resolveText(category.name, locale, fallbackLocale)}
                          </h2>
                          {description ? <p>{description}</p> : null}
                        </div>
                        <span className="pm-category-rule" aria-hidden="true" />
                        <span className="pm-category-total">
                          {categoryItems.length}
                        </span>
                        {/*
                          The locale lives in component state rather than the
                          URL, so it is carried across the navigation by hand —
                          without it the category page would reopen in the
                          menu's default language.
                        */}
                        <Link
                          className="pm-category-see-all"
                          href={`/category/${encodeURIComponent(category.id)}?lang=${locale}`}
                          aria-label={`${labels.seeAll} — ${resolveText(
                            category.name,
                            locale,
                            fallbackLocale,
                          )}`}
                        >
                          {labels.seeAll}
                          <ArrowUpRight size={14} aria-hidden="true" />
                        </Link>
                      </motion.div>
                      <div className="pm-item-grid">
                        {shownItems.map((item, index) => (
                          <ItemCard
                            key={item.id}
                            item={item}
                            index={index}
                            locale={locale}
                            fallbackLocale={fallbackLocale}
                            currency={menu.business.currency}
                            labels={labels}
                            onOpen={setSelectedItem}
                          />
                        ))}
                      </div>
                      {isTruncated ? (
                        // Repeated below the grid: after nine cards the link in
                        // the heading is well off screen.
                        <Link
                          className="pm-category-more"
                          href={`/category/${encodeURIComponent(category.id)}?lang=${locale}`}
                        >
                          {labels.seeAllCount.replace(
                            "{count}",
                            String(categoryItems.length),
                          )}
                          <ArrowUpRight size={15} aria-hidden="true" />
                        </Link>
                      ) : null}
                    </section>
                  );
                })}

                {visibleCategories.length === 0 ? (
                  <div className="pm-empty-state" role="status">
                    <span>
                      <Search size={24} />
                    </span>
                    <h2>{labels.noResults}</h2>
                    <p>{labels.noResultsCopy}</p>
                    <button type="button" onClick={() => setQuery("")}>
                      {labels.clear}
                    </button>
                  </div>
                ) : null}
              </div>
            </>
          ) : (
            <div className="pm-empty-state pm-empty-menu" role="status">
              <span>
                <Coffee size={25} />
              </span>
              <h2>{labels.emptyTitle}</h2>
              <p>{labels.emptyCopy}</p>
            </div>
          )}
        </section>

        <section className="pm-visit" id="visit">
          <div className="pm-visit-intro">
            <motion.div {...animationProps(reduceMotion)}>
              <p className="pm-eyebrow">{labels.visit}</p>
              <h2>{labels.visitTitle}</h2>
            </motion.div>
            {/* The stock blurb is gone; only a description the owner actually
                wrote is shown, so this stays empty until Business is filled in. */}
            {about ? (
              <motion.p {...animationProps(reduceMotion, 0.08)}>
                {about}
              </motion.p>
            ) : null}
          </div>

          <div className="pm-visit-grid">
            <motion.section
              className="pm-info-card pm-hours-card"
              aria-labelledby="hours-heading"
              {...animationProps(reduceMotion)}
            >
              <div className="pm-info-card-heading">
                <span>
                  <Clock3 size={19} />
                </span>
                <div>
                  <p className="pm-card-label">{labels.hours}</p>
                  <h3 id="hours-heading">
                    {status.isOpen ? labels.open : labels.closed}
                  </h3>
                </div>
              </div>
              <OpeningHoursPanel
                hours={menu.business.openingHours}
                locale={locale}
                labels={labels}
                currentDay={status.day}
              />
            </motion.section>

            <motion.section
              className="pm-location-card"
              aria-label={labels.directions}
              {...animationProps(reduceMotion, 0.06)}
            >
              <div className="pm-map-pattern" aria-hidden="true">
                <span className="pm-map-road pm-road-one" />
                <span className="pm-map-road pm-road-two" />
                <span className="pm-map-road pm-road-three" />
                <i className="pm-map-pin">
                  <MapPin size={23} />
                </i>
              </div>
              <div className="pm-location-content">
                <span className="pm-location-icon">
                  <MapPin size={19} />
                </span>
                <p className="pm-card-label">{labels.directions}</p>
                <h3 id="location-heading">{name}</h3>
                {address ? <p>{address}</p> : null}
                {menu.business.contacts.maps ? (
                  <a
                    href={safeHref(menu.business.contacts.maps)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {labels.getDirections}
                    <ArrowUpRight size={16} />
                  </a>
                ) : null}
              </div>
            </motion.section>

            {hasContacts || hasSocial ? (
              <motion.section
                className="pm-info-card pm-contact-card"
                aria-labelledby="contact-heading"
                {...animationProps(reduceMotion, 0.12)}
              >
                <div className="pm-info-card-heading">
                  <span>
                    <Phone size={18} />
                  </span>
                  <div>
                    <p className="pm-card-label">{labels.contact}</p>
                    <h3 id="contact-heading">{labels.follow}</h3>
                  </div>
                </div>
                <div className="pm-contact-links">
                  {menu.business.contacts.phone ? (
                    <a href={safeHref(menu.business.contacts.phone, "phone")}>
                      <Phone size={17} />
                      <span>{menu.business.contacts.phone}</span>
                      <ArrowUpRight size={15} />
                    </a>
                  ) : null}
                  {menu.business.contacts.whatsapp ? (
                    <a
                      href={whatsappHref(menu.business.contacts.whatsapp)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <span className="pm-wa-icon">W</span>
                      <span>WhatsApp</span>
                      <ArrowUpRight size={15} />
                    </a>
                  ) : null}
                  {menu.business.contacts.email ? (
                    <a href={safeHref(menu.business.contacts.email, "mail")}>
                      <Mail size={17} />
                      <span>{menu.business.contacts.email}</span>
                      <ArrowUpRight size={15} />
                    </a>
                  ) : null}
                  {menu.business.contacts.website ? (
                    <a
                      href={safeHref(menu.business.contacts.website)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <Globe2 size={17} />
                      <span>{menu.business.contacts.website}</span>
                      <ExternalLink size={14} />
                    </a>
                  ) : null}
                </div>
                {hasSocial ? (
                  <div className="pm-contact-links pm-contact-links--social">
                    {menu.business.contacts.instagram ? (
                      <a
                        href={safeHref(menu.business.contacts.instagram)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <InstagramIcon size={17} />
                        <span>Instagram</span>
                        <ArrowUpRight size={15} />
                      </a>
                    ) : null}
                    {menu.business.contacts.snapchat ? (
                      <a
                        href={safeHref(menu.business.contacts.snapchat)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <SnapchatIcon size={17} />
                        <span>Snapchat</span>
                        <ArrowUpRight size={15} />
                      </a>
                    ) : null}
                    {menu.business.contacts.tiktok ? (
                      <a
                        href={safeHref(menu.business.contacts.tiktok)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <TikTokIcon size={17} />
                        <span>TikTok</span>
                        <ArrowUpRight size={15} />
                      </a>
                    ) : null}
                    {menu.business.contacts.facebook ? (
                      <a
                        href={safeHref(menu.business.contacts.facebook)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <FacebookIcon size={17} />
                        <span>Facebook</span>
                        <ArrowUpRight size={15} />
                      </a>
                    ) : null}
                  </div>
                ) : null}
              </motion.section>
            ) : null}
          </div>
        </section>
      </main>

      <SiteFooter
        name={name}
        labels={labels}
        publishedAt={menu.publishedAt}
        logoUrl={menu.business.logoUrl}
        brandHref="#top"
        menuHref="#menu"
        visitHref="#visit"
        backToTopHref="#top"
      />

      <ItemDialog
        item={selectedItem}
        locale={locale}
        fallbackLocale={fallbackLocale}
        currency={menu.business.currency}
        labels={labels}
        onDismiss={() => setSelectedItem(null)}
      />
    </div>
  );
}

export function PublicMenuSkeleton() {
  return (
    <div className="public-menu pm-skeleton-page" aria-busy="true">
      <span className="pm-sr-only">Loading menu</span>
      <div className="pm-skeleton-hero pm-shimmer" />
      <div className="pm-skeleton-content">
        <div className="pm-skeleton-title pm-shimmer" />
        <div className="pm-skeleton-search pm-shimmer" />
        <div className="pm-skeleton-grid">
          {Array.from({ length: 6 }, (_, index) => (
            <div className="pm-skeleton-card pm-shimmer" key={index} />
          ))}
        </div>
      </div>
    </div>
  );
}
