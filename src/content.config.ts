import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const noticias = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/noticias' }),
  schema: z.object({
    titulo: z.string(),
    descricao: z.string(),
    data: z.coerce.date(),            // quando publicamos
    dataOriginal: z.coerce.date(),    // quando saiu no site oficial
    jogo: z.enum(['aqw', 'aq3d', 'infinity']),
    fonteUrl: z.string().url(),
    fonteTitulo: z.string(),
    fonteAutor: z.string().optional(),
    imagem: z.string().url().optional(),
    imagemAlt: z.string().optional(),
    tags: z.array(z.string()).default([]),
    faq: z.array(z.object({ p: z.string(), r: z.string() })).default([]),
    destaque: z.boolean().default(false),
  }),
});

export const collections = { noticias };
