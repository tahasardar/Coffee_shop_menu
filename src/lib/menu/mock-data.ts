import { publicMenuSchema } from "./schemas";
import { createDraftFromPublic } from "./sanitize";

/**
 * A complete local menu used in development, tests, and as the friendly
 * bootstrap state before a Drive publication ID is configured.
 */
export const mockMenu = publicMenuSchema.parse({
  schemaVersion: 1,
  revision: 1,
  publishedAt: "2026-07-30T09:00:00.000Z",
  business: {
    name: {
      en: "Daily Dose Cafe",
      ar: "مقهى ديلي دوز",
      ku: "کافێی دەیلی دۆز",
    },
    shortDescription: {
      en: "Your daily coffee, fresh pastry, and a welcoming pause in Duhok.",
      ar: "قهوتك اليومية، ومعجنات طازجة، واستراحة دافئة في دهوك.",
      ku: "قاوەی ڕۆژانەت، شیرینیی تازە و پشوویەکی خۆش لە دهۆک.",
    },
    about: {
      en: "Daily Dose Cafe brings carefully made coffee, fresh pastries, and easygoing hospitality to Shakhke every day.",
      ar: "يقدّم مقهى ديلي دوز قهوة محضّرة بعناية ومعجنات طازجة وضيافة دافئة يومياً في شاخكي.",
      ku: "کافێی دەیلی دۆز هەموو ڕۆژێک قاوەی بە وردی ئامادەکراو، شیرینیی تازە و میواندارییەکی خۆش لە شاخکێ پێشکەش دەکات.",
    },
    logoFileId: null,
    logoUrl: "/images/daily-dose-logo.png",
    coverFileId: null,
    coverUrl: "/images/cafe-hero.png",
    timezone: "Asia/Baghdad",
    currency: {
      code: "IQD",
      symbol: "د.ع",
      symbolPosition: "after",
      decimalDigits: 0,
    },
    theme: {
      preset: "modern-coffee",
      primaryColor: "#5C3A2E",
      accentColor: "#C9904D",
      appearance: "light",
    },
    contacts: {
      phone: "+9647502315086",
    },
    address: {
      displayText:
        "Duhok, Shakhke, opposite Khanke Fish Restaurant",
      googleMapsUrl:
        "https://maps.google.com/?q=Duhok%2C+Shakhke%2C+opposite+Khanke+Fish+Restaurant",
    },
    openingHours: [
      {
        day: 0,
        isClosed: false,
        periods: [{ opens: "08:00", closes: "01:00" }],
      },
      {
        day: 1,
        isClosed: false,
        periods: [{ opens: "08:00", closes: "01:00" }],
      },
      {
        day: 2,
        isClosed: false,
        periods: [{ opens: "08:00", closes: "01:00" }],
      },
      {
        day: 3,
        isClosed: false,
        periods: [{ opens: "08:00", closes: "01:00" }],
      },
      {
        day: 4,
        isClosed: false,
        periods: [{ opens: "08:00", closes: "01:00" }],
      },
      {
        day: 5,
        isClosed: false,
        periods: [{ opens: "08:00", closes: "01:00" }],
      },
      {
        day: 6,
        isClosed: false,
        periods: [{ opens: "08:00", closes: "01:00" }],
      },
    ],
    defaultLanguage: "en",
    languages: ["en", "kmr", "ar"],
  },
  categories: [
    {
      id: "44ae8a5d-9495-4a68-9495-b8756522634a",
      name: { en: "Coffee", ar: "قهوة", ku: "قاوە" },
      description: {
        en: "Espresso classics and slow seasonal sips.",
        ar: "كلاسيكيات الإسبريسو ومشروبات موسمية.",
        ku: "ئێسپرێسۆی کلاسیک و خواردنەوەی وەرزی.",
      },
      imageFileId: null,
      imageUrl: "/images/cappuccino.png",
      sortOrder: 0,
    },
    {
      id: "73cc8829-8758-4f3d-8a51-a4389417df62",
      name: { en: "Cold Drinks", ar: "مشروبات باردة", ku: "خواردنەوەی سارد" },
      description: {
        en: "Bright, refreshing, and made to linger over.",
        ar: "منعشة ومحضّرة لتستمتع بها على مهل.",
        ku: "سارد و تازە، بۆ ئەوەی بە هێواشی چێژی لێ ببینیت.",
      },
      imageFileId: null,
      imageUrl: "/images/iced-latte.png",
      sortOrder: 1,
    },
    {
      id: "d52dbed7-8f33-4d8c-bd05-234b276aa4ac",
      name: { en: "Bakery & Sweets", ar: "مخبوزات وحلويات", ku: "شیرینی و نان" },
      description: {
        en: "Baked this morning, best enjoyed today.",
        ar: "مخبوزة هذا الصباح، والأفضل الاستمتاع بها اليوم.",
        ku: "ئەم بەیانییە پێکراوە و ئەمڕۆ زۆرتر خۆشە.",
      },
      imageFileId: null,
      imageUrl: "/images/pistachio-croissant.png",
      sortOrder: 2,
    },
  ],
  items: [
    {
      id: "fb9b272a-9d72-41ca-b7e5-07f5404541aa",
      categoryId: "44ae8a5d-9495-4a68-9495-b8756522634a",
      name: { en: "Silk Cappuccino", ar: "كابتشينو حريري", ku: "کاپوچینۆی نەرم" },
      shortDescription: {
        en: "Double espresso with glossy steamed milk.",
        ar: "إسبريسو مزدوج مع حليب مبخر بقوام حريري.",
        ku: "دوو ئێسپرێسۆ لەگەڵ شیری هەڵمکراوی نەرم.",
      },
      fullDescription: {
        en: "A balanced house espresso, textured milk, and a dusting of cocoa.",
      },
      price: 5_000,
      compareAtPrice: null,
      imageFileId: null,
      imageUrl: "/images/cappuccino.png",
      galleryFileIds: [],
      galleryUrls: [],
      tags: ["Popular"],
      dietaryLabels: ["Vegetarian", "Halal"],
      allergens: ["Milk"],
      variations: [
        {
          id: "5866a242-87e5-4208-aa9f-9d35c5812eb3",
          name: { en: "Regular", ar: "عادي", ku: "ئاسایی" },
          price: 5_000,
        },
        {
          id: "eb9de923-117c-4490-8671-4c93b96efcf6",
          name: { en: "Large", ar: "كبير", ku: "گەورە" },
          price: 6_000,
        },
      ],
      addOns: [
        {
          id: "b1282ba1-0687-4e12-8980-17d78bcc7ccc",
          name: { en: "Extra espresso", ar: "جرعة إسبريسو إضافية", ku: "ئێسپرێسۆی زیادە" },
          price: 1_000,
        },
      ],
      isAvailable: true,
      isFeatured: true,
      sortOrder: 0,
    },
    {
      id: "71a5e280-412f-4089-8d2c-ddfcb4931133",
      categoryId: "73cc8829-8758-4f3d-8a51-a4389417df62",
      name: { en: "Date Iced Latte", ar: "لاتيه مثلج بالتمر", ku: "لاتێی سارد بە خورما" },
      shortDescription: {
        en: "Cold espresso, milk, and naturally sweet date syrup.",
        ar: "إسبريسو بارد وحليب وشراب تمر طبيعي.",
        ku: "ئێسپرێسۆی سارد و شیر و شیرەی خورمای سروشتی.",
      },
      fullDescription: {},
      price: 6_500,
      compareAtPrice: null,
      imageFileId: null,
      imageUrl: "/images/iced-latte.png",
      galleryFileIds: [],
      galleryUrls: [],
      tags: ["Barista's Choice"],
      dietaryLabels: ["Vegetarian", "Halal"],
      allergens: ["Milk"],
      variations: [],
      addOns: [],
      isAvailable: true,
      isFeatured: true,
      sortOrder: 0,
    },
    {
      id: "a26c10b1-65fc-4f3b-b217-03fb3ae13aa5",
      categoryId: "d52dbed7-8f33-4d8c-bd05-234b276aa4ac",
      name: { en: "Pistachio Croissant", ar: "كرواسون بالفستق", ku: "کرواسانی فستق" },
      shortDescription: {
        en: "Flaky butter pastry with roasted pistachio cream.",
        ar: "عجينة زبدية هشة مع كريمة الفستق المحمّص.",
        ku: "شیرینی کرەیی لەگەڵ کرێمی فستقی برژاو.",
      },
      fullDescription: {},
      price: 5_500,
      compareAtPrice: null,
      imageFileId: null,
      imageUrl: "/images/pistachio-croissant.png",
      galleryFileIds: [],
      galleryUrls: [],
      tags: ["Fresh today"],
      dietaryLabels: ["Vegetarian", "Halal"],
      allergens: ["Gluten", "Milk", "Egg", "Tree nuts"],
      variations: [],
      addOns: [],
      isAvailable: true,
      isFeatured: false,
      sortOrder: 0,
    },
    {
      id: "043b8163-dbc7-44c0-8b2c-b94008967c9f",
      categoryId: "d52dbed7-8f33-4d8c-bd05-234b276aa4ac",
      name: { en: "Cardamom Tiramisu", ar: "تيراميسو بالهيل", ku: "تیرامیسوی هێل" },
      shortDescription: {
        en: "Espresso-soaked layers with mascarpone and green cardamom.",
        ar: "طبقات مشبعة بالإسبريسو مع الماسكاربوني والهيل الأخضر.",
        ku: "چینە ئێسپرێسۆییەکان لەگەڵ ماسکارپۆنە و هێلی سەوز.",
      },
      fullDescription: {},
      price: 7_000,
      compareAtPrice: 8_000,
      imageFileId: null,
      imageUrl: "/images/tiramisu.png",
      galleryFileIds: [],
      galleryUrls: [],
      tags: ["New"],
      dietaryLabels: ["Vegetarian", "Halal"],
      allergens: ["Gluten", "Milk", "Egg"],
      variations: [],
      addOns: [],
      isAvailable: false,
      isFeatured: false,
      sortOrder: 1,
    },
  ],
});

