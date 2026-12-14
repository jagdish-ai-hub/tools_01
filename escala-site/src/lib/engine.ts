// Calendar engine. Pure functions, no DOM, no time-zone dependence.
// A pattern is a repeating cycle of work and rest blocks, measured in hours
// (12x36) or in days (5x2). See CLAUDE.md "Engine contract".

import {
  addDays,
  dateOfMinutes,
  dayNumber,
  diffDays,
  endOfWeek,
  isoFromMinutes,
  isoToMinutes,
  monthEnd,
  monthStart,
  startOfWeek,
  toMinutes,
  weekday,
} from './dates';
import { addNight, emptyNight, nightHours, type NightHours } from './hours';

export interface Block {
  kind: 'work' | 'rest';
  hours?: number;
  days?: number;
  hoursPerDay?: number;
}

export interface Pattern {
  slug: string;
  name: string;
  unit: 'hours' | 'days';
  cycle: Block[];
  defaultStartTime: string;
  breakMinutes?: number;
  [extra: string]: unknown;
}

export interface Holiday {
  date: string;
  weekday?: string;
  name: string;
  type: string;
}

export interface Shift {
  /** "YYYY-MM-DDTHH:MM" wall-clock. */
  start: string;
  end: string;
  /** Gross hours of the shift (break included). */
  hours: number;
  breakMinutes: number;
  night: NightHours;
}

export interface Day {
  date: string;
  /** work: a shift starts today; partial: a shift from an earlier day ends today; rest: neither. */
  status: 'work' | 'rest' | 'partial';
  /** Shifts that start on this day. */
  shifts: Shift[];
  /** Shifts that started on an earlier day and end on this one. */
  carry: Shift[];
  holiday?: Holiday;
}

export interface LimitEntry {
  from: string;
  weeklyHours: number;
  weeklyRestDays: number;
}

const EPS = 1e-6;
const DEFAULT_DAILY_HOURS = 8;
/** Art. 71: a break is due when the shift passes 6 hours. */
const BREAK_THRESHOLD_HOURS = 6;

const makeShift = (startMin: number, hours: number, breakMinutes: number): Shift => {
  const endMin = startMin + Math.round(hours * 60);
  return {
    start: isoFromMinutes(startMin),
    end: isoFromMinutes(endMin),
    hours,
    breakMinutes,
    night: nightHours(startMin, endMin),
  };
};

const rotateToWork = (cycle: Block[]): Block[] => {
  const i = cycle.findIndex((b) => b.kind === 'work');
  return i <= 0 ? cycle : [...cycle.slice(i), ...cycle.slice(0, i)];
};

/**
 * Builds the days of [rangeStart, rangeEnd] for a pattern whose first work
 * block begins on `startDate` at `startTime`. Works before the start date too.
 */
