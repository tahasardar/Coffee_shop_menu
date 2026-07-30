import { describe, expect, it } from "vitest";

import {
  formatPrice,
  getLocalizedText,
  getTextDirection,
  minorUnitsToDecimalString,
  resolveLocale,
} from "../../src/lib/menu";

describe("price formatting", () => {
  it("formats IQD as a zero-decimal currency", () => {
    expect(
      formatPrice(
        5_000,
        {
          code: "IQD",
          symbol: "د.ع",
          symbolPosition: "after",
          decimalDigits: 0,
        },
        "en-US",
      ),
    ).toBe("5,000\u00A0د.ع");
  });

  it("formats integer cents without losing decimal precision", () => {
    expect(
      formatPrice(
        1_299,
        {
          code: "USD",
          symbol: "$",
          symbolPosition: "before",
          decimalDigits: 2,
        },
        "en-US",
      ),
    ).toBe("$\u00A012.99");
    expect(minorUnitsToDecimalString(-5, 2)).toBe("-0.05");
  });

  it("rejects non-integer prices", () => {
    expect(() =>
      formatPrice(12.5, {
        code: "USD",
        symbol: "$",
        symbolPosition: "before",
        decimalDigits: 2,
      }),
    ).toThrow(/safe integer/);
  });
});

describe("locale fallback", () => {
  const translations = {
    en: "Coffee",
    ar: "قهوة",
    "ku-Arab": "قاوە",
  };

  it("uses exact, base-language, default, then first available matches", () => {
    expect(resolveLocale("ar-IQ", ["en", "ar"], "en")).toBe("ar");
    expect(resolveLocale("fr", ["en", "ar"], "ar")).toBe("ar");
    expect(getLocalizedText(translations, "ku-IQ", "en")).toBe("قاوە");
    expect(getLocalizedText({}, "ar", "en", "Menu")).toBe("Menu");
  });

  it("detects Arabic-script language direction", () => {
    expect(getTextDirection("ar-IQ")).toBe("rtl");
    expect(getTextDirection("ku-Arab")).toBe("rtl");
    expect(getTextDirection("en-GB")).toBe("ltr");
  });
});

