import { describe, expect, it } from 'vitest';
import limits from '../src/data/limits.json';
import patternsData from '../src/data/patterns.json';
import holidays2027 from '../src/data/holidays-2027.json';
import {
  cycleAverageWeeklyHours,
  generateSchedule,
  limitFor,
  monthlySummary,
  weeklySummary,
  type Pattern,
} from '../src/lib/engine';
import { nightHours } from '../src/lib/hours';
import { toMinutes } from '../src/lib/dates';
import { buildIcs, foldLine } from '../src/lib/ics';
import { buildQuery, parseQuery } from '../src/lib/url-state';
import { notBefore } from '../src/lib/view';

const patterns = patternsData as unknown as Pattern[];
const P = (slug: string): Pattern => {
  const p = patterns.find((x) => x.slug === slug);
  if (!p) throw new Error(`pattern ${slug} missing`);
  return p;
};
const shiftCount = (days: ReturnType<typeof generateSchedule>) => days.reduce((n, d) => n + d.shifts.length, 0);

describe('night hours (CLT art. 73)', () => {
  const at = (date: string, time: string) => toMinutes(date, time);

  it('22:00-05:00 -> 420 clock min / 8 reduced hours', () => {
    const n = nightHours(at('2027-03-01', '22:00'), at('2027-03-02', '05:00'));
    expect(n.clockMinutes).toBe(420);
    expect(n.reducedHours).toBeCloseTo(8, 10);
  });

  it('19:00-07:00 -> 420 clock min / 8 reduced h, extended 540 / 10.29', () => {
    const n = nightHours(at('2027-03-01', '19:00'), at('2027-03-02', '07:00'));
    expect(n.clockMinutes).toBe(420);
    expect(n.reducedHours).toBeCloseTo(8, 10);
    expect(n.extendedClockMinutes).toBe(540);
    expect(n.extendedReducedHours).toBeCloseTo(540 / 52.5, 10);
    expect(n.extendedReducedHours.toFixed(2)).toBe('10.29');
  });

  it('07:00-19:00 -> 0', () => {
    const n = nightHours(at('2027-03-01', '07:00'), at('2027-03-01', '19:00'));
    expect(n.clockMinutes).toBe(0);
    expect(n.reducedHours).toBe(0);
    expect(n.extendedClockMinutes).toBe(0);
  });

  it('a shift that starts inside the night counts the minutes after 05:00', () => {
    const n = nightHours(at('2027-03-01', '23:00'), at('2027-03-02', '07:00'));
    expect(n.clockMinutes).toBe(360);
    expect(n.extendedClockMinutes).toBe(480);
  });

  it('a shift that ends before 05:00 has no extension', () => {
    const n = nightHours(at('2027-03-01', '18:00'), at('2027-03-02', '04:00'));
    expect(n.clockMinutes).toBe(360);
    expect(n.extendedClockMinutes).toBe(360);
  });
});

