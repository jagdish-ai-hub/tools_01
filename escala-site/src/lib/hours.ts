// Night work, urban CLT rule (art. 73): 22:00-05:00, a night hour lasts 52m30s
// and earns at least 20% extra. TST Súmula 60 extends the night treatment to
// minutes after 05:00 when the shift was worked through the night.

export interface NightHours {
  /** Real minutes worked between 22:00 and 05:00. */
  clockMinutes: number;
  /** clockMinutes / 52.5 (hora noturna reduzida). */
  reducedHours: number;
  /** Same as clockMinutes, plus minutes after 05:00 (Súmula 60, prorrogação). */
  extendedClockMinutes: number;
  extendedReducedHours: number;
}

export const NIGHT_START = 22 * 60;
export const NIGHT_END = 5 * 60;
export const REDUCED_HOUR_MINUTES = 52.5;

export const emptyNight = (): NightHours => ({
  clockMinutes: 0,
  reducedHours: 0,
  extendedClockMinutes: 0,
  extendedReducedHours: 0,
});

export function addNight(a: NightHours, b: NightHours): NightHours {
  return {
    clockMinutes: a.clockMinutes + b.clockMinutes,
    reducedHours: a.reducedHours + b.reducedHours,
    extendedClockMinutes: a.extendedClockMinutes + b.extendedClockMinutes,
    extendedReducedHours: a.extendedReducedHours + b.extendedReducedHours,
  };
}

const overlap = (a0: number, a1: number, b0: number, b1: number): number =>
  Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

/**
 * Night minutes of a shift. `startMin` and `endMin` are wall-clock minutes
 * since 1970-01-01 (see dates.toMinutes).
 *
 * The extension (Súmula 60) applies when the shift started inside the night
 * period, or when it covers a whole night period (22:00 to 05:00); then every
 * minute after 05:00 up to the end of the shift counts as well.
 */
export function nightHours(startMin: number, endMin: number): NightHours {
  if (endMin <= startMin) return emptyNight();
  const firstDay = Math.floor(startMin / 1440) - 1;
  const lastDay = Math.floor(endMin / 1440);
  let clock = 0;
  let extended = 0;
  for (let day = firstDay; day <= lastDay; day++) {
    const winStart = day * 1440 + NIGHT_START;
    const winEnd = (day + 1) * 1440 + NIGHT_END;
    const inWindow = overlap(startMin, endMin, winStart, winEnd);
    if (inWindow === 0) continue;
    clock += inWindow;
    const startedInside = startMin >= winStart && startMin < winEnd;
    const coversWhole = startMin <= winStart && endMin >= winEnd;
    if (startedInside || coversWhole) {
      // Count the minutes after the window too, until the shift ends, but stop
      // at the next night window (a 24 h shift is handled window by window).
      const nextStart = (day + 1) * 1440 + NIGHT_START;
      extended += inWindow + overlap(winEnd, nextStart, winEnd, endMin);
    } else {
      extended += inWindow;
    }
  }
  return {
    clockMinutes: clock,
    reducedHours: clock / REDUCED_HOUR_MINUTES,
    extendedClockMinutes: extended,
    extendedReducedHours: extended / REDUCED_HOUR_MINUTES,
  };
}

/** 7 -> "7h00", 10.2857 -> "10h17" (rounded to the minute, for display only). */
export function formatHours(hours: number): string {
  const total = Math.round(hours * 60);
  const h = Math.floor(total / 60);
  const m = total - h * 60;
  return `${h}h${String(m).padStart(2, '0')}`;
}

export const formatMinutes = (minutes: number): string => formatHours(minutes / 60);
