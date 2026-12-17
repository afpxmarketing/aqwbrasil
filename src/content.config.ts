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
    oculto: z.boolean().optional(),
    faq: z.array(z.object({ p: z.string(), r: z.string() })).default([]),
    destaque: z.boolean().default(false),
  }),
});

const guias = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/guias' }),
  schema: z.object({
    titulo: z.string(),
    descricao: z.string(),
    categoria: z.enum(['classes', 'missoes', 'conquistas', 'farm', 'iniciantes', 'dicas', 'eventos']),
    jogo: z.enum(['aqw', 'aq3d', 'infinity']).default('aqw'),
    publicado: z.coerce.date(),
    atualizado: z.coerce.date(),
    nivel: z.enum(['Iniciante', 'Intermediário', 'Avançado']).optional(),
    resposta: z.string().optional(),   // resposta direta de 2 a 3 frases que abre o guia
    arte: z.string().optional(),
    capa: z.string().optional(),
    capaFonte: z.string().url().optional(),
    capaTransparente: z.boolean().optional(),
    tags: z.array(z.string()).default([]),
    oculto: z.boolean().optional(),
    destaque: z.boolean().optional(),
    faq: z.array(z.object({ p: z.string(), r: z.string() })).default([]),
    fontes: z.array(z.object({ nome: z.string(), url: z.string().url(), licenca: z.string().optional() })).default([]),
  }),
});

const videos = defineCollection({
  loader: glob({ pattern: '**/*.json', base: './src/content/videos' }),
  schema: z.object({
    videoId: z.string(),
    titulo: z.string(),
    canal: z.string(),
    canalHandle: z.string(),
    canalId: z.string(),
    data: z.coerce.date(),
    jogo: z.enum(['aqw', 'aq3d', 'infinity']).default('aqw'),
    resumo: z.string().default(''),
    curto: z.boolean().default(false),
  }),
});

export const collections = { noticias, guias, videos };