describe('12x36', () => {
  it('has the cycle from the PDF', () => {
    expect(P('12x36').cycle).toEqual([
      { kind: 'work', hours: 12 },
      { kind: 'rest', hours: 36 },
    ]);
  });

  it('gives 15 shifts in January from 2 Jan, 14 in February, 16 from 1 Jan', () => {
    const jan = generateSchedule(P('12x36'), '2027-01-02', '07:00', '2027-01-01', '2027-01-31');
    expect(shiftCount(jan)).toBe(15);
    const feb = generateSchedule(P('12x36'), '2027-01-02', '07:00', '2027-02-01', '2027-02-28');
    expect(shiftCount(feb)).toBe(14);
    const jan1 = generateSchedule(P('12x36'), '2027-01-01', '07:00', '2027-01-01', '2027-01-31');
    expect(shiftCount(jan1)).toBe(16);
  });

  it('keeps alternating across month and year ends', () => {
    const days = generateSchedule(P('12x36'), '2027-01-02', '07:00', '2027-12-25', '2028-01-08');
    const by = Object.fromEntries(days.map((d) => [d.date, d.status]));
    expect(by['2027-12-30']).toBe('work');
    expect(by['2027-12-31']).toBe('rest');
    expect(by['2028-01-01']).toBe('work');
    expect(by['2028-01-02']).toBe('rest');
  });

  it('gives 182 shifts over 2027 when the first shift is on 2 Jan', () => {
    const year = generateSchedule(P('12x36'), '2027-01-02', '07:00', '2027-01-01', '2027-12-31');
    expect(year).toHaveLength(365);
    expect(shiftCount(year)).toBe(182);
  });

  it('works backwards before the start date', () => {
    const days = generateSchedule(P('12x36'), '2027-01-10', '07:00', '2027-01-01', '2027-01-12');
    const by = Object.fromEntries(days.map((d) => [d.date, d.status]));
    expect(by['2027-01-08']).toBe('work');
    expect(by['2027-01-02']).toBe('work');
    expect(by['2027-01-01']).toBe('rest');
    expect(by['2027-01-11']).toBe('rest');
  });

  it('marks the morning after a 19:00 shift as partial with the carry-over shift', () => {
    const days = generateSchedule(P('12x36'), '2027-01-02', '19:00', '2027-01-01', '2027-01-06');
    const by = Object.fromEntries(days.map((d) => [d.date, d]));
    expect(by['2027-01-02'].status).toBe('work');
    expect(by['2027-01-02'].shifts[0].end).toBe('2027-01-03T07:00');
    expect(by['2027-01-03'].status).toBe('partial');
    expect(by['2027-01-03'].carry[0].end).toBe('2027-01-03T07:00');
    expect(by['2027-01-04'].status).toBe('work');
  });

  it('a shift that begins before the range and ends inside it shows as partial on day one', () => {
    const days = generateSchedule(P('12x36'), '2027-01-02', '19:00', '2027-01-03', '2027-01-04');
    expect(days[0].status).toBe('partial');
  });

  it('flags night shifts', () => {
    const days = generateSchedule(P('12x36'), '2027-01-02', '19:00', '2027-01-02', '2027-01-02');
    expect(days[0].shifts[0].night.clockMinutes).toBe(420);
    const day = generateSchedule(P('12x36'), '2027-01-02', '07:00', '2027-01-02', '2027-01-02');
    expect(day[0].shifts[0].night.clockMinutes).toBe(0);
  });

  it('averages 42 h a week with the paid break and 38.5 h if the break is taken', () => {
    expect(cycleAverageWeeklyHours(P('12x36'), false)).toBeCloseTo(42, 10);
    expect(cycleAverageWeeklyHours(P('12x36'), true)).toBeCloseTo(38.5, 10);
  });
});

describe('24x48', () => {
  it('starts in the middle of a cycle (range begins after the first shift)', () => {
    const days = generateSchedule(P('24x48'), '2027-01-01', '07:00', '2027-03-01', '2027-03-31');
    const by = Object.fromEntries(days.map((d) => [d.date, d.status]));
    expect(by['2027-03-01']).toBe('rest');
    expect(by['2027-03-02']).toBe('work');
    expect(by['2027-03-03']).toBe('partial');
    expect(by['2027-03-04']).toBe('rest');
    expect(by['2027-03-05']).toBe('work');
  });

  it('gives 10 or 11 shifts in a 31-day month', () => {
    const days = generateSchedule(P('24x48'), '2027-01-01', '07:00', '2027-03-01', '2027-03-31');
    expect([10, 11]).toContain(shiftCount(days));
  });

  it('a 24 h shift is a night shift of 420 clock minutes', () => {
    const days = generateSchedule(P('24x48'), '2027-03-10', '07:00', '2027-03-10', '2027-03-10');
    expect(days[0].shifts[0].hours).toBe(24);
    expect(days[0].shifts[0].night.clockMinutes).toBe(420);
  });
});

