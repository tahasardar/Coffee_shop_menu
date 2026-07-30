import { z } from "zod";

import { driveFileIdPattern } from "@/lib/drive/file-id";
import {
  isSafeLocalImagePath,
  isSafePrivateDriveAssetPath,
  isSafePublicUrl,
} from "@/lib/security/urls";

const MAX_MINOR_UNITS = Number.MAX_SAFE_INTEGER;
const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const LOCALE_PATTERN = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;

export const localeCodeSchema = z
  .string()
  .trim()
  .min(2)
  .max(35)
  .regex(LOCALE_PATTERN, "Use a valid BCP 47 locale code.");

export const localizedTextSchema = z
  .record(localeCodeSchema, z.string().trim().max(2_000))
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one translation is required.",
  });

export const optionalLocalizedTextSchema = z
  .record(localeCodeSchema, z.string().trim().max(10_000))
  .default({});

export const driveFileIdSchema = z
  .string()
  .regex(driveFileIdPattern, "Invalid Google Drive file ID.");

export const localImagePathSchema = z
  .string()
  .refine(isSafeLocalImagePath, "Invalid local image path.");

export const draftImagePathSchema = z
  .string()
  .refine(
    (value) =>
      isSafeLocalImagePath(value) ||
      isSafePrivateDriveAssetPath(value),
    "Invalid menu image preview path.",
  );

export const imageReferenceSchema = z
  .object({
    fileId: driveFileIdSchema.nullish(),
    url: draftImagePathSchema.nullish(),
    alt: optionalLocalizedTextSchema.optional(),
  })
  .strict()
  .refine((image) => Boolean(image.fileId || image.url), {
    message: "An image reference needs a Drive file ID or local image URL.",
  });

export const currencySchema = z
  .object({
    code: z
      .string()
      .trim()
      .regex(/^[A-Z]{3}$/, "Currency must be a three-letter ISO code."),
    symbol: z.string().trim().min(1).max(12).optional(),
    symbolPosition: z.enum(["before", "after"]).default("before"),
    decimalDigits: z.number().int().min(0).max(3),
  })
  .strict();

export const themeSchema = z
  .object({
    preset: z.enum([
      "modern-coffee",
      "elegant-restaurant",
      "colorful-cafe",
    ]),
    primaryColor: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/, "Use a six-digit hex color."),
    accentColor: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/, "Use a six-digit hex color."),
    appearance: z.enum(["light", "dark", "system"]),
  })
  .strict();

export const openingPeriodSchema = z
  .object({
    opens: z.string().regex(TIME_PATTERN, "Use 24-hour HH:mm format."),
    closes: z.string().regex(TIME_PATTERN, "Use 24-hour HH:mm format."),
  })
  .strict()
  .refine((period) => period.opens !== period.closes, {
    message: "Opening and closing times cannot be the same.",
    path: ["closes"],
  });

export const openingDaySchema = z
  .object({
    /** JavaScript convention: 0 is Sunday and 6 is Saturday. */
    day: z.number().int().min(0).max(6),
    isClosed: z.boolean(),
    periods: z.array(openingPeriodSchema).max(8),
  })
  .strict()
  .superRefine((schedule, ctx) => {
    if (schedule.isClosed && schedule.periods.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "A closed day cannot contain opening periods.",
        path: ["periods"],
      });
    }
    if (!schedule.isClosed && schedule.periods.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "An open day needs at least one opening period.",
        path: ["periods"],
      });
    }
  });

function timeToMinutes(value: string): number {
  const [hours = 0, minutes = 0] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function addOpeningHoursIssues(
  schedules: readonly z.infer<typeof openingDaySchema>[],
  ctx: z.RefinementCtx,
): void {
  const seenDays = new Set<number>();
  for (const [index, schedule] of schedules.entries()) {
    if (seenDays.has(schedule.day)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Each weekday may appear only once.",
        path: [index, "day"],
      });
    }
    seenDays.add(schedule.day);
  }

  const weekMinutes = 7 * 24 * 60;
  const intervals = schedules.flatMap((schedule, scheduleIndex) =>
    schedule.isClosed
      ? []
      : schedule.periods.map((period, periodIndex) => {
          const start = schedule.day * 1_440 + timeToMinutes(period.opens);
          let end = schedule.day * 1_440 + timeToMinutes(period.closes);
          if (end <= start) end += 1_440;
          return { start, end, scheduleIndex, periodIndex };
        }),
  );

  for (let leftIndex = 0; leftIndex < intervals.length; leftIndex += 1) {
    const left = intervals[leftIndex];
    if (!left) continue;
    for (
      let rightIndex = leftIndex + 1;
      rightIndex < intervals.length;
      rightIndex += 1
    ) {
      const right = intervals[rightIndex];
      if (!right) continue;

      const overlaps = [-weekMinutes, 0, weekMinutes].some((offset) => {
        const shiftedStart = right.start + offset;
        const shiftedEnd = right.end + offset;
        return left.start < shiftedEnd && shiftedStart < left.end;
      });

      if (overlaps) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Opening periods cannot overlap.",
          path: [right.scheduleIndex, "periods", right.periodIndex],
        });
      }
    }
  }
}