export function generateSchedule(
  pattern: Pattern,
  startDate: string,
  startTime: string,
  rangeStart: string,
  rangeEnd: string,
  holidays: Holiday[] = [],
): Day[] {
  const cycle = rotateToWork(pattern.cycle);
  const breakMinutes = pattern.breakMinutes ?? 0;
  const winStartMin = toMinutes(rangeStart, '00:00');
  const winEndMin = toMinutes(addDays(rangeEnd, 1), '00:00');
  const shifts: Shift[] = [];

  if (pattern.unit === 'hours') {
    const cycleHours = cycle.reduce((n, b) => n + (b.hours ?? 0), 0);
    const cycleMin = cycleHours * 60;
    const first = toMinutes(startDate, startTime);
    // Work blocks and their offsets (in minutes) from the start of the cycle.
    const works: { off: number; hours: number }[] = [];
    let off = 0;
    for (const b of cycle) {
      if (b.kind === 'work') works.push({ off, hours: b.hours ?? 0 });
      off += (b.hours ?? 0) * 60;
    }
    // A shift can start up to one cycle before the window and still reach into it.
    const kMin = Math.floor((winStartMin - first) / cycleMin) - 1;
    const kMax = Math.ceil((winEndMin - first) / cycleMin) + 1;
    for (let k = kMin; k <= kMax; k++) {
      for (const w of works) {
        const s = first + k * cycleMin + w.off * 1;
        const e = s + w.hours * 60;
        if (e > winStartMin && s < winEndMin) shifts.push(makeShift(s, w.hours, breakMinutes));
      }
    }
  } else {
    const cycleDays = cycle.reduce((n, b) => n + (b.days ?? 0), 0);
    const startMinOfDay = toMinutes(startDate, startTime) - dayNumber(startDate) * 1440;
    const from = addDays(rangeStart, -2);
    for (let d = from; d <= rangeEnd; d = addDays(d, 1)) {
      let pos = ((diffDays(d, startDate) % cycleDays) + cycleDays) % cycleDays;
      let hours = 0;
      let isWork = false;
      for (const b of cycle) {
        const len = b.days ?? 0;
        if (pos < len) {
          isWork = b.kind === 'work';
          hours = b.hoursPerDay ?? DEFAULT_DAILY_HOURS;
          break;
        }
        pos -= len;
      }
      if (!isWork) continue;
      const s = dayNumber(d) * 1440 + startMinOfDay;
      const e = s + hours * 60;
      if (e > winStartMin && s < winEndMin) shifts.push(makeShift(s, hours, breakMinutes));
    }
  }

  const holidayByDate = new Map(holidays.map((h) => [h.date, h]));
  const days: Day[] = [];
  const index = new Map<string, Day>();
  for (let d = rangeStart; d <= rangeEnd; d = addDays(d, 1)) {
    const day: Day = { date: d, status: 'rest', shifts: [], carry: [], holiday: holidayByDate.get(d) };
    days.push(day);
    index.set(d, day);
  }
  for (const s of shifts) {
    const startDay = s.start.slice(0, 10);
    const endMin = isoToMinutes(s.end);
    const endDay = dateOfMinutes(endMin - 1); // a shift ending exactly at 00:00 does not touch the next day
    const sd = index.get(startDay);
    if (sd) sd.shifts.push(s);
    for (let d = addDays(startDay, 1); d <= endDay; d = addDays(d, 1)) index.get(d)?.carry.push(s);
  }
  for (const day of days) {
    day.shifts.sort((a, b) => (a.start < b.start ? -1 : 1));
    day.status = day.shifts.length ? 'work' : day.carry.length ? 'partial' : 'rest';
  }
  return days;
}

/** Average hours a week over a full cycle. breakTaken removes the break from shifts over 6 h. */
export function cycleAverageWeeklyHours(pattern: Pattern, breakTaken: boolean): number {
  const cycle = pattern.cycle;
  const unitHours = pattern.unit === 'hours' ? 1 : 24;
  const cycleHours = cycle.reduce((n, b) => n + (pattern.unit === 'hours' ? b.hours! : b.days!) * unitHours, 0);
  let worked = 0;
  for (const b of cycle) {
    if (b.kind !== 'work') continue;
    if (pattern.unit === 'hours') worked += netHours(b.hours!, pattern.breakMinutes ?? 0, breakTaken);
    else worked += b.days! * netHours(b.hoursPerDay ?? DEFAULT_DAILY_HOURS, pattern.breakMinutes ?? 0, breakTaken);
  }
  return (worked / cycleHours) * 168;
}

export function netHours(hours: number, breakMinutes: number, breakTaken: boolean): number {
  return breakTaken && hours > BREAK_THRESHOLD_HOURS ? hours - breakMinutes / 60 : hours;
}

export function limitFor(date: string, limits: readonly LimitEntry[]): LimitEntry {
  const sorted = [...limits].sort((a, b) => (a.from < b.from ? -1 : 1));
  let found = sorted[0];
  for (const l of sorted) if (l.from <= date) found = l;
  return found;
}

export interface SummaryOptions {
  limits: readonly LimitEntry[];
  breakTaken?: boolean;
}

