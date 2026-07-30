import { mockDraftMenu } from "./mock-data";
import { draftMenuSchema } from "./schemas";
import type { MenuDraft } from "./types";

const LEGACY_DEMO_NAMES = new Set([
  "Mēz Café",
  "Morrow Coffee",
  "Serein Café",
]);
const LEGACY_DEMO_TIMESTAMP = "2026-07-30T09:00:00.000Z";
const LEGACY_DEMO_CATEGORY_IDS = new Set([
  "44ae8a5d-9495-4a68-9495-b8756522634a",
  "73cc8829-8758-4f3d-8a51-a4389417df62",
  "d52dbed7-8f33-4d8c-bd05-234b276aa4ac",
]);
const LEGACY_DEMO_ITEM_IDS = new Set([
  "fb9b272a-9d72-41ca-b7e5-07f5404541aa",
  "71a5e280-412f-4089-8d2c-ddfcb4931133",
  "a26c10b1-65fc-4f3b-b217-03fb3ae13aa5",
  "043b8163-dbc7-44c0-8b2c-b94008967c9f",
]);

export function isUntouchedLegacyDemoDraft(draft: MenuDraft): boolean {
  const names = Object.values(draft.business.name).map((name) =>
    name.trim(),
  );
  return (
    names.some((name) => LEGACY_DEMO_NAMES.has(name)) &&
    draft.revision === 1 &&
    draft.updatedAt === LEGACY_DEMO_TIMESTAMP &&
    draft.categories.length === LEGACY_DEMO_CATEGORY_IDS.size &&
    draft.categories.every((category) =>
      LEGACY_DEMO_CATEGORY_IDS.has(category.id),
    ) &&
    draft.items.length === LEGACY_DEMO_ITEM_IDS.size &&
    draft.items.every((item) => LEGACY_DEMO_ITEM_IDS.has(item.id))
  );
}

export function migrateUntouchedLegacyDemoDraft(
  draft: MenuDraft,
  now = new Date(),
): MenuDraft {
  if (!isUntouchedLegacyDemoDraft(draft)) {
    return draft;
  }
  let updatedAt = now.toISOString();
  if (updatedAt === draft.publishedAt) {
    updatedAt = new Date(now.getTime() + 1).toISOString();
  }
  return draftMenuSchema.parse({
    ...structuredClone(mockDraftMenu),
    revision: draft.revision,
    publishedAt: draft.publishedAt,
    updatedAt,
  });
}
