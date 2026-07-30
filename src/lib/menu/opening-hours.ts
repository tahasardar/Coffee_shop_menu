import type {
  OpeningDay,
  OpeningHours,
  OpeningPeriod,
} from "./types";

interface ZonedClock {
  day: number;
  minutes: number;
}

export interface OpeningStatus {
  isOpen: boolean;
  currentPeriod?: OpeningPeriod;
  closesAt?: string;
  nextOpenDay?: number;
  nextOpenTime?: string;
}

function toMinutes(time: string): number {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function getZonedClock(date: Date, timeZone: string): ZonedClock {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    calendar: "gregory",
    numberingSystem: "latn",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(
    formatter
      .formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, Number(part.value)]),
  );
  const day = new Date(
    Date.UTC(parts.year ?? 1970, (parts.month ?? 1) - 1, parts.day ?? 1),
  ).getUTCDay();

  return {
    day,
    minutes: (parts.hour ?? 0) * 60 + (parts.minute ?? 0),
  };
}

function scheduleForDay(
  openingHours: OpeningHours,
  day: number,
): OpeningDay | undefined {
  return openingHours.find((schedule) => schedule.day === day);
}

function activePeriod(
  openingHours: OpeningHours,
  day: number,
  minutes: number,
): OpeningPeriod | undefined {
  const today = scheduleForDay(openingHours, day);
  if (today && !today.isClosed) {
    const period = today.periods.find(({ opens, closes }) => {
      const start = toMinutes(opens);
      const end = toMinutes(closes);
      return end > start
        ? minutes >= start && minutes < end
        : minutes >= start;
    });
    if (period) return period;
  }

  const previous = scheduleForDay(openingHours, (day + 6) % 7);
  if (previous && !previous.isClosed) {
    return previous.periods.find(({ opens, closes }) => {
      const start = toMinutes(opens);
      const end = toMinutes(closes);
      return end <= start && minutes < end;
    });
  }

  return undefined;
}

export function isBusinessOpenAt(
  openingHours: OpeningHours,
  timeZone: string,
  at = new Date(),
): boolean {
  const clock = getZonedClock(at, timeZone);
  return Boolean(activePeriod(openingHours, clock.day, clock.minutes));
}

export const isOpenAt = isBusinessOpenAt;

export function getOpeningStatus(
  openingHours: OpeningHours,
  timeZone: string,
  at = new Date(),
): OpeningStatus {
  const clock = getZonedClock(at, timeZone);
  const currentPeriod = activePeriod(
    openingHours,
    clock.day,
    clock.minutes,
  );

  if (currentPeriod) {
    return {
      isOpen: true,
      currentPeriod,
      closesAt: currentPeriod.closes,
    };
  }

  for (let dayOffset = 0; dayOffset <= 7; dayOffset += 1) {
    const day = (clock.day + dayOffset) % 7;
    const schedule = scheduleForDay(openingHours, day);
    if (!schedule || schedule.isClosed) continue;

    const sortedPeriods = [...schedule.periods].sort(
      (left, right) => toMinutes(left.opens) - toMinutes(right.opens),
    );
    const nextPeriod = sortedPeriods.find(
      (period) => dayOffset > 0 || toMinutes(period.opens) > clock.minutes,
    );
    if (nextPeriod) {
      return {
        isOpen: false,
        nextOpenDay: day,
        nextOpenTime: nextPeriod.opens,
      };
    }
  }

  return { isOpen: false };
}

export function getOpeningHoursForDay(
  openingHours: OpeningHours,
  day: number,
): OpeningDay | undefined {
  if (!Number.isInteger(day) || day < 0 || day > 6) {
    throw new RangeError("Day must be an integer from 0 (Sunday) to 6.");
  }
  return scheduleForDay(openingHours, day);
}
