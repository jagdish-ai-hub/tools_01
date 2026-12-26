// Turns tool state into HTML. Used at build time (ShiftTool.astro, the static
// worked examples) and in the browser (src/scripts/tool.ts).

import {
  MONTHS_PT,
  endOfWeek,
  longDate,
  monthEnd,
  monthStart,
  startOfWeek,
} from './dates';
import {
  cycleAverageWeeklyHours,
  generateSchedule,
  limitFor,
  monthlySummary,
  withHoursPerDay,
  type Block,
  type Holiday,
  type LimitEntry,
  type Pattern,
} from './engine';
import { formatHours } from './hours';
import { renderLegend, renderMonth, renderSummary, renderYear, renderYearTable } from './render';

export interface SlimPattern {
  slug: string;
  name: string;
  short: string;
  unit: 'hours' | 'days';
  cycle: Block[];
  defaultStartTime: string;
  breakMinutes: number;
  cycleLabel: string;
  exampleDate: string;
}

export interface ToolData {
  patterns: SlimPattern[];
  limits: LimitEntry[];
  holidays: Holiday[];
  nightFootnote: string;
  disclaimer: string;
}

export interface ViewState {
  escala: string;
  inicio: string;
  hora: string;
  /** Hours per workday for day-based patterns; undefined = pattern default. */
  horas?: number;
  nome: string;
  year: number;
  month: number;
  view: 'mes' | 'ano';
  escala2?: string;
  inicio2: string;
  hora2: string;
  extended: boolean;
  breakTaken: boolean;
  selected?: string;
}

export const findPattern = (data: ToolData, slug: string): SlimPattern => {
  const p = data.patterns.find((x) => x.slug === slug);
  if (!p) throw new Error(`Unknown pattern ${slug}`);
  return p;
};

export function defaultHoursPerDay(p: SlimPattern): number | undefined {
  if (p.unit !== 'days') return undefined;
  return p.cycle.find((b) => b.kind === 'work')?.hoursPerDay;
}

export function defaultsFor(p: SlimPattern): { inicio: string; hora: string } {
  return { inicio: p.exampleDate, hora: p.defaultStartTime };
}

const resolve = (data: ToolData, slug: string, horas?: number): Pattern => {
  const p = findPattern(data, slug) as unknown as Pattern;
  return horas ? withHoursPerDay(p, horas) : p;
};

export interface Views {
  monthHtml: string;
  legendHtml: string;
  yearHtml: string;
  yearTableHtml: string;
  summaryHtml: string;
  label: string;
  printTitle: string;
  printSub: string;
  cycleInfo: string;
}

export function buildViews(state: ViewState, data: ToolData): Views {
  const sp = findPattern(data, state.escala);
  const p1 = resolve(data, state.escala, state.horas);
  const p2 = state.escala2 ? resolve(data, state.escala2) : undefined;
  const sum = { limits: data.limits, breakTaken: state.breakTaken };
  const gen = (p: Pattern, inicio: string, hora: string, from: string, to: string) =>
    generateSchedule(p, inicio, hora, from, to, data.holidays);

  const mFrom = startOfWeek(monthStart(state.year, state.month));
  const mTo = endOfWeek(monthEnd(state.year, state.month));
  const days1 = gen(p1, state.inicio, state.hora, mFrom, mTo);
  const days2 = p2 ? gen(p2, state.inicio2, state.hora2, mFrom, mTo) : undefined;

  const avg = cycleAverageWeeklyHours(p1, state.breakTaken);
  const monthSummary = monthlySummary(days1, state.year, state.month, sum);
  const limitHours = limitFor(monthEnd(state.year, state.month), data.limits).weeklyHours;
  const hasBreak = sp.unit === 'hours' && sp.breakMinutes > 0 && sp.cycle.some((b) => (b.hours ?? 0) > 6);

  const yFrom = startOfWeek(`${state.year}-01-01`);
  const yTo = endOfWeek(`${state.year}-12-31`);
  const yd1 = gen(p1, state.inicio, state.hora, yFrom, yTo);
  const yd2 = p2 ? gen(p2, state.inicio2, state.hora2, yFrom, yTo) : undefined;
  const rows = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, summary: monthlySummary(yd1, state.year, i + 1, sum) }));

  const month = MONTHS_PT[state.month - 1];
  const subj = state.nome ? ` · ${state.nome}` : '';
  return {
    monthHtml: renderMonth({
      year: state.year,
      month: state.month,
      days: days1,
      days2,
      interactive: true,
      selected: state.selected,
      labelB: p2?.name,
    }),
    legendHtml: renderLegend({ compare: !!p2 }),
    yearHtml: renderYear({ year: state.year, days: yd1, days2: yd2 }),
    yearTableHtml: renderYearTable(rows, state.extended),
    summaryHtml: renderSummary({
      summary: monthSummary,
      year: state.year,
      month: state.month,
      extended: state.extended,
      breakTaken: state.breakTaken,
      hasBreak,
      cycleAverage: avg,
      limitHours,
      nightFootnote: data.nightFootnote,
      controls: true,
      compensated: sp.unit === 'hours',
      compensatedNote:
        sp.slug === '12x36'
          ? `Na 12x36, semanas de 48h e 36h se compensam: média de ${formatHours(avg)} (CLT, art. 59-A).`
          : 'Em escalas por plantão, semanas com mais e com menos horas se compensam; vale a média do ciclo. Confira o seu acordo ou convenção coletiva.',
    }),
    label: state.view === 'mes' ? `${month} ${state.year}` : String(state.year),
    printTitle: `${sp.name}${subj}${p2 ? ` e ${p2.name}` : ''}`,
    printSub:
      (state.view === 'mes' ? `${month} de ${state.year}` : `Ano de ${state.year}`) +
      ` · primeiro plantão em ${longDate(state.inicio)} às ${state.hora}`,
    cycleInfo: `${sp.cycleLabel} · média de ${formatHours(avg)} por semana`,
  };
}

/** The later of the two months, so an old example or saved month never opens in the past. */
export function notBefore(shown: { year: number; month: number }, today: { year: number; month: number }): { year: number; month: number } {
  return shown.year * 12 + shown.month >= today.year * 12 + today.month
    ? { year: shown.year, month: shown.month }
    : { year: today.year, month: today.month };
}

export function initialState(data: ToolData, slug: string, year = 2027, month = 1): ViewState {
  const p = findPattern(data, slug);
  const d = defaultsFor(p);
  return {
    escala: slug,
    inicio: d.inicio,
    hora: d.hora,
    nome: '',
    year: Number(d.inicio.slice(0, 4)) || year,
    month: Number(d.inicio.slice(5, 7)) || month,
    view: 'mes',
    inicio2: d.inicio,
    hora2: d.hora,
    extended: true,
    breakTaken: false,
  };
}
