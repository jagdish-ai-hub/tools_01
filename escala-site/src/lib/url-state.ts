// Share-link state in the URL query, e.g.
//   ?escala=12x36&inicio=2027-01-02&hora=07:00&nome=Maria
// Every value is validated; bad values are ignored so the form falls back to defaults.

import { isValidDate, isValidTime } from './dates';

export interface ToolState {
  escala?: string;
  inicio?: string;
  hora?: string;
  nome?: string;
  /** Hours per workday for day-based patterns. */
  horas?: number;
  /** Month shown, "YYYY-MM". */
  mes?: string;
  /** Optional second pattern on the same grid. */
  escala2?: string;
  inicio2?: string;
  hora2?: string;
}

const MAX_LABEL = 40;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export const cleanLabel = (s: string): string =>
  s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_LABEL);

export function parseQuery(search: string, patterns: readonly { slug: string }[]): ToolState {
  const q = new URLSearchParams(search);
  const slugs = new Set(patterns.map((p) => p.slug));
  const out: ToolState = {};
  const escala = q.get('escala');
  if (escala && slugs.has(escala)) out.escala = escala;
  const inicio = q.get('inicio');
  if (isValidDate(inicio)) out.inicio = inicio;
  const hora = q.get('hora');
  if (isValidTime(hora)) out.hora = hora;
  const nome = q.get('nome');
  if (nome) {
    const c = cleanLabel(nome);
    if (c) out.nome = c;
  }
  const horas = Number(q.get('horas'));
  if (q.get('horas') && Number.isFinite(horas) && horas >= 1 && horas <= 24) out.horas = horas;
  const mes = q.get('mes');
  if (mes && MONTH_RE.test(mes)) out.mes = mes;
  const escala2 = q.get('escala2');
  if (escala2 && slugs.has(escala2)) {
    out.escala2 = escala2;
    const i2 = q.get('inicio2');
    if (isValidDate(i2)) out.inicio2 = i2;
    const h2 = q.get('hora2');
    if (isValidTime(h2)) out.hora2 = h2;
  }
  return out;
}

export function buildQuery(state: ToolState): string {
  const q = new URLSearchParams();
  const order: (keyof ToolState)[] = ['escala', 'inicio', 'hora', 'horas', 'nome', 'mes', 'escala2', 'inicio2', 'hora2'];
  for (const k of order) {
    const v = state[k];
    if (v !== undefined && v !== '') q.set(k, String(v));
  }
  // Keep HH:MM readable in shared links ("hora=07:00").
  const s = q.toString().replace(/%3A/g, ':');
  return s ? `?${s}` : '';
}
