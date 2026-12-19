// HTML-string renderers shared by the Astro components (build time) and the
// browser tool (run time), so the calendar looks the same in both places.
// Pure functions: no DOM, no data imports.

import {
  MONTHS_PT,
  WEEKDAYS_LETTER,
  WEEKDAYS_PT,
  WEEKDAYS_SHORT,
  longDate,
  monthEnd,
  monthGrid,
  monthStart,
  addDays,
  parseDate,
  weekday,
} from './dates';
import type { Day, MonthSummary, Shift, WeekSummary } from './engine';
import { formatHours } from './hours';

export const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const MOON_SVG =
  '<svg class="icon-moon" viewBox="0 0 16 16" width="11" height="11" aria-hidden="true" focusable="false"><path fill="currentColor" d="M6.2 1.3a6.9 6.9 0 1 0 8.5 8.5A5.6 5.6 0 0 1 6.2 1.3z"/></svg>';

const hh = (iso: string): string => {
  const t = iso.slice(11, 16);
  return t.endsWith(':00') ? t.slice(0, 2) : t;
};

/** "07–19h" or "07:30–15:30h" */
export function shiftLabel(s: Shift): string {
  return `${hh(s.start)}–${hh(s.end)}h`;
}

const isNight = (s: Shift): boolean => s.night.clockMinutes > 0;

export type CellKind = 'work' | 'night' | 'partial' | 'rest';

export function dayKind(d: Day | undefined): CellKind {
  if (!d) return 'rest';
  if (d.status === 'work') return d.shifts.some(isNight) ? 'night' : 'work';
  if (d.status === 'partial') return 'partial';
  return 'rest';
}

/** Accessible, spoken description of one day. */
export function describeDay(d: Day, tag?: string): string {
  const { d: dd } = parseDate(d.date);
  const parts = [`${WEEKDAYS_PT[weekday(d.date)]}, ${dd} de ${MONTHS_PT[parseDate(d.date).m - 1]}`];
  if (d.shifts.length) {
    for (const s of d.shifts) {
      parts.push(
        `plantão das ${s.start.slice(11, 16)} às ${s.end.slice(11, 16)}${s.end.slice(0, 10) !== s.start.slice(0, 10) ? ' do dia seguinte' : ''}${isNight(s) ? ', noturno (22h–05h)' : ''}`,
      );
    }
  } else if (d.status === 'partial') {
    parts.push(`saída do plantão às ${d.carry[d.carry.length - 1].end.slice(11, 16)}`);
  } else {
    parts.push('folga');
  }
  if (d.holiday) parts.push(d.holiday.type === 'nacional' ? `feriado: ${d.holiday.name}` : `ponto facultativo: ${d.holiday.name}`);
  if (weekday(d.date) === 0) parts.push('domingo');
  if (tag) parts.push(tag);
  return parts.join(', ');
}

function cellTag(d: Day, prefix = ''): string {
  if (d.status === 'work') {
    const s = d.shifts[0];
    const extra = d.shifts.length > 1 ? ` +${d.shifts.length - 1}` : '';
    return `${prefix}${isNight(s) ? MOON_SVG : ''}${shiftLabel(s)}${extra}`;
  }
  if (d.status === 'partial') return `${prefix}até ${hh(d.carry[d.carry.length - 1].end)}h`;
  return `${prefix}folga`;
}

export interface MonthOptions {
  year: number;
  month: number;
  days: Day[];
  /** Second schedule drawn on the same grid (couples, teams). */
  days2?: Day[];
  labelA?: string;
  labelB?: string;
  /** Cells become buttons (browser tool). */
  interactive?: boolean;
  /** Selected date, for the aria-pressed state. */
  selected?: string;
  caption?: string;
}

