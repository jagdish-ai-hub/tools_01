// Date helpers. Dates are plain "YYYY-MM-DD" strings treated as UTC midnight,
// so the visitor's browser time zone never affects day math. Times are local
// wall-clock "HH:MM". "Minutes" below means wall-clock minutes since 1970-01-01.

export const MONTHS_PT = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
] as const;

export const WEEKDAYS_PT = [
  'domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado',
] as const;

export const WEEKDAYS_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const;
export const WEEKDAYS_LETTER = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'] as const;

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DAY_MS = 86_400_000;

export function isValidDate(s: unknown): s is string {
  if (typeof s !== 'string') return false;
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1900 || y > 2200) return false;
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

export function isValidTime(s: unknown): s is string {
  return typeof s === 'string' && TIME_RE.test(s);
}

export function parseDate(s: string): { y: number; m: number; d: number } {
  if (!isValidDate(s)) throw new Error(`Invalid date: ${s}`);
  return { y: Number(s.slice(0, 4)), m: Number(s.slice(5, 7)), d: Number(s.slice(8, 10)) };
}

/** Days since 1970-01-01 (UTC). */
export function dayNumber(s: string): number {
  const { y, m, d } = parseDate(s);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

export function fromDayNumber(n: number): string {
  const t = new Date(n * DAY_MS);
  return formatDate(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

export function formatDate(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export const addDays = (s: string, n: number): string => fromDayNumber(dayNumber(s) + n);
export const diffDays = (a: string, b: string): number => dayNumber(a) - dayNumber(b);
export const compareDates = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** 0 = Sunday ... 6 = Saturday. */
export function weekday(s: string): number {
  return (((dayNumber(s) + 4) % 7) + 7) % 7; // 1970-01-01 was a Thursday
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export const monthStart = (y: number, m: number): string => formatDate(y, m, 1);
export const monthEnd = (y: number, m: number): string => formatDate(y, m, daysInMonth(y, m));

export function startOfWeek(s: string, weekStartsOn = 0): string {
  const diff = (weekday(s) - weekStartsOn + 7) % 7;
  return addDays(s, -diff);
}

export const endOfWeek = (s: string, weekStartsOn = 0): string => addDays(startOfWeek(s, weekStartsOn), 6);

/** Weeks (Sunday first) covering a month; days outside the month are included. */
export function monthGrid(y: number, m: number): string[][] {
  const first = startOfWeek(monthStart(y, m), 0);
  const last = endOfWeek(monthEnd(y, m), 0);
  const weeks: string[][] = [];
  for (let d = first; d <= last; d = addDays(d, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)));
  }
  return weeks;
}

export function parseTime(s: string): number {
  const m = TIME_RE.exec(s);
  if (!m) throw new Error(`Invalid time: ${s}`);
  return Number(m[1]) * 60 + Number(m[2]);
}

export const fmtTime = (minutes: number): string => {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** Wall-clock minutes since 1970-01-01 for a date and an HH:MM time. */
export const toMinutes = (date: string, time: string): number => dayNumber(date) * 1440 + parseTime(time);

/** "YYYY-MM-DDTHH:MM" for wall-clock minutes. */
export function isoFromMinutes(min: number): string {
  const day = Math.floor(min / 1440);
  return `${fromDayNumber(day)}T${fmtTime(min - day * 1440)}`;
}

export const dateOfMinutes = (min: number): string => fromDayNumber(Math.floor(min / 1440));

export const isoToMinutes = (iso: string): number => toMinutes(iso.slice(0, 10), iso.slice(11, 16));

/** "2 de janeiro de 2027" */
export function longDate(s: string): string {
  const { y, m, d } = parseDate(s);
  return `${d} de ${MONTHS_PT[m - 1]} de ${y}`;
}

/** "sáb., 2 jan." style short label */
export function shortDate(s: string): string {
  const { m, d } = parseDate(s);
  return `${WEEKDAYS_SHORT[weekday(s)]}, ${d}/${String(m).padStart(2, '0')}`;
}
