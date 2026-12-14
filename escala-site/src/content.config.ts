import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog' }),
  schema: z
    .object({
      title: z.string().max(60),
      description: z.string().max(155),
      category: z.enum(['escalas', 'direitos', 'calendarios', 'rotina']),
      keyword: z.string(),
      tool: z.string(),
      related: z.array(z.string()).default([]),
      published: z.coerce.date(),
      updated: z.coerce.date(),
      legalCheck: z.coerce.date().optional(),
    })
    .refine((d) => d.category !== 'direitos' || !!d.legalCheck, {
      message: 'legalCheck is required for "direitos" articles',
      path: ['legalCheck'],
    }),
});

export const collections = { blog };
