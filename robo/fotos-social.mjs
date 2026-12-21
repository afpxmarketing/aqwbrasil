// Fotos extras para os carrosséis: o post oficial costuma ter bem mais imagens
// do que as 3 que entram na matéria. Este módulo baixa todas as imagens do
// corpo do post oficial e, no AQW, a imagem da AQW Wiki dos itens/classes
// citados nas tags. Salva em public/assets/conteudo/social/ e lista em
// src/data/social/fotos/<slug>.json, de onde o build monta os slides.
// Não usa a API da Anthropic: roda mesmo sem crédito.
import fs from 'node:fs/promises';
import path from 'node:path';
import * as cheerio from 'cheerio';
import sharp from 'sharp';
import { JSDOM, VirtualConsole } from 'jsdom';
import { Readability } from '@mozilla/readability';
import { SITE } from '../site.config.mjs';
import { imagemDaEntidade } from './imagens.mjs';

const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const PASTA_IMG = path.join(RAIZ, 'public/assets/conteudo/social');
const PASTA_LISTA = path.join(RAIZ, 'src/data/social/fotos');
const UA = `Mozilla/5.0 (compatible; ${SITE.nome.replace(/\W+/g, '')}Bot/1.0; +${SITE.url})`;
const MAX_FONTE = 8;
const MAX_WIKI = 6;
const RUIDO = /(icon|logo|avatar|header|offcanvas|divider|button|banner-side|kickstarter|instantfan|emoji|sprite|badge-|social|share|discord|twitter|facebook|youtube|patreon|steam)/i;
// Tags genéricas que não são item/classe (não adianta procurar na Wiki).
const GENERICAS = /^(aqw|aq3d|aqworlds|aqw infinity|aqworlds infinity|infinity|adventurequest|frostval|evento|eventos|rares|launcher|artix|membros?|android|pc|update|atualização|novidades?)( \d{4})?$/i;

async function baixar(url, binario = false) {
  for (let t = 0; t < 2; t++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'en' }, redirect: 'follow', signal: AbortSignal.timeout(20000) });
      if (r.ok) return binario ? Buffer.from(await r.arrayBuffer()) : await r.text();
      if (r.status === 404) return null;
    } catch {}
    await new Promise((r) => setTimeout(r, 800));
  }
  return null;
}

// Todas as imagens do corpo do post oficial, na ordem em que aparecem.
async function imagensDaFonte(url) {
  const html = await baixar(url);
  if (!html) return [];
  const dom = new JSDOM(html, { url, virtualConsole: new VirtualConsole() });
  const artigo = new Readability(dom.window.document).parse();
  const $ = cheerio.load(artigo?.content || html);
  const lista = [];
  $('img').each((_, el) => {
    const e = $(el);
    const src = e.attr('data-src') || e.attr('src') || (e.attr('srcset') || '').split(/\s+/)[0];
    if (!src) return;
    try {
      const u = new URL(src, url);
      u.protocol = 'https:';
      const s = u.toString();
      if (RUIDO.test(s) || !/\.(png|jpe?g|webp)(\?|$)/i.test(s)) return;
      const w = parseInt(e.attr('width') || '0', 10);
      if (w && w < 300) return;
      if (!lista.some((x) => x.url === s)) lista.push({ url: s, legenda: (e.attr('alt') || '').trim().slice(0, 120) });
    } catch {}
  });
  return lista;
}

// Hash de 8x8 (média): detecta a mesma arte em tamanhos/formatos diferentes.
export async function assinatura(buf) {
  const px = await sharp(buf).flatten({ background: '#000' }).resize(8, 8, { fit: 'fill' }).greyscale().raw().toBuffer();
  const media = px.reduce((a, b) => a + b, 0) / px.length;
  return [...px].map((v) => (v > media ? '1' : '0')).join('');
}
export const distancia = (a, b) => [...a].reduce((n, c, i) => n + (c !== b[i] ? 1 : 0), 0);

async function salvar(buf, nome) {
  const meta = await sharp(buf).metadata();
  if ((meta.width || 0) < 300 || (meta.height || 0) < 160) return null; // miniatura: não serve para slide
  const arq = path.join(PASTA_IMG, `${nome}.webp`);
  await sharp(buf).resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toFile(arq);
  return `/assets/conteudo/social/${nome}.webp`;
}

// jaTem: buffers das imagens que a matéria já usa (capa + corpo), para não repetir.
export async function coletarFotos(slug, dados, jaTem = [], corpo = '') {
  await fs.mkdir(PASTA_IMG, { recursive: true });
  await fs.mkdir(PASTA_LISTA, { recursive: true });
  const vistas = [];
  for (const b of jaTem) { try { vistas.push(await assinatura(b)); } catch {} }
  const repetida = (sig) => vistas.some((v) => distancia(v, sig) <= 6);

  const fotos = [];
  let k = 0;
  const tentar = async (url, origem, legenda) => {
    const buf = await baixar(url, true);
    if (!buf || buf.length < 2000) return;
    try {
      const sig = await assinatura(buf);
      if (repetida(sig)) return;
      const src = await salvar(buf, `${slug}-s${k + 1}`);
      if (!src) return;
      k++;
      vistas.push(sig);
      fotos.push({ src, origem, legenda, fonte: url });
    } catch {}
  };

  if (dados.fonteUrl) {
    for (const i of (await imagensDaFonte(dados.fonteUrl)).slice(0, MAX_FONTE * 2)) {
      if (fotos.length >= MAX_FONTE) break;
      await tentar(i.url, 'oficial', i.legenda);
    }
  }
  if (dados.jogo === 'aqw') {
    let w = 0;
    // Itens, classes e mapas citados: tags + termos em negrito da matéria.
    const negrito = [...corpo.matchAll(/\*\*([^*\n]{4,40})\*\*/g)].map((x) => x[1].replace(/\s*\(.*\)$/, ''));
    const nomes = [...new Set([...(dados.tags || []), ...negrito].map((t) => t.trim()))].filter((t) => !/^\/|^\d|ACs?$|[.:!?]$/.test(t)).slice(0, 14);
    for (const tag of nomes) {
      if (w >= MAX_WIKI || GENERICAS.test(tag.trim())) continue;
      const e = await imagemDaEntidade(tag).catch(() => null);
      if (!e) continue;
      const antes = fotos.length;
      await tentar(e.url, 'wiki', `${e.pagina} (imagem: AQW Wiki)`);
      if (fotos.length > antes) w++;
    }
  }
  await fs.writeFile(path.join(PASTA_LISTA, `${slug}.json`), JSON.stringify({ coletadoEm: new Date().toISOString(), fotos }, null, 2) + '\n');
  return fotos;
}