export function renderMonth(o: MonthOptions): string {
  const byDate = new Map(o.days.map((d) => [d.date, d]));
  const byDate2 = o.days2 ? new Map(o.days2.map((d) => [d.date, d])) : undefined;
  const mm = String(o.month).padStart(2, '0');
  const head = WEEKDAYS_SHORT.map((w, i) => `<th scope="col" class="${i === 0 ? 'is-sun' : ''}"><abbr title="${WEEKDAYS_PT[i]}">${w}</abbr></th>`).join('');
  const rows = monthGrid(o.year, o.month)
    .map((week) => {
      const tds = week
        .map((date) => {
          const { m, d: num } = parseDate(date);
          const inMonth = m === o.month;
          const day = byDate.get(date);
          const classes = ['cal-cell'];
          if (!inMonth) classes.push('is-out');
          if (weekday(date) === 0) classes.push('is-sun');
          if (!day) return `<td class="${classes.join(' ')}"><span class="cal-num">${num}</span></td>`;
          const kind = dayKind(day);
          classes.push(`k-${kind}`);
          let hol = '';
          if (day.holiday) {
            const national = day.holiday.type === 'nacional';
            classes.push(national ? 'is-hol' : 'is-opt');
            hol = `<span class="cal-hol">${national ? 'feriado' : 'facult.'}</span>`;
          }
          const day2 = byDate2?.get(date);
          let tag = '';
          let aria = '';
          if (day2) {
            const bothRest = day.status !== 'work' && day2.status !== 'work';
            if (bothRest) {
              classes.push('is-both-rest');
              tag = `<span class="cal-tag"><strong>folga dos dois</strong></span>`;
              aria = 'os dois folgam';
            } else {
              tag = `<span class="cal-tag">${cellTag(day, 'A ')}</span><span class="cal-tag cal-tag-b">${cellTag(day2, 'B ')}</span>`;
              aria = `${o.labelB ?? 'B'}: ${describeDay(day2)}`;
            }
          } else {
            tag = `<span class="cal-tag">${cellTag(day)}</span>`;
          }
          const label = esc(`${num}, ${describeDay(day, aria)}`);
          const num2 = `<span class="cal-num">${num}</span>`;
          const inner = `${num2}${inMonth ? tag : ''}${inMonth ? hol : ''}`;
          const dateAttr = `data-date="${date}"`;
          if (o.interactive && inMonth) {
            const pressed = o.selected === date ? 'true' : 'false';
            classes.push('has-btn');
            return `<td class="${classes.join(' ')}"><button type="button" class="cal-btn" ${dateAttr} aria-pressed="${pressed}" aria-label="${label}">${inner}</button></td>`;
          }
          return `<td class="${classes.join(' ')}" ${dateAttr} title="${label}">${inner}</td>`;
        })
        .join('');
      return `<tr>${tds}</tr>`;
    })
    .join('');
  const caption = o.caption ?? `${MONTHS_PT[o.month - 1]} de ${o.year}`;
  return `<table class="cal" data-month="${o.year}-${mm}"><caption class="sr-only">${esc(caption)}</caption><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

export function renderLegend(opts: { compare?: boolean } = {}): string {
  const items: [string, string, string][] = [
    ['k-work', 'Trabalho', ''],
    ['k-night', 'Trabalho noturno (22h–05h)', MOON_SVG],
    ['k-partial', 'Saída do plantão', ''],
    ['k-rest', 'Folga', ''],
    ['is-hol', 'Feriado nacional', ''],
    ['is-opt', 'Ponto facultativo (facult.)', ''],
    ['is-sun', 'Domingo', ''],
  ];
  if (opts.compare) items.push(['is-both-rest', 'Folga dos dois', '']);
  return `<ul class="legend" aria-label="Legenda do calendário">${items
    .map(([cls, label, icon]) => `<li><span class="sw ${cls}" aria-hidden="true">${icon}</span>${label}</li>`)
    .join('')}</ul>`;
}

export interface YearOptions {
  year: number;
  days: Day[];
  days2?: Day[];
}

export function renderYear(o: YearOptions): string {
  const byDate = new Map(o.days.map((d) => [d.date, d]));
  const byDate2 = o.days2 ? new Map(o.days2.map((d) => [d.date, d])) : undefined;
  const months = Array.from({ length: 12 }, (_, i) => i + 1).map((m) => {
    const head = WEEKDAYS_LETTER.map((l, i) => `<th scope="col" class="${i === 0 ? 'is-sun' : ''}" abbr="${WEEKDAYS_PT[i]}">${l}</th>`).join('');
    const rows = monthGrid(o.year, m)
      .map((week) => {
        const tds = week
          .map((date) => {
            const { m: dm, d: num } = parseDate(date);
            if (dm !== m) return '<td class="mc is-out"></td>';
            const day = byDate.get(date);
            if (!day) return `<td class="mc">${num}</td>`;
            const classes = ['mc', `k-${dayKind(day)}`];
            if (weekday(date) === 0) classes.push('is-sun');
            if (day.holiday) classes.push(day.holiday.type === 'nacional' ? 'is-hol' : 'is-opt');
            const day2 = byDate2?.get(date);
            if (day2 && day.status !== 'work' && day2.status !== 'work') classes.push('is-both-rest');
            return `<td class="${classes.join(' ')}" title="${esc(describeDay(day))}">${num}</td>`;
          })
          .join('');
        return `<tr>${tds}</tr>`;
      })
      .join('');
    return `<section class="mini" aria-label="${MONTHS_PT[m - 1]} de ${o.year}"><h3>${MONTHS_PT[m - 1]}</h3><table class="mini-cal" data-month="${o.year}-${String(m).padStart(2, '0')}"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></section>`;
  });
  return `<div class="year-grid" data-year="${o.year}">${months.join('')}</div>`;
}

export interface YearRow {
  month: number;
  summary: MonthSummary;
}

export function renderYearTable(rows: YearRow[], extended: boolean): string {
  const tot = rows.reduce(
    (a, r) => ({
      shifts: a.shifts + r.summary.shifts,
      hours: a.hours + r.summary.hours,
      sundays: a.sundays + r.summary.sundaysWorked,
      hol: a.hol + r.summary.holidaysWorked,
      night: a.night + (extended ? r.summary.night.extendedReducedHours : r.summary.night.reducedHours),
    }),
    { shifts: 0, hours: 0, sundays: 0, hol: 0, night: 0 },
  );
  const body = rows
    .map(
      (r) =>
        `<tr><th scope="row">${MONTHS_PT[r.month - 1]}</th><td>${r.summary.shifts}</td><td>${formatHours(r.summary.hours)}</td><td>${r.summary.sundaysWorked}</td><td>${r.summary.holidaysWorked}</td><td>${r.summary.night.clockMinutes ? formatHours(extended ? r.summary.night.extendedReducedHours : r.summary.night.reducedHours) : '–'}</td></tr>`,
    )
    .join('');
  return `<div class="table-wrap"><table class="data year-table"><caption>Resumo do ano, mês a mês</caption><thead><tr><th scope="col">Mês</th><th scope="col">Plantões</th><th scope="col">Horas</th><th scope="col">Domingos</th><th scope="col">Feriados</th><th scope="col">Noturnas</th></tr></thead><tbody>${body}</tbody><tfoot><tr><th scope="row">Ano</th><td>${tot.shifts}</td><td>${formatHours(tot.hours)}</td><td>${tot.sundays}</td><td>${tot.hol}</td><td>${tot.night ? formatHours(tot.night) : '–'}</td></tr></tfoot></table></div>`;
}

// ---------------------------------------------------------------------------
// Monthly summary

const dm = (date: string): string => {
  const { m, d } = parseDate(date);
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
};

/** Which part of a week falls outside the month being shown, as a short note. */
function weekSpill(w: WeekSummary, year: number, month: number): string {
  const from = monthStart(year, month);
  const to = monthEnd(year, month);
  const parts: string[] = [];
  if (w.weekStart < from) {
    const last = addDays(from, -1);
    parts.push(`${dm(w.weekStart)} a ${dm(last)} são de ${MONTHS_PT[parseDate(last).m - 1].toLowerCase()}`);
  }
  if (w.weekEnd > to) {
    const first = addDays(to, 1);
    parts.push(`${dm(first)} a ${dm(w.weekEnd)} são de ${MONTHS_PT[parseDate(first).m - 1].toLowerCase()}`);
  }
  return parts.length ? `<small class="spill">${parts.join('; ')}: contam nesta semana, mas não aparecem neste calendário.</small>` : '';
}

function weekRow(w: WeekSummary, year: number, month: number, compensated: boolean): string {
  const flags: string[] = [];
  if (w.overLimit && compensated) flags.push(`<span class="flag">${formatHours(w.hours)}: compensa no ciclo</span>`);
  else if (w.overLimit) flags.push(`<span class="flag flag-warn">acima de ${w.limitHours}h</span>`);
  if (w.restShort) flags.push(`<span class="flag flag-warn">menos de ${w.limitRestDays} dias de descanso</span>`);
  if (!flags.length && w.complete) flags.push(`<span class="flag flag-ok">${compensated ? 'abaixo da média do ciclo' : 'dentro do limite'}</span>`);
  if (!w.complete) flags.push('<span class="flag">semana incompleta</span>');
  return `<tr><th scope="row">${dm(w.weekStart)} a ${dm(w.weekEnd)}${weekSpill(w, year, month)}</th><td>${formatHours(w.hours)}</td><td>${w.restDays}</td><td>${flags.join(' ')}</td></tr>`;
}

export interface SummaryOptions {
  summary: MonthSummary;
  year: number;
  month: number;
  extended: boolean;
  breakTaken: boolean;
  hasBreak: boolean;
  /** Average weekly hours over a full cycle. */
  cycleAverage: number;
  /** Limit in force at the end of the month. */
  limitHours: number;
  nightFootnote: string;
  /** Show the controls (browser tool only). */
  controls?: boolean;
  /** Cycle patterns: weeks with more and fewer hours offset each other, so the cycle average is what counts. */
  compensated?: boolean;
  compensatedNote?: string;
}

export function renderSummary(o: SummaryOptions): string {
  const s = o.summary;
  const n = s.night;
  const reduced = o.extended ? n.extendedReducedHours : n.reducedHours;
  const clock = o.extended ? n.extendedClockMinutes : n.clockMinutes;
  const nightLine =
    n.clockMinutes > 0
      ? `<p class="night-line"><strong>Horas noturnas (22h–05h):</strong> ${formatHours(clock / 60)} no relógio = ${formatHours(reduced)} em hora noturna reduzida (52m30s)</p>`
      : '<p class="night-line"><strong>Horas noturnas (22h–05h):</strong> nenhum plantão noturno neste mês.</p>';
  const controls = o.controls
    ? `<div class="toggles"><label class="check"><input type="checkbox" data-opt="extended"${o.extended ? ' checked' : ''}> Contar horas após 05h (prorrogação)</label>${
        o.hasBreak
          ? `<label class="check"><input type="checkbox" data-opt="break"${o.breakTaken ? ' checked' : ''}> Descontar o intervalo de refeição (não pago)</label>`
          : ''
      }</div>`
    : '';
  const over = s.weeksOverLimit;
  const weeks = s.weeks.filter((w) => w.complete).length;
  const tiles = [
    ['Plantões', String(s.shifts), `${s.workDays} dias com início de plantão`],
    ['Horas no mês', formatHours(s.hours), o.breakTaken ? 'intervalo descontado' : 'intervalo incluído'],
    ['Domingos trabalhados', String(s.sundaysWorked), ''],
    ['Feriados trabalhados', String(s.holidaysWorked), 'feriados nacionais'],
    o.compensated
      ? ['Média semanal do ciclo', formatHours(o.cycleAverage), `limite de ${o.limitHours}h por semana`]
      : ['Semanas acima do limite', `${over} de ${weeks}`, `limite de ${o.limitHours}h por semana`],
  ];
  const tileWarn = o.compensated ? o.cycleAverage > o.limitHours + 1e-6 : over > 0;
  const tilesHtml = tiles
    .map(
      ([l, v, h], i) =>
        `<div class="tile${i === 4 && tileWarn ? ' tile-warn' : ''}"><dt>${l}</dt><dd>${v}${h ? `<small>${h}</small>` : ''}</dd></div>`,
    )
    .join('');
  const avgNote = `<p class="avg">Média semanal do ciclo: <strong>${formatHours(o.cycleAverage)}</strong> (limite em ${MONTHS_PT[o.month - 1]} de ${o.year}: ${o.limitHours}h).${
    o.cycleAverage > o.limitHours + 1e-6 ? ' A média está acima do limite.' : ''
  }${o.compensated && o.compensatedNote ? ` ${esc(o.compensatedNote)}` : ''}</p>`;
  const weekTable = `<details class="weeks"><summary>Horas e folgas semana a semana</summary><div class="table-wrap"><table class="data"><thead><tr><th scope="col">Semana</th><th scope="col">Horas</th><th scope="col">Folgas</th><th scope="col">Situação</th></tr></thead><tbody>${s.weeks.map((w) => weekRow(w, o.year, o.month, !!o.compensated)).join('')}</tbody></table></div>${s.weeks.some((w) => w.weekStart < monthStart(o.year, o.month) || w.weekEnd > monthEnd(o.year, o.month)) ? '<p class="footnote">O limite de horas é semanal. Por isso as semanas que passam de um mês para outro somam todos os plantões da semana, inclusive os dos dias que aparecem apagados no calendário.</p>' : ''}</details>`;
  return `<div class="summary"><h3>Resumo de ${MONTHS_PT[o.month - 1]} de ${o.year}</h3><dl class="tiles">${tilesHtml}</dl>${avgNote}${weekTable}<div class="night"><h4>Horas noturnas</h4>${nightLine}${controls}<p class="footnote">${esc(o.nightFootnote)}</p></div></div>`;
}

export const dayDetail = (d: Day): string => {
  const lines: string[] = [`<strong>${longDate(d.date)}</strong> · ${WEEKDAYS_PT[weekday(d.date)]}`];
  if (d.shifts.length) {
    for (const s of d.shifts) {
      const next = s.end.slice(0, 10) !== s.start.slice(0, 10);
      lines.push(
        `Plantão das ${s.start.slice(11, 16)} às ${s.end.slice(11, 16)}${next ? ' (dia seguinte)' : ''} · ${formatHours(s.hours)}`,
      );
      if (isNight(s)) {
        lines.push(
          `${MOON_SVG} noturno (22h–05h): ${formatHours(s.night.clockMinutes / 60)} no relógio = ${formatHours(s.night.reducedHours)} em hora noturna reduzida`,
        );
      }
    }
  } else if (d.status === 'partial') {
    lines.push(`Saída do plantão às ${d.carry[d.carry.length - 1].end.slice(11, 16)}. Depois, folga.`);
  } else {
    lines.push('Folga.');
  }
  if (d.holiday) lines.push(`${d.holiday.type === 'nacional' ? 'Feriado nacional' : 'Ponto facultativo'}: ${esc(d.holiday.name)}`);
  if (weekday(d.date) === 0) lines.push('Domingo');
  return lines.map((l) => `<p>${l}</p>`).join('');
};