describe('5x2 with a holiday', () => {
  it('works Monday to Friday and marks Tiradentes (21 Apr 2027)', () => {
    const days = generateSchedule(
      P('5x2'),
      '2027-04-19',
      '08:00',
      '2027-04-19',
      '2027-04-25',
      holidays2027.holidays,
    );
    expect(days.map((d) => d.status)).toEqual(['work', 'work', 'work', 'work', 'work', 'rest', 'rest']);
    const wed = days[2];
    expect(wed.date).toBe('2027-04-21');
    expect(wed.holiday?.name).toBe('Tiradentes');
    expect(wed.status).toBe('work');
  });

  it('counts holidays worked in the month summary', () => {
    const days = generateSchedule(
      P('5x2'),
      '2027-04-19',
      '08:00',
      '2027-03-28',
      '2027-05-01',
      holidays2027.holidays,
    );
    const s = monthlySummary(days, 2027, 4, { limits });
    expect(s.holidaysWorked).toBe(1);
    expect(s.sundaysWorked).toBe(0);
  });

  it('is 40 hours a week and never over the limit', () => {
    const days = generateSchedule(P('5x2'), '2027-01-04', '08:00', '2027-01-03', '2027-03-06');
    const weeks = weeklySummary(days, 0, { limits });
    expect(weeks.every((w) => w.hours === 40)).toBe(true);
    expect(weeks.some((w) => w.overLimit)).toBe(false);
  });
});

describe('limits and the 16 Dec 2026 change', () => {
  it('picks the limit in force on each date', () => {
    expect(limitFor('2026-12-15', limits).weeklyHours).toBe(44);
    expect(limitFor('2026-12-16', limits).weeklyHours).toBe(42);
    expect(limitFor('2027-12-15', limits).weeklyHours).toBe(42);
    expect(limitFor('2027-12-16', limits).weeklyHours).toBe(40);
    expect(limitFor('2026-12-16', limits).weeklyRestDays).toBe(2);
  });

  it('6x1 (44 h) fits before 16 Dec 2026 and is flagged after', () => {
    const days = generateSchedule(P('6x1'), '2026-11-02', '08:00', '2026-11-01', '2027-01-30');
    const weeks = weeklySummary(days, 0, { limits });
    const week = (start: string) => weeks.find((w) => w.weekStart === start)!;
    const before = week('2026-12-06');
    expect(before.limitHours).toBe(44);
    expect(before.overLimit).toBe(false);
    expect(before.restShort).toBe(false);
    const after = week('2026-12-20');
    expect(after.limitHours).toBe(42);
    expect(after.overLimit).toBe(true);
    expect(after.restShort).toBe(true);
  });

  it('applies the 40 h limit from 16 Dec 2027', () => {
    const days = generateSchedule(P('5x2'), '2027-12-06', '08:00', '2027-12-05', '2027-12-25', undefined);
    const weeks = weeklySummary(days, 0, { limits });
    expect(weeks.find((w) => w.weekStart === '2027-12-19')!.limitHours).toBe(40);
    expect(weeks.find((w) => w.weekStart === '2027-12-12')!.limitHours).toBe(40);
    expect(weeks.find((w) => w.weekStart === '2027-12-05')!.limitHours).toBe(42);
  });

  it('flags the 36/48 alternation of 12x36 week by week', () => {
    const days = generateSchedule(P('12x36'), '2027-01-02', '07:00', '2027-01-03', '2027-01-30');
    const weeks = weeklySummary(days, 0, { limits });
    const hours = weeks.map((w) => w.hours).sort((a, b) => a - b);
    expect(hours).toEqual([36, 36, 48, 48]);
    expect(weeks.filter((w) => w.overLimit)).toHaveLength(2);
  });
});

describe('monthly summary', () => {
  it('sums shifts, hours, Sundays and night hours for 12x36 at night', () => {
    const days = generateSchedule(P('12x36'), '2027-01-02', '19:00', '2026-12-27', '2027-02-06');
    const s = monthlySummary(days, 2027, 1, { limits });
    expect(s.shifts).toBe(15);
    expect(s.hours).toBe(180);
    expect(s.night.clockMinutes).toBe(15 * 420);
    expect(s.night.reducedHours).toBeCloseTo(15 * 8, 8);
    expect(s.night.extendedClockMinutes).toBe(15 * 540);
    expect(s.sundaysWorked).toBe(2); // Sundays 10 and 24 Jan 2027
  });

  it('subtracts the break when it is taken (hours > 6 only)', () => {
    const days = generateSchedule(P('12x36'), '2027-01-02', '07:00', '2026-12-27', '2027-02-06');
    expect(monthlySummary(days, 2027, 1, { limits, breakTaken: false }).hours).toBe(180);
    expect(monthlySummary(days, 2027, 1, { limits, breakTaken: true }).hours).toBe(165);
  });
});