export const defaultMenu = mockMenu;

export const mockDraftMenu = createDraftFromPublic(
  mockMenu,
  new Date("2026-07-30T09:00:00.000Z"),
);

type MenuContent = {
  categories: ReadonlyArray<{ id: string; name: Record<string, string> }>;
  items: ReadonlyArray<{
    id: string;
    name: Record<string, string>;
    price: number;
  }>;
};

function stableLocalizedText(value: Record<string, string>): string {
  return Object.keys(value)
    .sort()
    .map((locale) => `${locale}=${value[locale]}`)
    .join("");
}

/**
 * Identity of a menu's visible content, independent of key order or entry
 * order.
 */
function menuContentFingerprint(menu: MenuContent): string {
  const categories = menu.categories
    .map((c) => `${c.id}${stableLocalizedText(c.name)}`)
    .sort();
  const items = menu.items
    .map((i) => `${i.id}${stableLocalizedText(i.name)}${i.price}`)
    .sort();
  return JSON.stringify({ categories, items });
}

const SAMPLE_FINGERPRINT = menuContentFingerprint(mockMenu);

/**
 * Whether a menu is the bundled sample *untouched*.
 *
 * Deliberately exact rather than checking entity-ID lineage. Owners are
 * expected to build their menu by editing the demo entries, which keeps the
 * sample's IDs — so an ID-based test would classify a real, hand-built menu as
 * "sample" and make it eligible to be silently replaced. Requiring the names
 * and prices to match as well means a positive result guarantees there is no
 * owner work to lose.
 *
 * An emptied menu is not the sample either: clearing every entry is a
 * deliberate act and must never be treated as recoverable-over.
 */
export function isPristineBundledSampleMenu(menu: MenuContent): boolean {
  return (
    menu.categories.length > 0 &&
    menuContentFingerprint(menu) === SAMPLE_FINGERPRINT
  );
}
