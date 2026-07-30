import { describe, expect, it } from "vitest";

import { mockDraftMenu } from "../../src/lib/menu";
import {
  isUntouchedLegacyDemoDraft,
  migrateUntouchedLegacyDemoDraft,
} from "../../src/lib/menu/legacy-draft-migration";

describe("legacy demo draft migration", () => {
  it("preserves live metadata while marking the replacement as unpublished", () => {
    const legacy = structuredClone(mockDraftMenu);
    legacy.business.name.en = "Serein Café";
    legacy.revision = 1;
    legacy.publishedAt = "2026-07-30T09:00:00.000Z";
    legacy.updatedAt = "2026-07-30T09:00:00.000Z";
    const migrated = migrateUntouchedLegacyDemoDraft(
      legacy,
      new Date("2026-07-30T12:34:56.000Z"),
    );

    expect(isUntouchedLegacyDemoDraft(legacy)).toBe(true);
    expect(migrated).not.toBe(legacy);
    expect(migrated.business.name.en).toBe("Daily Dose Cafe");
    expect(migrated.revision).toBe(legacy.revision);
    expect(migrated.publishedAt).toBe(legacy.publishedAt);
    expect(migrated.updatedAt).toBe("2026-07-30T12:34:56.000Z");
    expect(migrated.updatedAt).not.toBe(migrated.publishedAt);
  });

  it("leaves edited drafts untouched", () => {
    const edited = structuredClone(mockDraftMenu);
    edited.business.name.en = "Serein Café";
    edited.updatedAt = "2026-07-30T10:00:00.000Z";

    expect(migrateUntouchedLegacyDemoDraft(edited)).toBe(edited);
  });
});