export const openingHoursSchema = z
  .array(openingDaySchema)
  .max(7)
  .superRefine(addOpeningHoursIssues);

const phoneSchema = z
  .string()
  .trim()
  .max(40)
  .refine(
    (value) => value === "" || /^[+0-9().\-\s]{3,40}$/.test(value),
    "Use a valid phone number.",
  )
  .optional();
const emailSchema = z
  .string()
  .trim()
  .max(254)
  .refine(
    (value) => value === "" || z.email().safeParse(value).success,
    "Use a valid email address.",
  )
  .optional();
const draftLinkSchema = z.string().trim().max(2_048).optional();
const publicLinkSchema = z
  .string()
  .max(2_048)
  .refine(isSafePublicUrl, "Unsafe public URL.")
  .optional();

export const draftContactsSchema = z
  .object({
    phone: phoneSchema,
    whatsapp: phoneSchema,
    email: emailSchema,
    website: draftLinkSchema,
    instagram: draftLinkSchema,
    facebook: draftLinkSchema,
    snapchat: draftLinkSchema,
    tiktok: draftLinkSchema,
  })
  .strict()
  .default({});

export const publicContactsSchema = z
  .object({
    phone: phoneSchema,
    whatsapp: phoneSchema,
    email: emailSchema,
    website: publicLinkSchema,
    instagram: publicLinkSchema,
    facebook: publicLinkSchema,
    snapchat: publicLinkSchema,
    tiktok: publicLinkSchema,
  })
  .strict()
  .default({});

export const draftAddressSchema = z
  .object({
    displayText: z.string().trim().max(500).optional(),
    googleMapsUrl: draftLinkSchema,
  })
  .strict()
  .default({});

export const publicAddressSchema = z
  .object({
    displayText: z.string().trim().max(500).optional(),
    googleMapsUrl: publicLinkSchema,
  })
  .strict()
  .default({});

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}

export const timezoneSchema = z
  .string()
  .min(1)
  .max(100)
  .refine(isTimeZone, "Unknown IANA timezone.");

const businessBaseShape = {
  name: localizedTextSchema,
  shortDescription: optionalLocalizedTextSchema,
  about: optionalLocalizedTextSchema,
  logoFileId: driveFileIdSchema.nullish(),
  coverFileId: driveFileIdSchema.nullish(),
  timezone: timezoneSchema,
  currency: currencySchema,
  theme: themeSchema,
  openingHours: openingHoursSchema,
  defaultLanguage: localeCodeSchema,
  languages: z.array(localeCodeSchema).min(1).max(12),
} satisfies z.ZodRawShape;

export const draftBusinessSchema = z
  .object({
    ...businessBaseShape,
    logoUrl: draftImagePathSchema.nullish(),
    coverUrl: draftImagePathSchema.nullish(),
    contacts: draftContactsSchema,
    address: draftAddressSchema,
    internalNotes: z.string().max(5_000).optional(),
  })
  .strict()
  .superRefine((business, ctx) => {
    if (!business.languages.includes(business.defaultLanguage)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "The default language must be enabled.",
        path: ["defaultLanguage"],
      });
    }
    if (!business.name[business.defaultLanguage]?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "The business name needs a default-language translation.",
        path: ["name", business.defaultLanguage],
      });
    }
  });

export const publicBusinessSchema = z
  .object({
    ...businessBaseShape,
    logoUrl: localImagePathSchema.nullish(),
    coverUrl: localImagePathSchema.nullish(),
    contacts: publicContactsSchema,
    address: publicAddressSchema,
  })
  .strict()
  .superRefine((business, ctx) => {
    if (!business.languages.includes(business.defaultLanguage)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "The default language must be enabled.",
        path: ["defaultLanguage"],
      });
    }
    if (!business.name[business.defaultLanguage]?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "The business name needs a default-language translation.",
        path: ["name", business.defaultLanguage],
      });
    }
  });

const entityIdSchema = z.string().uuid();
const minorUnitsSchema = z.number().int().min(0).max(MAX_MINOR_UNITS);

const categoryBaseShape = {
  id: entityIdSchema,
  name: localizedTextSchema,
  description: optionalLocalizedTextSchema,
  imageFileId: driveFileIdSchema.nullish(),
  sortOrder: z.number().int().min(0),
} satisfies z.ZodRawShape;

export const draftCategorySchema = z
  .object({
    ...categoryBaseShape,
    imageUrl: draftImagePathSchema.nullish(),
    isVisible: z.boolean(),
    internalNotes: z.string().max(2_000).optional(),
  })
  .strict();

