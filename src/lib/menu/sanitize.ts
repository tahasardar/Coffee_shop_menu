import {
  isSafeLocalImagePath,
  sanitizePublicUrl,
} from "@/lib/security/urls";

import { menuDraftSchema, publicMenuSchema } from "./schemas";
import type {
  DraftMenu,
  LocalizedText,
  PublicMenu,
} from "./types";

export interface PublishOptions {
  publishedAt?: Date | string;
  revision?: number;
}

export interface PublishValidationIssue {
  path: string;
  message: string;
}

export type PublishValidationResult =
  | { success: true; data: PublicMenu }
  | { success: false; issues: PublishValidationIssue[] };

function compactTranslations(value: LocalizedText): LocalizedText {
  return Object.fromEntries(
    Object.entries(value)
      .map(([locale, text]) => [locale, text.trim()])
      .filter(([, text]) => text.length > 0),
  );
}

function optionalText(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function publicImageUrl(value: string | null | undefined): string | null {
  return isSafeLocalImagePath(value) ? value : null;
}

function sanitizeContacts(
  contacts: DraftMenu["business"]["contacts"],
): PublicMenu["business"]["contacts"] {
  const website = sanitizePublicUrl(contacts.website);
  const instagram = sanitizePublicUrl(contacts.instagram);
  const facebook = sanitizePublicUrl(contacts.facebook);
  const snapchat = sanitizePublicUrl(contacts.snapchat);
  const tiktok = sanitizePublicUrl(contacts.tiktok);

  return {
    ...(optionalText(contacts.phone)
      ? { phone: optionalText(contacts.phone) }
      : {}),
    ...(optionalText(contacts.whatsapp)
      ? { whatsapp: optionalText(contacts.whatsapp) }
      : {}),
    ...(optionalText(contacts.email)
      ? { email: optionalText(contacts.email) }
      : {}),
    ...(website ? { website } : {}),
    ...(instagram ? { instagram } : {}),
    ...(facebook ? { facebook } : {}),
    ...(snapchat ? { snapchat } : {}),
    ...(tiktok ? { tiktok } : {}),
  };
}

function isoTimestamp(value: Date | string | undefined): string {
  const date = value instanceof Date ? value : new Date(value ?? Date.now());
  if (Number.isNaN(date.getTime())) {
    throw new TypeError("Published timestamp is invalid.");
  }
  return date.toISOString();
}

/**
 * Uses an explicit allowlist projection. Private metadata, internal notes,
 * visibility flags, hidden entities, and orphaned items cannot cross the
 * draft/public boundary.
 */
export function sanitizeMenuForPublic(
  input: unknown,
  options: PublishOptions = {},
): PublicMenu {
  const draft = menuDraftSchema.parse(input);
  const visibleCategories = draft.categories
    .filter((category) => category.isVisible)
    .sort((left, right) => left.sortOrder - right.sortOrder);
  const categoryIds = new Set(
    visibleCategories.map((category) => category.id),
  );

  const publicMenu = {
    schemaVersion: 1 as const,
    revision: options.revision ?? Math.max(1, draft.revision + 1),
    publishedAt: isoTimestamp(options.publishedAt),
    business: {
      name: compactTranslations(draft.business.name),
      shortDescription: compactTranslations(
        draft.business.shortDescription,
      ),
      about: compactTranslations(draft.business.about),
      logoFileId: draft.business.logoFileId ?? null,
      logoUrl: publicImageUrl(draft.business.logoUrl),
      coverFileId: draft.business.coverFileId ?? null,
      coverUrl: publicImageUrl(draft.business.coverUrl),
      timezone: draft.business.timezone,
      currency: { ...draft.business.currency },
      theme: { ...draft.business.theme },
      contacts: sanitizeContacts(draft.business.contacts),
      address: {
        ...(optionalText(draft.business.address.displayText)
          ? {
              displayText: optionalText(
                draft.business.address.displayText,
              ),
            }
          : {}),
        ...(sanitizePublicUrl(draft.business.address.googleMapsUrl)
          ? {
              googleMapsUrl: sanitizePublicUrl(
                draft.business.address.googleMapsUrl,
              ),
            }
          : {}),
      },
      openingHours: draft.business.openingHours.map((day) => ({
        day: day.day,
        isClosed: day.isClosed,
        periods: day.periods.map((period) => ({ ...period })),
      })),
      defaultLanguage: draft.business.defaultLanguage,
      languages: [...new Set(draft.business.languages)],
    },
    categories: visibleCategories.map((category) => ({
      id: category.id,
      name: compactTranslations(category.name),
      description: compactTranslations(category.description),
      imageFileId: category.imageFileId ?? null,
      imageUrl: publicImageUrl(category.imageUrl),
      sortOrder: category.sortOrder,
    })),
    items: draft.items
      .filter(
        (item) => item.isVisible && categoryIds.has(item.categoryId),
      )
      .sort((left, right) => left.sortOrder - right.sortOrder)
      .map((item) => ({
        id: item.id,
        categoryId: item.categoryId,
        name: compactTranslations(item.name),
        shortDescription: compactTranslations(item.shortDescription),
        fullDescription: compactTranslations(item.fullDescription),
        price: item.price,
        compareAtPrice: item.compareAtPrice ?? null,
        imageFileId: item.imageFileId ?? null,
        imageUrl: publicImageUrl(item.imageUrl),
        galleryFileIds: [...new Set(item.galleryFileIds)],
        galleryUrls: [
          ...new Set(item.galleryUrls.filter(isSafeLocalImagePath)),
        ],
        tags: [...new Set(item.tags.map((tag) => tag.trim()))].filter(
          Boolean,
        ),
        dietaryLabels: [
          ...new Set(
            item.dietaryLabels.map((label) => label.trim()),
          ),
        ].filter(Boolean),
        allergens: [
          ...new Set(item.allergens.map((allergen) => allergen.trim())),
        ].filter(Boolean),
        variations: item.variations.map((variation) => ({
          id: variation.id,
          name: compactTranslations(variation.name),
          price: variation.price,
        })),
        addOns: item.addOns.map((addOn) => ({
          id: addOn.id,
          name: compactTranslations(addOn.name),
          price: addOn.price,
        })),
        isAvailable: item.isAvailable,
        isFeatured: item.isFeatured,
        sortOrder: item.sortOrder,
      })),
  };

  return publicMenuSchema.parse(publicMenu);
}

export function validateMenuForPublish(
  input: unknown,
  options: PublishOptions = {},
): PublishValidationResult {
  try {
    return {
      success: true,
      data: sanitizeMenuForPublic(input, options),
    };
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "issues" in error &&
      Array.isArray(error.issues)
    ) {
      return {
        success: false,
        issues: error.issues.map(
          (issue: { path?: PropertyKey[]; message?: string }) => ({
            path: (issue.path ?? []).map(String).join("."),
            message: issue.message ?? "Invalid menu value.",
          }),
        ),
      };
    }
    throw error;
  }
}

export function getPublishedImageFileIds(
  menu: PublicMenu,
): ReadonlySet<string> {
  const parsed = publicMenuSchema.parse(menu);
  return new Set(
    [
      parsed.business.logoFileId,
      parsed.business.coverFileId,
      ...parsed.categories.map((category) => category.imageFileId),
      ...parsed.items.flatMap((item) => [
        item.imageFileId,
        ...item.galleryFileIds,
      ]),
    ].filter((value): value is string => Boolean(value)),
  );
}

export function createDraftFromPublic(
  input: PublicMenu,
  updatedAt = new Date(),
): DraftMenu {
  const menu = publicMenuSchema.parse(input);
  return menuDraftSchema.parse({
    ...menu,
    updatedAt: updatedAt.toISOString(),
    business: {
      ...menu.business,
      contacts: { ...menu.business.contacts },
      address: { ...menu.business.address },
    },
    categories: menu.categories.map((category) => ({
      ...category,
      isVisible: true,
    })),
    items: menu.items.map((item) => ({
      ...item,
      isVisible: true,
    })),
  });
}

/** Compatibility alias used by older route code. */
export const sanitizePublicMenu = sanitizeMenuForPublic;
export const sanitizeForPublish = sanitizeMenuForPublic;
