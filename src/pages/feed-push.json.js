// Lista das novidades mais recentes, lida pelo cron da Hostinger para disparar
// as notificações push (notícias, guias e vídeos da comunidade).
import { SITE } from '../../site.config.mjs';
import { todasNoticias, todosGuias, todosVideos, urlNoticia, urlGuia, urlVideo, miniatura } from '../lib/util.js';

export async function GET() {
  const [n, g, v] = await Promise.all([todasNoticias(), todosGuias(), todosVideos()]);
  const itens = [
    ...n.slice(0, 15).map((x) => ({ chave: `n:${x.id}`, tipo: 'noticias', titulo: x.data.titulo, url: urlNoticia(x), imagem: x.data.imagem || null, data: x.data.data.toISOString() })),
    ...g.slice(0, 15).map((x) => ({ chave: `g:${x.id}`, tipo: 'guias', titulo: x.data.titulo, url: urlGuia(x), imagem: x.data.capa ? SITE.url + x.data.capa : null, data: x.data.publicado.toISOString() })),
    ...v.slice(0, 15).map((x) => ({ chave: `v:${x.data.videoId}`, tipo: 'videos', titulo: `${x.data.titulo} (${x.data.canal})`, url: urlVideo(x), imagem: miniatura(x.data.videoId), data: x.data.data.toISOString() })),
  ].sort((a, b) => b.data.localeCompare(a.data));
  return new Response(JSON.stringify({ gerado: new Date().toISOString(), itens }), { headers: { 'content-type': 'application/json; charset=utf-8' } });
}
