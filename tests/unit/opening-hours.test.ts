import { describe, expect, it } from "vitest";

import {
  getOpeningStatus,
  isBusinessOpenAt,
  mockMenu,
  openingHoursSchema,
} from "../../src/lib/menu";

describe("opening-hours logic", () => {
  const hours = mockMenu.business.openingHours;

  it("evaluates time in the business timezone", () => {
    // Monday 10:00 in Baghdad.
    expect(
      isBusinessOpenAt(
        hours,
        "Asia/Baghdad",
        new Date("2026-07-27T07:00:00.000Z"),
      ),
    ).toBe(true);
    // Monday 03:00 in Baghdad.
    expect(
      isBusinessOpenAt(
        hours,
        "Asia/Baghdad",
        new Date("2026-07-27T00:00:00.000Z"),
      ),
    ).toBe(false);
  });

  it("handles a period continuing after midnight", () => {
    // Friday's 10:00–00:30 period remains open on Saturday at 00:15.
    expect(
      isBusinessOpenAt(
        hours,
        "Asia/Baghdad",
        new Date("2026-07-31T21:15:00.000Z"),
      ),
    ).toBe(true);
    expect(
      isBusinessOpenAt(
        hours,
        "Asia/Baghdad",
        new Date("2026-07-31T21:30:00.000Z"),
      ),
    ).toBe(false);
  });

  it("reports the next opening when closed", () => {
    const status = getOpeningStatus(
      hours,
      "Asia/Baghdad",
      new Date("2026-07-27T00:00:00.000Z"),
    );
    expect(status).toMatchObject({
      isOpen: false,
      nextOpenDay: 1,
      nextOpenTime: "07:30",
    });
  });

  it("rejects overlapping periods across midnight", () => {
    const result = openingHoursSchema.safeParse([
      {
        day: 5,
        isClosed: false,
        periods: [{ opens: "22:00", closes: "02:00" }],
      },
      {
        day: 6,
        isClosed: false,
        periods: [{ opens: "01:00", closes: "03:00" }],
      },
    ]);
    expect(result.success).toBe(false);
  });
});

