// The calendar tool: the only JavaScript the site ships. It reads the slim JSON
// that ShiftTool.astro embeds, so it needs no fetch.

import { addDays, endOfWeek, isValidDate, isValidTime, startOfWeek } from '../lib/dates';
import { generateSchedule, withHoursPerDay, type Pattern } from '../lib/engine';
import { buildIcs } from '../lib/ics';
import { dayDetail } from '../lib/render';
import { buildQuery, cleanLabel, parseQuery, type ToolState } from '../lib/url-state';
import {
  buildViews,
  defaultHoursPerDay,
  defaultsFor,
  findPattern,
  initialState,
  notBefore,
  type ToolData,
  type ViewState,
} from '../lib/view';

const STORE_KEY = 'guiadaescala:v1';

function init(): void {
  const root = document.getElementById('ferramenta');
  const dataEl = document.getElementById('tool-data');
  if (!root || !dataEl) return;
  const data = JSON.parse(dataEl.textContent ?? '{}') as ToolData;
  const pagePattern = root.dataset.defaultPattern ?? '12x36';
  const isHome = location.pathname === '/';

  const $ = <T extends HTMLElement>(sel: string): T => root.querySelector(sel) as T;
  const form = $<HTMLFormElement>('#tool-form');
  const el = {
    escala: form.elements.namedItem('escala') as HTMLSelectElement,
    inicio: form.elements.namedItem('inicio') as HTMLInputElement,
    hora: form.elements.namedItem('hora') as HTMLInputElement,
    horas: form.elements.namedItem('horas') as HTMLInputElement,
    nome: form.elements.namedItem('nome') as HTMLInputElement,
    escala2: form.elements.namedItem('escala2') as HTMLSelectElement,
    inicio2: form.elements.namedItem('inicio2') as HTMLInputElement,
    hora2: form.elements.namedItem('hora2') as HTMLInputElement,
  };
  const out = {
    month: $('#cal-month'),
    legend: $('#legend'),
    legendYear: $('#legend-year'),
    year: $('#cal-year'),
    yearTable: $('#year-table'),
    summary: $('#summary'),
    detail: $('#day-detail'),
    label: $('#nav-label'),
    phTitle: $('#ph-title'),
    phSub: $('#ph-sub'),
    cycle: $('#cycle-info'),
    panelMes: $('#panel-mes'),
    panelAno: $('#panel-ano'),
    holNote: $('#hol-note'),
    horasField: $('#horas-field'),
    horasHint: $('#horas-hint'),
  };

  const state: ViewState = { ...initialState(data, pagePattern), view: root.dataset.startView === 'ano' ? 'ano' : 'mes' };
  const holidayYears = new Set(data.holidays.map((h) => Number(h.date.slice(0, 4))));
  let hasQuery = false;

  // Open on the current month once the example or saved month is in the past.
  // Year pages (/escala/x/2027/) stay on their own year.
  const isYearPage = root.dataset.startView === 'ano';
  const skipPastMonths = (): void => {
    if (isYearPage) return;
    const now = new Date();
    Object.assign(state, notBefore(state, { year: now.getFullYear(), month: now.getMonth() + 1 }));
  };

  // --- Restore: URL params win over localStorage, which wins over defaults. ---
  const apply = (s: ToolState): void => {
    if (s.escala) {
      state.escala = s.escala;
      const d = defaultsFor(findPattern(data, s.escala));
      state.inicio = d.inicio;
      state.hora = d.hora;
    }
    if (s.inicio) state.inicio = s.inicio;
    if (s.hora) state.hora = s.hora;
    if (s.horas) state.horas = s.horas;
    if (s.nome) state.nome = s.nome;
    if (s.escala2) {
      state.escala2 = s.escala2;
      const d2 = defaultsFor(findPattern(data, s.escala2));
      state.inicio2 = s.inicio2 ?? d2.inicio;
      state.hora2 = s.hora2 ?? d2.hora;
    }
    const mes = s.mes ?? undefined;
    if (mes) {
      state.year = Number(mes.slice(0, 4));
      state.month = Number(mes.slice(5, 7));
    } else {
      state.year = Number(state.inicio.slice(0, 4));
      state.month = Number(state.inicio.slice(5, 7));
    }
  };

  const fromUrl = parseQuery(location.search, data.patterns);
  hasQuery = Object.keys(fromUrl).length > 0;
  if (hasQuery) {
    apply(fromUrl);
  } else {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null') as ToolState | null;
      if (saved && typeof saved === 'object') {
        const clean = parseQuery(buildQuery(saved), data.patterns);
        // On a pattern page, only restore inputs saved for that same pattern.
        if (isHome || clean.escala === pagePattern) apply(clean);
      }
    } catch {
      /* private mode or bad data: ignore */
    }
    skipPastMonths();
  }

  // --- Rendering ---
  const toQuery = (): ToolState => {
    const sp = findPattern(data, state.escala);
    const def = defaultHoursPerDay(sp);
    return {
      escala: state.escala,
      inicio: state.inicio,
      hora: state.hora,
      horas: state.horas && def && Math.abs(state.horas - def) > 0.01 ? state.horas : undefined,
      nome: state.nome || undefined,
      mes: `${state.year}-${String(state.month).padStart(2, '0')}`,
      escala2: state.escala2,
      inicio2: state.escala2 ? state.inicio2 : undefined,
      hora2: state.escala2 ? state.hora2 : undefined,
    };
  };

  const shareUrl = (): string => `${location.origin}${location.pathname}${buildQuery(toQuery())}`;

  const syncForm = (): void => {
    const sp = findPattern(data, state.escala);
    el.escala.value = state.escala;
    el.inicio.value = state.inicio;
    el.hora.value = state.hora;
    el.nome.value = state.nome;
    el.escala2.value = state.escala2 ?? '';
    el.inicio2.value = state.inicio2;
    el.hora2.value = state.hora2;
    const def = defaultHoursPerDay(sp);
    out.horasField.hidden = sp.unit !== 'days';
    if (def) {
      el.horas.value = String(Math.round((state.horas ?? def) * 100) / 100);
      const wk = (def * (sp.cycle.filter((b) => b.kind === 'work').reduce((n, b) => n + (b.days ?? 0), 0))) /
        sp.cycle.reduce((n, b) => n + (b.days ?? 0), 0);
      out.horasHint.textContent = `Padrão da escala: ${Math.floor(def)}h${String(Math.round((def % 1) * 60)).padStart(2, '0')} por dia (média de ${(wk * 7).toFixed(1).replace('.', ',')}h por semana).`;
    }
    const compare = root.querySelector<HTMLDetailsElement>('#compare');
    const more = root.querySelector<HTMLDetailsElement>('#more');
    if (compare && state.escala2) compare.open = true;
    if (more && (state.escala2 || state.nome)) more.open = true;
  };

  const render = (): void => {
    const v = buildViews(state, data);
    out.month.innerHTML = v.monthHtml;
    out.legend.innerHTML = v.legendHtml;
    out.legendYear.innerHTML = v.legendHtml;
    out.year.innerHTML = v.yearHtml;
    out.yearTable.innerHTML = v.yearTableHtml;
    out.summary.innerHTML = v.summaryHtml;
    out.label.textContent = v.label;
    out.phTitle.textContent = v.printTitle;
    out.phSub.textContent = v.printSub;
    out.cycle.textContent = v.cycleInfo;
    out.holNote.hidden = holidayYears.has(state.year);
    out.panelMes.hidden = state.view !== 'mes';
    out.panelAno.hidden = state.view !== 'ano';
    root.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === state.view)));
    out.detail.innerHTML = '';
    state.selected = undefined;
  };

  const persist = (writeUrl: boolean): void => {
    const q = toQuery();
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(q));
    } catch {
      /* ignore */
    }
    if (writeUrl) history.replaceState(null, '', `${location.pathname}${buildQuery(q)}`);
  };

  // --- Events ---
  const readForm = (changed: string): void => {
    const sp = findPattern(data, el.escala.value);
    if (changed === 'escala') {
      const d = defaultsFor(sp);
      state.escala = sp.slug;
      state.hora = d.hora;
      state.horas = undefined;
      if (!isValidDate(el.inicio.value)) state.inicio = d.inicio;
    } else {
      if (isValidDate(el.inicio.value)) state.inicio = el.inicio.value;
      if (isValidTime(el.hora.value)) state.hora = el.hora.value;
      const h = Number(el.horas.value);
      const def = defaultHoursPerDay(sp);
      state.horas = def && h >= 1 && h <= 12 && Math.abs(h - def) > 0.01 ? h : undefined;
    }
    state.nome = cleanLabel(el.nome.value);
    state.escala2 = el.escala2.value || undefined;
    if (state.escala2) {
      if (changed === 'escala2') {
        const d2 = defaultsFor(findPattern(data, state.escala2));
        state.inicio2 = isValidDate(el.inicio2.value) ? el.inicio2.value : d2.inicio;
        state.hora2 = d2.hora;
      } else {
        if (isValidDate(el.inicio2.value)) state.inicio2 = el.inicio2.value;
        if (isValidTime(el.hora2.value)) state.hora2 = el.hora2.value;
      }
    }
    if (changed === 'inicio' || changed === 'escala') {
      state.year = Number(state.inicio.slice(0, 4));
      state.month = Number(state.inicio.slice(5, 7));
      if (changed === 'escala') skipPastMonths();
    }
    syncForm();
    render();
    persist(true);
  };

  form.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    if (t.name === 'nome') {
      state.nome = cleanLabel(t.value);
      out.phTitle.textContent = buildViews(state, data).printTitle;
      persist(true);
      return;
    }
    if (t instanceof HTMLSelectElement) return; // handled on change
    if (t.name === 'inicio' && !isValidDate(t.value)) return;
    if (t.name === 'inicio2' && !isValidDate(t.value)) return;
    readForm(t.name);
  });
  form.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    if (t instanceof HTMLSelectElement) readForm(t.name);
  });
  form.addEventListener('submit', (e) => e.preventDefault());

  root.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const view = target.closest<HTMLElement>('[data-view]');
    if (view && root.contains(view)) {
      state.view = view.dataset.view === 'ano' ? 'ano' : 'mes';
      render();
      persist(true);
      return;
    }
    const nav = target.closest<HTMLElement>('[data-nav]');
    if (nav) {
      const step = Number(nav.dataset.nav);
      if (state.view === 'ano') state.year += step;
      else {
        let m = state.month + step;
        let y = state.year;
        if (m < 1) { m = 12; y--; }
        if (m > 12) { m = 1; y++; }
        state.month = m;
        state.year = y;
      }
      render();
      persist(true);
      return;
    }
    const cell = target.closest<HTMLButtonElement>('.cal-btn');
    if (cell) {
      const date = cell.dataset.date!;
      root.querySelectorAll('.cal-btn[aria-pressed="true"]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
      if (state.selected === date) {
        state.selected = undefined;
        out.detail.innerHTML = '';
        return;
      }
      state.selected = date;
      cell.setAttribute('aria-pressed', 'true');
      const sp = findPattern(data, state.escala);
      const def = defaultHoursPerDay(sp);
      const p = withHoursPerDay(sp as unknown as Pattern, state.horas ?? def ?? 8);
      const day = generateSchedule(p, state.inicio, state.hora, startOfWeek(date), endOfWeek(date), data.holidays).find((d) => d.date === date);
      if (day) out.detail.innerHTML = dayDetail(day);
      return;
    }
    const act = target.closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act) void handleAction(act);
  });

  root.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    const opt = t.dataset?.opt;
    if (!opt) return;
    if (opt === 'extended') state.extended = t.checked;
    if (opt === 'break') state.breakTaken = t.checked;
    const v = buildViews(state, data);
    out.summary.innerHTML = v.summaryHtml;
    out.yearTable.innerHTML = v.yearTableHtml;
    out.cycle.textContent = v.cycleInfo;
  });

  // --- Actions ---
  let toastTimer = 0;
  const toast = (msg: string): void => {
    document.querySelector('.toast')?.remove();
    const t = document.createElement('div');
    t.className = 'toast';
    t.setAttribute('role', 'status');
    t.textContent = msg;
    document.body.appendChild(t);
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => t.remove(), 2400);
  };

  const shareText = (): string => {
    const sp = findPattern(data, state.escala);
    return `Minha escala ${sp.short} de ${state.year}: ${shareUrl()}`;
  };

  const handleAction = async (act: string): Promise<void> => {
    if (act === 'print') {
      const cls = state.view === 'ano' ? 'print-year' : 'print-month';
      document.body.classList.add(cls);
      const wasHidden = [out.panelMes.hidden, out.panelAno.hidden];
      // Print only the active view; both panels exist in the DOM.
      out.panelMes.hidden = state.view !== 'mes';
      out.panelAno.hidden = state.view !== 'ano';
      const done = (): void => {
        document.body.classList.remove(cls);
        out.panelMes.hidden = wasHidden[0];
        out.panelAno.hidden = wasHidden[1];
        window.removeEventListener('afterprint', done);
      };
      window.addEventListener('afterprint', done);
      window.print();
    } else if (act === 'ics') {
      const sp = findPattern(data, state.escala);
      const def = defaultHoursPerDay(sp);
      const p = state.horas && def ? withHoursPerDay(sp as unknown as Pattern, state.horas) : (sp as unknown as Pattern);
      const days = generateSchedule(p, state.inicio, state.hora, `${state.year}-01-01`, addDays(`${state.year + 1}-01-01`, -1), data.holidays);
      const ics = buildIcs(days, {
        calName: `${sp.name} ${state.year}`,
        label: state.nome || undefined,
        shiftTitle: sp.unit === 'hours' ? 'Plantão' : 'Trabalho',
      });
      const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `escala-${sp.short}-${state.year}.ics`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast('Arquivo .ics baixado. Abra-o para importar na agenda.');
    } else if (act === 'whatsapp') {
      window.open(`https://wa.me/?text=${encodeURIComponent(shareText())}`, '_blank', 'noopener');
    } else if (act === 'copy') {
      const url = shareUrl();
      try {
        await navigator.clipboard.writeText(url);
        toast('Link copiado');
      } catch {
        window.prompt('Copie o link da sua escala:', url);
      }
    } else if (act === 'share') {
      try {
        await navigator.share({ title: `Escala ${findPattern(data, state.escala).short}`, text: `Minha escala ${findPattern(data, state.escala).short} de ${state.year}`, url: shareUrl() });
      } catch {
        /* user dismissed */
      }
    } else if (act === 'reset') {
      const fresh = initialState(data, pagePattern);
      Object.assign(state, fresh, { view: state.view });
      skipPastMonths();
      try { localStorage.removeItem(STORE_KEY); } catch { /* ignore */ }
      history.replaceState(null, '', location.pathname);
      syncForm();
      render();
    }
  };

  if (typeof navigator.share === 'function') root.querySelector<HTMLElement>('[data-act="share"]')!.hidden = false;

  syncForm();
  if (window.matchMedia('(min-width: 1000px)').matches) root.querySelector<HTMLDetailsElement>('#more')!.open = true;
  let saved = false;
  try { saved = !!localStorage.getItem(STORE_KEY); } catch { /* ignore */ }
  const built = initialState(data, pagePattern);
  if (hasQuery || saved || state.year !== built.year || state.month !== built.month) render();
  else out.holNote.hidden = holidayYears.has(state.year);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