export const publicCategorySchema = z
  .object({
    ...categoryBaseShape,
    imageUrl: localImagePathSchema.nullish(),
  })
  .strict();

const variationSchema = z
  .object({
    id: entityIdSchema,
    name: localizedTextSchema,
    price: minorUnitsSchema,
  })
  .strict();

const addOnSchema = z
  .object({
    id: entityIdSchema,
    name: localizedTextSchema,
    price: minorUnitsSchema,
  })
  .strict();

const itemBaseShape = {
  id: entityIdSchema,
  categoryId: entityIdSchema,
  name: localizedTextSchema,
  shortDescription: optionalLocalizedTextSchema,
  fullDescription: optionalLocalizedTextSchema,
  price: minorUnitsSchema,
  compareAtPrice: minorUnitsSchema.nullish(),
  imageFileId: driveFileIdSchema.nullish(),
  galleryFileIds: z.array(driveFileIdSchema).max(12).default([]),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
  dietaryLabels: z
    .array(z.string().trim().min(1).max(40))
    .max(12)
    .default([]),
  allergens: z.array(z.string().trim().min(1).max(80)).max(24).default([]),
  variations: z.array(variationSchema).max(24).default([]),
  addOns: z.array(addOnSchema).max(24).default([]),
  isAvailable: z.boolean(),
  isFeatured: z.boolean(),
  sortOrder: z.number().int().min(0),
} satisfies z.ZodRawShape;

export const draftItemSchema = z
  .object({
    ...itemBaseShape,
    imageUrl: draftImagePathSchema.nullish(),
    galleryUrls: z.array(draftImagePathSchema).max(12).default([]),
    isVisible: z.boolean(),
    internalNotes: z.string().max(2_000).optional(),
  })
  .strict()
  .superRefine((item, ctx) => {
    if (
      item.compareAtPrice != null &&
      item.compareAtPrice <= item.price
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Compare-at price must be greater than the current price.",
        path: ["compareAtPrice"],
      });
    }
  });

export const publicItemSchema = z
  .object({
    ...itemBaseShape,
    imageUrl: localImagePathSchema.nullish(),
    galleryUrls: z.array(localImagePathSchema).max(12).default([]),
  })
  .strict()
  .superRefine((item, ctx) => {
    if (
      item.compareAtPrice != null &&
      item.compareAtPrice <= item.price
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Compare-at price must be greater than the current price.",
        path: ["compareAtPrice"],
      });
    }
  });

const privateMetadataSchema = z
  .object({
    administratorEmails: z.array(z.string().email()).max(50).default([]),
    internalNotes: z.string().max(10_000).optional(),
    driveRootFolderId: driveFileIdSchema.optional(),
  })
  .strict();

function addMenuRelationshipIssues(
  categories: readonly { id: string }[],
  items: readonly { id: string; categoryId: string }[],
  ctx: z.RefinementCtx,
): void {
  const categoryIds = new Set<string>();
  categories.forEach((category, index) => {
    if (categoryIds.has(category.id)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Category IDs must be unique.",
        path: ["categories", index, "id"],
      });
    }
    categoryIds.add(category.id);
  });

  const itemIds = new Set<string>();
  items.forEach((item, index) => {
    if (itemIds.has(item.id)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Item IDs must be unique.",
        path: ["items", index, "id"],
      });
    }
    itemIds.add(item.id);

    if (!categoryIds.has(item.categoryId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Item category does not exist.",
        path: ["items", index, "categoryId"],
      });
    }
  });
}

export const menuDraftSchema = z
  .object({
    schemaVersion: z.literal(1),
    revision: z.number().int().min(0),
    updatedAt: z.string().datetime({ offset: true }),
    publishedAt: z.string().datetime({ offset: true }).nullish(),
    business: draftBusinessSchema,
    categories: z.array(draftCategorySchema).max(250),
    items: z.array(draftItemSchema).max(5_000),
    privateMetadata: privateMetadataSchema.optional(),
  })
  .strict()
  .superRefine((menu, ctx) => {
    addMenuRelationshipIssues(menu.categories, menu.items, ctx);
  });

/** Compatibility name used by the admin editor. */
export const draftMenuSchema = menuDraftSchema;

export const publicMenuSchema = z
  .object({
    schemaVersion: z.literal(1),
    revision: z.number().int().min(1),
    publishedAt: z.string().datetime({ offset: true }),
    business: publicBusinessSchema,
    categories: z.array(publicCategorySchema).max(250),
    items: z.array(publicItemSchema).max(5_000),
  })
  .strict()
  .superRefine((menu, ctx) => {
    addMenuRelationshipIssues(menu.categories, menu.items, ctx);
  });

/** Compatibility name used by the route/UI layer. */
export const menuSchema = publicMenuSchema;
