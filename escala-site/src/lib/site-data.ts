// Typed access to src/data/*.json. Server side only (build time): the browser
// tool receives a slim JSON blob instead (see toolData()).

import patternsJson from '../data/patterns.json';
import site from '../data/site.json';
import limits from '../data/limits.json';
import h2026 from '../data/holidays-2026.json';
import h2027 from '../data/holidays-2027.json';
import questionsJson from '../data/questions.json';
import type { Holiday, LimitEntry, Pattern } from './engine';
import type { ToolData } from './view';

export interface FaqItem { q: string; a: string }
export interface PatternData extends Pattern {
  short: string;
  cycleLabel: string;
  cycleDays: string;
  shiftsIn28: string;
  typicalUse: string;
  tagline: string;
  title: string;
  metaDescription: string;
  h1: string;
  ogTitle: string;
  intro: string;
  explanation: { h2: string; body: string[] }[];
  example: { date: string; time: string; heading: string; text: string };
  legalNotes: string[];
  faq: FaqItem[];
  questions: string[];
  related: string[];
}

export interface QuestionData {
  slug: string;
  keyword: string;
  title: string;
  metaDescription: string;
  shortAnswer: string;
  embedTool: string;
  sections: { h2: string; body: string[] }[];
  faq: FaqItem[];
  related: string[];
  relatedPatterns?: string[];
  legal: boolean;
  calculator?: 'adicional-noturno';
  tables?: { caption: string; head: string[]; rows: string[][] }[];
  sources: { label: string; url: string }[];
}

export const siteData = site;
export const limitsData = limits as LimitEntry[];
export const patterns = patternsJson as unknown as PatternData[];
export const questions = questionsJson as unknown as QuestionData[];
export const holidaysByYear: Record<number, Holiday[]> = {
  2026: h2026.holidays,
  2027: h2027.holidays,
};
export const allHolidays: Holiday[] = [...h2026.holidays, ...h2027.holidays];
/** Listed as text on the holidays page only: these days apply just in Brasília, so calendars skip them. */
export const brasiliaOnly2027 = h2027.brasiliaOnly as Holiday[];
export const holidaysSource: Record<number, string> = { 2026: h2026.source, 2027: h2027.source };

export const getPattern = (slug: string): PatternData => {
  const p = patterns.find((x) => x.slug === slug);
  if (!p) throw new Error(`Unknown pattern: ${slug}`);
  return p;
};
export const getQuestion = (slug: string): QuestionData => {
  const q = questions.find((x) => x.slug === slug);
  if (!q) throw new Error(`Unknown question: ${slug}`);
  return q;
};

/** What the browser tool needs, nothing more (no copy). */
export function toolData(): ToolData {
  return {
    patterns: patterns.map((p) => ({
      slug: p.slug,
      name: p.name,
      short: p.short,
      unit: p.unit,
      cycle: p.cycle,
      defaultStartTime: p.defaultStartTime,
      breakMinutes: p.breakMinutes ?? 0,
      cycleLabel: p.cycleLabel,
      exampleDate: p.example.date,
    })),
    limits: limitsData,
    holidays: allHolidays.map(({ date, name, type }) => ({ date, name, type })),
    nightFootnote: site.nightFootnote,
    disclaimer: site.disclaimer,
  };
}

export const absoluteUrl = (path: string): string => new URL(path, site.url).toString();
