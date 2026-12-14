import { getCollection, type CollectionEntry } from 'astro:content';

export type Post = CollectionEntry<'blog'>;

export const CATEGORIES = {
  escalas: { name: 'Escalas', description: 'Como funcionam as escalas de trabalho 12x36, 24x48, 5x2, 6x1 e outras, e como escolher a melhor.' },
  direitos: { name: 'Direitos', description: 'Jornada, adicional noturno, feriados, descanso semanal e a redução da jornada para 42 e 40 horas.' },
  calendarios: { name: 'Calendários', description: 'Feriados de 2027 e calendários para imprimir com a sua escala.' },
  rotina: { name: 'Rotina', description: 'Dicas de organização, sono e vida pessoal para quem trabalha em plantão.' },
} as const;
export type CategorySlug = keyof typeof CATEGORIES;

export async function allPosts(): Promise<Post[]> {
  const posts = await getCollection('blog');
  return posts.sort((a, b) => b.data.published.getTime() - a.data.published.getTime() || a.id.localeCompare(b.id));
}

export const postsForPattern = (posts: Post[], slug: string): Post[] =>
  posts.filter((p) => p.data.tool === slug || p.data.related.includes(slug));

export const dateBr = (d: Date): string =>
  `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
export const isoDay = (d: Date): string => d.toISOString().slice(0, 10);
