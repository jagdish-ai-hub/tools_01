// iCalendar (RFC 5545) export, built in the browser. One VEVENT per shift,
// wall-clock times in TZID America/Sao_Paulo (UTC-03:00, no DST since 2019).

import type { Day, Shift } from './engine';
import { formatHours } from './hours';

export const ICS_TZID = 'America/Sao_Paulo';

export interface IcsOptions {
  calName: string;
  /** Optional person or role label, shown in the event title. */
  label?: string;
  shiftTitle?: string;
  /** Fixed "now" for DTSTAMP (tests); defaults to the current time. */
  now?: Date;
}

export const escapeText = (s: string): string =>
  s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Folds a content line at 75 octets; continuation lines start with one space. */
export function foldLine(line: string): string {
  const enc = new TextEncoder();
  const parts: string[] = [];
  let cur = '';
  let curBytes = 0;
  let limit = 75;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (curBytes + b > limit) {
      parts.push(cur);
      cur = ' ';
      curBytes = 1;
      limit = 75;
    }
    cur += ch;
    curBytes += b;
  }
  parts.push(cur);
  return parts.join('\r\n');
}

const stamp = (iso: string): string => `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}00`;

const utcStamp = (d: Date): string =>
  `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}T` +
  `${String(d.getUTCHours()).padStart(2, '0')}${String(d.getUTCMinutes()).padStart(2, '0')}${String(d.getUTCSeconds()).padStart(2, '0')}Z`;

function describe(s: Shift): string {
  const lines = [`Duração: ${formatHours(s.hours)}`];
  if (s.night.clockMinutes > 0) {
    lines.push(
      `Horas noturnas (22h–05h): ${formatHours(s.night.clockMinutes / 60)} no relógio = ${formatHours(s.night.reducedHours)} em hora noturna reduzida`,
    );
  }
  lines.push('Gerado em guiadaescala.online. Informação geral: confira seu acordo ou convenção coletiva.');
  return lines.join('\n');
}

export function buildIcs(days: Day[], opts: IcsOptions): string {
  const now = utcStamp(opts.now ?? new Date());
  const title = (opts.label ? `${opts.label} · ` : '') + (opts.shiftTitle ?? 'Plantão');
  const out: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Guia da Escala//guiadaescala.online//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(opts.calName)}`,
    `X-WR-TIMEZONE:${ICS_TZID}`,
    'BEGIN:VTIMEZONE',
    `TZID:${ICS_TZID}`,
    'BEGIN:STANDARD',
    'DTSTART:19700101T000000',
    'TZOFFSETFROM:-0300',
    'TZOFFSETTO:-0300',
    'TZNAME:-03',
    'END:STANDARD',
    'END:VTIMEZONE',
  ];
  const seen = new Set<string>();
  for (const day of days) {
    for (const s of day.shifts) {
      if (seen.has(s.start)) continue;
      seen.add(s.start);
      out.push(
        'BEGIN:VEVENT',
        `UID:${stamp(s.start)}-${seen.size}@guiadaescala.online`,
        `DTSTAMP:${now}`,
        `DTSTART;TZID=${ICS_TZID}:${stamp(s.start)}`,
        `DTEND;TZID=${ICS_TZID}:${stamp(s.end)}`,
        `SUMMARY:${escapeText(title)}`,
        `DESCRIPTION:${escapeText(describe(s))}`,
        'TRANSP:OPAQUE',
        'END:VEVENT',
      );
    }
  }
  out.push('END:VCALENDAR');
  return out.map(foldLine).join('\r\n') + '\r\n';
}
