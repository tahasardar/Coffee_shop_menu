import type { Currency } from "./types";

function assertMinorUnits(value: number): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError("Price must be a safe integer in minor units.");
  }
}

/**
 * Formats an integer minor-unit amount without storing prices as floating
 * point values. IQD and other zero-decimal currencies are rendered exactly.
 */
export function formatPrice(
  minorUnits: number,
  currency: Currency,
  locale = "en",
): string {
  assertMinorUnits(minorUnits);

  const divisor = 10 ** currency.decimalDigits;
  const absolute = Math.abs(minorUnits);
  const whole = Math.floor(absolute / divisor);
  const fraction = absolute % divisor;
  const wholeFormatter = new Intl.NumberFormat(locale, {
    style: "decimal",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
    useGrouping: true,
  });
  const localizedWhole = wholeFormatter.format(whole);
  const decimalSeparator =
    new Intl.NumberFormat(locale, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })
      .formatToParts(1.1)
      .find((part) => part.type === "decimal")?.value ?? ".";
  const digitFormatter = new Intl.NumberFormat(locale, {
    useGrouping: false,
    maximumFractionDigits: 0,
  });
  const localizedFraction =
    currency.decimalDigits === 0
      ? ""
      : fraction
          .toString()
          .padStart(currency.decimalDigits, "0")
          .split("")
          .map((digit) => digitFormatter.format(Number(digit)))
          .join("");
  const number = `${minorUnits < 0 ? "-" : ""}${localizedWhole}${
    localizedFraction
      ? `${decimalSeparator}${localizedFraction}`
      : ""
  }`;
  const symbol = currency.symbol?.trim() || currency.code;

  return currency.symbolPosition === "after"
    ? `${number}\u00A0${symbol}`
    : `${symbol}\u00A0${number}`;
}

export const formatMinorUnits = formatPrice;

export function minorUnitsToDecimalString(
  minorUnits: number,
  decimalDigits: number,
): string {
  assertMinorUnits(minorUnits);
  if (!Number.isInteger(decimalDigits) || decimalDigits < 0 || decimalDigits > 3) {
    throw new RangeError("Decimal digits must be an integer from 0 to 3.");
  }

  const sign = minorUnits < 0 ? "-" : "";
  const absolute = Math.abs(minorUnits).toString().padStart(decimalDigits + 1, "0");
  if (decimalDigits === 0) return `${sign}${absolute}`;

  return `${sign}${absolute.slice(0, -decimalDigits)}.${absolute.slice(-decimalDigits)}`;
}
