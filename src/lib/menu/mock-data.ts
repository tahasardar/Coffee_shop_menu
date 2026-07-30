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
      en: "Mēz Café",
      ar: "مقهى ميز",
      ku: "کافێی مێز",
    },
    shortDescription: {
      en: "Thoughtful coffee, warm pastry, and a little pause in Baghdad.",
      ar: "قهوة محضّرة بعناية، ومعجنات دافئة، واستراحة هادئة في بغداد.",
      ku: "قاوەی بە وردی ئامادەکراو و شیرینی گەرم لە بەغدا.",
    },
    about: {
      en: "We roast in small batches and bake every morning. Our seasonal menu celebrates familiar flavors with a modern touch.",
      ar: "نحمّص القهوة بكميات صغيرة ونخبز كل صباح، بنكهات مألوفة ولمسة عصرية.",
      ku: "قاوە بە کۆمەڵەی بچووک برژێنین و هەموو بەیانییەک شیرینی دەکەین.",
    },
    logoFileId: null,
    logoUrl: null,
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
      phone: "+964 770 123 4567",
      whatsapp: "+9647701234567",
      email: "hello@mezcafe.example",
      instagram: "https://www.instagram.com/mezcafe/",
    },
    address: {
      displayText: "Al-Karrada, Baghdad",
      googleMapsUrl: "https://maps.google.com/?q=Al-Karrada%2C+Baghdad",
    },
    openingHours: [
      {
        day: 0,
        isClosed: false,
        periods: [{ opens: "08:00", closes: "23:00" }],
      },
      {
        day: 1,
        isClosed: false,
        periods: [{ opens: "07:30", closes: "23:00" }],
      },
      {
        day: 2,
        isClosed: false,
        periods: [{ opens: "07:30", closes: "23:00" }],
      },
      {
        day: 3,
        isClosed: false,
        periods: [{ opens: "07:30", closes: "23:00" }],
      },
      {
        day: 4,
        isClosed: false,
        periods: [{ opens: "07:30", closes: "23:30" }],
      },
      {
        day: 5,
        isClosed: false,
        periods: [{ opens: "10:00", closes: "00:30" }],
      },
      {
        day: 6,
        isClosed: false,
        periods: [{ opens: "08:00", closes: "23:30" }],
      },
    ],
    defaultLanguage: "en",
    languages: ["en", "ar", "ku"],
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