export interface WeekSummary {
  weekStart: string;
  weekEnd: string;
  complete: boolean;
  shifts: number;
  hours: number;
  workDays: number;
  restDays: number;
  limitHours: number;
  limitRestDays: number;
  overLimit: boolean;
  restShort: boolean;
}

/**
 * Groups days into weeks and compares each week with the legal limit in force
 * on its last day. Weeks that the input does not cover fully are returned with
 * complete=false and never flagged.
 */
export function weeklySummary(days: Day[], weekStartsOn = 0, opts: SummaryOptions): WeekSummary[] {
  const weeks = new Map<string, Day[]>();
  for (const d of days) {
    const ws = startOfWeek(d.date, weekStartsOn);
    (weeks.get(ws) ?? weeks.set(ws, []).get(ws)!).push(d);
  }
  const out: WeekSummary[] = [];
  for (const [weekStart, list] of [...weeks.entries()].sort()) {
    const weekEnd = endOfWeek(weekStart, weekStartsOn);
    const complete = list.length === 7;
    const lim = limitFor(weekEnd, opts.limits);
    let hours = 0;
    let shifts = 0;
    for (const d of list) {
      for (const s of d.shifts) {
        shifts++;
        hours += netHours(s.hours, s.breakMinutes, !!opts.breakTaken);
      }
    }
    const restDays = list.filter((d) => d.status === 'rest').length;
    out.push({
      weekStart,
      weekEnd,
      complete,
      shifts,
      hours,
      workDays: list.filter((d) => d.status === 'work').length,
      restDays,
      limitHours: lim.weeklyHours,
      limitRestDays: lim.weeklyRestDays,
      overLimit: complete && hours > lim.weeklyHours + EPS,
      restShort: complete && restDays < lim.weeklyRestDays,
    });
  }
  return out;
}

export interface MonthSummary {
  shifts: number;
  hours: number;
  sundaysWorked: number;
  /** National holidays worked (ponto facultativo is not counted). */
  holidaysWorked: number;
  weeks: WeekSummary[];
  weeksOverLimit: number;
  weeksRestShort: number;
  night: NightHours;
  workDays: number;
  restDays: number;
}

/** `days` should cover the month, ideally padded to whole weeks so week checks are complete. */
export function monthlySummary(days: Day[], year: number, month: number, opts: SummaryOptions): MonthSummary {
  const from = monthStart(year, month);
  const to = monthEnd(year, month);
  const inMonth = days.filter((d) => d.date >= from && d.date <= to);
  let shifts = 0;
  let hours = 0;
  let sundaysWorked = 0;
  let holidaysWorked = 0;
  let night = emptyNight();
  for (const d of inMonth) {
    for (const s of d.shifts) {
      shifts++;
      hours += netHours(s.hours, s.breakMinutes, !!opts.breakTaken);
      night = addNight(night, s.night);
    }
    if (d.shifts.length && weekday(d.date) === 0) sundaysWorked++;
    if (d.shifts.length && d.holiday && d.holiday.type === 'nacional') holidaysWorked++;
  }
  const weeks = weeklySummary(days, 0, opts).filter((w) => w.weekEnd >= from && w.weekStart <= to);
  return {
    shifts,
    hours,
    sundaysWorked,
    holidaysWorked,
    weeks,
    weeksOverLimit: weeks.filter((w) => w.overLimit).length,
    weeksRestShort: weeks.filter((w) => w.restShort).length,
    night,
    workDays: inMonth.filter((d) => d.status === 'work').length,
    restDays: inMonth.filter((d) => d.status === 'rest').length,
  };
}

/** Clone a pattern with another daily hours value (day-based patterns only). */
export function withHoursPerDay(pattern: Pattern, hoursPerDay: number): Pattern {
  if (pattern.unit !== 'days') return pattern;
  return {
    ...pattern,
    cycle: pattern.cycle.map((b) => (b.kind === 'work' ? { ...b, hoursPerDay } : b)),
  };
}