describe('pattern data', () => {
  it('has the 10 patterns of the PDF with the right cycle length', () => {
    const len = (p: Pattern) =>
      p.cycle.reduce((n, b) => n + (p.unit === 'hours' ? b.hours! : b.days!), 0);
    const expected: Record<string, number> = {
      '12x36': 48, '24x48': 72, '24x72': 96, '12x60': 72,
      '5x2': 7, '6x1': 7, '6x2': 8, '5x1': 6, '4x2': 6, '4x3': 7,
    };
    expect(patterns.map((p) => p.slug).sort()).toEqual(Object.keys(expected).sort());
    for (const p of patterns) expect(len(p)).toBe(expected[p.slug]);
  });
});

describe('.ics export', () => {
  const days = generateSchedule(P('12x36'), '2027-01-02', '07:00', '2027-01-01', '2027-01-08');
  const ics = buildIcs(days, { calName: 'Escala 12x36', label: 'Maria' });

  it('is RFC 5545 shaped with CRLF line ends', () => {
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('VERSION:2.0');
    expect(ics).toContain('BEGIN:VTIMEZONE');
    expect(ics).toContain('TZID:America/Sao_Paulo');
    expect(ics.split('\n').every((l) => l === '' || l.endsWith('\r'))).toBe(true);
  });

  it('has one VEVENT per shift with real start and end times', () => {
    expect((ics.match(/BEGIN:VEVENT/g) ?? []).length).toBe(shiftCount(days));
    expect(ics).toContain('DTSTART;TZID=America/Sao_Paulo:20270102T070000');
    expect(ics).toContain('DTEND;TZID=America/Sao_Paulo:20270102T190000');
    expect(ics).toContain('DTSTART;TZID=America/Sao_Paulo:20270104T070000');
  });

  it('folds long lines at 75 octets', () => {
    const folded = foldLine('SUMMARY:' + 'á'.repeat(80));
    for (const part of folded.split('\r\n')) expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75);
    expect(folded.split('\r\n').slice(1).every((l) => l.startsWith(' '))).toBe(true);
  });

  it('escapes commas and semicolons in text', () => {
    const e = buildIcs(days, { calName: 'A, B; C', label: '' });
    expect(e).toContain('A\\, B\\; C');
  });
});

describe('share link state', () => {
  it('parses a valid query', () => {
    const s = parseQuery('?escala=12x36&inicio=2027-01-02&hora=07:00&nome=Maria', patterns);
    expect(s).toMatchObject({ escala: '12x36', inicio: '2027-01-02', hora: '07:00', nome: 'Maria' });
  });

  it('falls back to defaults for bad values', () => {
    const s = parseQuery('?escala=nada&inicio=2027-02-31&hora=25:99', patterns);
    expect(s.escala).toBeUndefined();
    expect(s.inicio).toBeUndefined();
    expect(s.hora).toBeUndefined();
  });

  it('round-trips', () => {
    const q = buildQuery({ escala: '5x2', inicio: '2027-03-01', hora: '08:30', nome: 'Ana & Zé' });
    expect(parseQuery(q, patterns)).toMatchObject({ escala: '5x2', inicio: '2027-03-01', hora: '08:30', nome: 'Ana & Zé' });
  });

  it('limits the label length and strips control characters', () => {
    const s = parseQuery('?nome=' + encodeURIComponent('x'.repeat(200) + '\n'), patterns);
    expect(s.nome!.length).toBeLessThanOrEqual(40);
    expect(s.nome).not.toMatch(/[\u0000-\u001f]/);
  });
});

describe('opening month', () => {
  const jan27 = { year: 2027, month: 1 };
  it('keeps the example month until it is in the past', () => {
    expect(notBefore(jan27, { year: 2026, month: 12 })).toEqual(jan27);
    expect(notBefore(jan27, jan27)).toEqual(jan27);
  });
  it('moves on to the current month afterwards', () => {
    expect(notBefore(jan27, { year: 2027, month: 2 })).toEqual({ year: 2027, month: 2 });
    expect(notBefore({ year: 2027, month: 12 }, { year: 2028, month: 1 })).toEqual({ year: 2028, month: 1 });
  });
});
