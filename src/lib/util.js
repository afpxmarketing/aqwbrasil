import { getCollection } from 'astro:content';

export async function todasNoticias() {
  const lista = (await getCollection('noticias')).filter((n) => !n.data.oculto);
  return lista.sort((a, b) => b.data.data - a.data.data);
}

const fmtData = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' });
const fmtCurta = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', timeZone: 'America/Sao_Paulo' });
const fmtHora = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

export const dataLonga = (d) => fmtData.format(d);
export const dataCurta = (d) => fmtCurta.format(d).replace('.', '');
export const hora = (d) => fmtHora.format(d);

export const urlNoticia = (n) => `/noticias/${n.id}/`;

export function minutosLeitura(texto = '') {
  return Math.max(1, Math.round(texto.split(/\s+/).length / 220));
}

export async function todosVideos() {
  const lista = await getCollection('videos');
  return lista.sort((a, b) => b.data.data - a.data.data);
}

export async function todosGuias() {
  const lista = (await getCollection('guias')).filter((g) => !g.data.oculto);
  return lista.sort((a, b) => b.data.atualizado - a.data.atualizado);
}

export const urlVideo = (v) => `/videos/${v.data.videoId}/`;
export const urlGuia = (g) => `/guias/${g.id}/`;
export const miniatura = (id, q = 'hqdefault') => `https://i.ytimg.com/vi/${id}/${q}.jpg`;
