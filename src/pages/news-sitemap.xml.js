// Sitemap do Google Notícias: só matérias das últimas 48 horas.
import { SITE } from '../../site.config.mjs';
import { todasNoticias } from '../lib/util.js';

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export async function GET() {
  const limite = Date.now() - 48 * 3600 * 1000;
  let lista = (await todasNoticias()).filter((n) => n.data.data.getTime() > limite);
  if (!lista.length) lista = (await todasNoticias()).slice(0, 1);
  const itens = lista.map((n) => `
  <url>
    <loc>${SITE.url}/noticias/${n.id}/</loc>
    <news:news>
      <news:publication><news:name>${esc(SITE.nome)}</news:name><news:language>pt</news:language></news:publication>
      <news:publication_date>${n.data.data.toISOString()}</news:publication_date>
      <news:title>${esc(n.data.titulo)}</news:title>
    </news:news>
  </url>`).join('');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">${itens}
</urlset>`, { headers: { 'content-type': 'application/xml; charset=utf-8' } });
}
