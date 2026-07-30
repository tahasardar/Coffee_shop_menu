import type { z } from "zod";

import type {
  currencySchema,
  draftBusinessSchema,
  draftCategorySchema,
  draftItemSchema,
  menuDraftSchema,
  openingDaySchema,
  openingHoursSchema,
  openingPeriodSchema,
  publicBusinessSchema,
  publicCategorySchema,
  publicItemSchema,
  publicMenuSchema,
  themeSchema,
} from "./schemas";

export type Currency = z.infer<typeof currencySchema>;
export type MenuTheme = z.infer<typeof themeSchema>;
export type OpeningPeriod = z.infer<typeof openingPeriodSchema>;
export type OpeningDay = z.infer<typeof openingDaySchema>;
export type OpeningHours = z.infer<typeof openingHoursSchema>;

export type DraftBusiness = z.infer<typeof draftBusinessSchema>;
export type PublicBusiness = z.infer<typeof publicBusinessSchema>;
export type DraftCategory = z.infer<typeof draftCategorySchema>;
export type PublicCategory = z.infer<typeof publicCategorySchema>;
export type DraftItem = z.infer<typeof draftItemSchema>;
export type PublicItem = z.infer<typeof publicItemSchema>;

export type MenuDraft = z.infer<typeof menuDraftSchema>;
export type DraftMenu = MenuDraft;
export type PublicMenu = z.infer<typeof publicMenuSchema>;
export type MenuData = PublicMenu;
export type LocalizedText = Record<string, string>;

