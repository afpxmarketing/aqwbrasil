// =============================================================
//  ROBÔ DE NOTÍCIAS
//  1. Lê as páginas de notícias oficiais (aq.com, aq3d.com, aq2d.com)
//  2. Descobre posts que ainda não publicamos
//  3. Extrai texto, data e imagens de cada post novo
//  4. Pede à IA uma matéria original em português (reescrever.mjs)
//  5. Salva em src/content/noticias/ — o site se atualiza no próximo build
//
//  Uso:  node robo/coletar.mjs           (roda de verdade)
//        node robo/coletar.mjs --teste   (só mostra o que encontraria)
// =============================================================

import fs from 'node:fs/promises';
import path from 'node:path';
import * as cheerio from 'cheerio';
import { imagemDaEntidade, ilustrarPorEntidades, localizar } from './imagens.mjs';
import { JSDOM, VirtualConsole } from 'jsdom';
import { Readability } from '@mozilla/readability';
import { FONTES } from './fontes.mjs';
import { reescrever } from './reescrever.mjs';
import { SITE } from '../site.config.mjs';

const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const ARQ_ESTADO = path.join(RAIZ, 'robo/estado.json');
const ARQ_NOVAS = path.join(RAIZ, 'robo/novas.json');
const PASTA_NOTICIAS = path.join(RAIZ, 'src/content/noticias');

const TESTE = process.argv.includes('--teste');
const MAX_POR_RODADA = Number(process.env.MAX_POR_RODADA || 6);
// Na primeira vez que uma fonte é lida, publica só os N posts mais recentes
// (o resto é marcado como "já visto" para não inundar o portal).
const BACKFILL = Number(process.env.BACKFILL || 3);
const MAX_TENTATIVAS = 3;
const MAX_IDADE_DIAS = Number(process.env.MAX_IDADE_DIAS || 10);
const UA = `Mozilla/5.0 (compatible; ${SITE.nome.replace(/\W+/g, '')}Bot/1.0; +${SITE.url})`;

async function main() {
  if (!TESTE && !process.env.ANTHROPIC_API_KEY) {
    console.log('ANTHROPIC_API_KEY não configurada: nada será publicado nem marcado como visto. Cadastre o segredo no GitHub.');
    if (process.env.GITHUB_OUTPUT) await fs.appendFile(process.env.GITHUB_OUTPUT, 'novas=0\n');
    return;
  }
  const estado = await lerJson(ARQ_ESTADO, { fontes: {}, vistos: {}, falhas: {} });
  const fila = [];

  for (const fonte of FONTES) {
    let links;
    try {
      links = await listarPosts(fonte);
    } catch (e) {
      console.error(`✗ ${fonte.id}: não consegui ler a listagem (${e.message})`);
      continue;
    }
    console.log(`• ${fonte.id}: ${links.length} posts na listagem`);

    const primeiraVez = !estado.fontes[fonte.id];
    const novos = links.filter((u) => !estado.vistos[u]);
    if (primeiraVez && !TESTE) {
      novos.slice(BACKFILL).forEach((u) => (estado.vistos[u] = 'ignorado-backfill'));
      estado.fontes[fonte.id] = new Date().toISOString();
      fila.push(...novos.slice(0, BACKFILL).map((url) => ({ url, fonte })));
    } else {
      fila.push(...novos.map((url) => ({ url, fonte })));
    }
  }

  // Mais antigos primeiro, para a ordem de publicação seguir a oficial.
  fila.reverse();
  const lote = fila.slice(0, MAX_POR_RODADA);
  console.log(`\n${fila.length} post(s) novo(s); processando ${lote.length} nesta rodada.\n`);

  const publicadas = [];
  for (const { url, fonte } of lote) {
    try {
      const post = await extrairPost(url, fonte);
      if (TESTE) {
        console.log(`— ${post.titulo} | ${post.dataOriginal} | ${post.imagens.length} img | ${post.texto.length} chars`);
        continue;
      }
      if (post.texto.length < 150) throw new Error('texto curto demais, provavelmente não é uma notícia');
      const idadeDias = (Date.now() - new Date(post.dataOriginal).getTime()) / 86400000;
      if (idadeDias > MAX_IDADE_DIAS) {
        estado.vistos[url] = 'antigo';
        console.log(`– pulado (post de ${Math.round(idadeDias)} dias atrás): ${post.titulo}`);
        continue;
      }
      const materia = await reescrever(post);
      const arquivo = await salvar(post, materia);
      estado.vistos[url] = new Date().toISOString();
      delete estado.falhas[url];
      publicadas.push(arquivo);
      console.log(`✓ publicada: ${materia.titulo}`);
    } catch (e) {
      const n = (estado.falhas[url] || 0) + 1;
      estado.falhas[url] = n;
      console.error(`✗ ${url} (tentativa ${n}): ${e.message}`);
      if (n >= MAX_TENTATIVAS) {
        estado.vistos[url] = 'desistiu';
        delete estado.falhas[url];
      }
    }
  }

  if (!TESTE) {
    await fs.writeFile(ARQ_ESTADO, JSON.stringify(estado, null, 2) + '\n');
    await fs.writeFile(ARQ_NOVAS, JSON.stringify(publicadas, null, 2) + '\n');
  }
  if (process.env.GITHUB_OUTPUT) {
    await fs.appendFile(process.env.GITHUB_OUTPUT, `novas=${publicadas.length}\n`);
  }
  console.log(`\nFim: ${publicadas.length} matéria(s) nova(s).`);
}

// ---------- coleta ----------

async function baixar(url) {
  const r = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'en' }, redirect: 'follow' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

async function listarPosts(fonte) {
  const html = await baixar(fonte.listagem);
  const $ = cheerio.load(html);
  const vistos = new Set();
  const links = [];
  $('a[href]').each((_, el) => {
    let u;
    try {
      u = new URL($(el).attr('href'), fonte.listagem);
    } catch {
      return;
    }
    u.hash = '';
    u.search = '';
    u.protocol = 'https:';
    const s = u.toString();
    if (fonte.padrao.test(s) && !vistos.has(normalizar(s))) {
      vistos.add(normalizar(s));
      links.push(s);
    }
  });
  return links;
}

const normalizar = (u) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').toLowerCase();

async function extrairPost(url, fonte) {
  const html = await baixar(url);
  const $ = cheerio.load(html);
  const meta = (n) =>
    $(`meta[property="${n}"]`).attr('content') || $(`meta[name="${n}"]`).attr('content') || '';

  const vc = new VirtualConsole(); // silencia erros de CSS/JS do site oficial
  const dom = new JSDOM(html, { url, virtualConsole: vc });
  const artigo = new Readability(dom.window.document).parse() || {};

  const titulo = (meta('og:title') || artigo.title || $('h1').first().text() || '')
    .replace(/\s+on Adventure Quest 2D$/i, '')
    .replace(/\s*[|–-]\s*(AdventureQuest.*|AQ3D|AQWorlds|Artix.*)$/i, '')
    .trim();

  const texto = (artigo.textContent || $('body').text()).replace(/\s+\n/g, '\n').replace(/[ \t]{2,}/g, ' ').trim();

  const dataOriginal =
    lerData(meta('article:published_time')) || lerData(texto.slice(0, 3000)) || new Date();

  // Imagens: a principal (og:image) + as do corpo, sem ícones/cabeçalhos/avatares.
  const imgs = [];
  const add = (src) => {
    if (!src) return;
    try {
      const u = new URL(src, url);
      u.protocol = 'https:';
      const s = u.toString();
      if (/(icon|logo|avatar|header|offcanvas|divider|button|banner-side|kickstarter|instantfan)/i.test(s)) return;
      if (!/\.(png|jpe?g|webp|gif)(\?|$)/i.test(s)) return;
      if (!imgs.includes(s)) imgs.push(s);
    } catch {}
  };
  add(meta('og:image'));
  // Texto com marcadores [IMAGEM n] onde cada imagem aparecia, para a IA saber o que ela ilustra.
  let textoMarcado = '';
  if (artigo.content) {
    const $c = cheerio.load(artigo.content);
    $c('img').each((_, el) => {
      const e = $c(el);
      add(e.attr('data-src') || e.attr('src'));
      let s = '';
      try { const u = new URL(e.attr('data-src') || e.attr('src') || '', url); u.protocol = 'https:'; s = u.toString(); } catch {}
      const n = imgs.indexOf(s);
      e.replaceWith(n >= 0 ? `\n[IMAGEM ${n + 1}${e.attr('alt') ? `: ${e.attr('alt')}` : ''}]\n` : '');
    });
    $c('p, li, h1, h2, h3, h4, br, div').each((_, el) => { $c(el).append('\n'); });
    textoMarcado = $c.root().text().replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/[ \t]{2,}/g, ' ').trim();
  }

  return {
    url,
    jogo: fonte.jogo,
    titulo,
    autor: lerAutor(texto),
    dataOriginal: dataOriginal.toISOString(),
    imagens: imgs.slice(0, 16),
    texto: textoMarcado.length > texto.length * 0.6 ? textoMarcado : texto,
  };
}

const MESES = ['january','february','march','april','may','june','july','august','september','october','november','december'];

function lerData(s) {
  if (!s) return null;
  const iso = Date.parse(s);
  if (/^\d{4}-\d{2}-\d{2}/.test(s) && !isNaN(iso)) return new Date(iso);
  let m = s.match(new RegExp(`(${MESES.join('|')})\\s+(\\d{1,2}),?\\s+(\\d{4})`, 'i'));
  if (m) return new Date(Date.UTC(+m[3], MESES.indexOf(m[1].toLowerCase()), +m[2], 15));
  m = s.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  if (m) return new Date(Date.UTC(+m[3], +m[1] - 1, +m[2], 15));
  return null;
}

function lerAutor(texto) {
  const m = texto.match(/(?:posted by|by)\s+([A-Z][\w.-]+)/) || texto.match(/\n\s*([A-Z][\w.-]+)\s+and the [\w\s]+Team/);
  return m ? m[1] : undefined;
}

// ---------- gravação ----------

// Imagens no meio da matéria: para AQW, procura na AQW Wiki os itens, classes e
// eventos citados (tags e termos em negrito) e põe a imagem perto da menção.
// Depois baixa todas as imagens do corpo para o próprio site.
async function ilustrarNoticia(m, post, slug) {
  try {
    let corpo = m.corpo;
    if (post.jogo === 'aqw') {
      const negrito = [...corpo.matchAll(/\*\*([^*\n]{4,40})\*\*/g)].map((x) => x[1]);
      const nomes = [...new Set([...negrito, ...(m.tags || [])])]
        .filter((n) => !/^(aqw|aqworlds|adventurequest|artix|evento|ac|acs|membership|frostval)$/i.test(n.trim()))
        .slice(0, 10);
      const entidades = [];
      for (const n of nomes) {
        const img = await imagemDaEntidade(n.replace(/\s*\(.*\)$/, ''));
        if (img) entidades.push({ nome: n, imagem: img.url });
        if (entidades.length >= 6) break;
      }
      corpo = ilustrarPorEntidades(corpo, entidades, 4);
    }
    return await localizar(corpo, slug);
  } catch (e) { console.log(`   (imagens: ${e.message})`); return m.corpo; }
}

async function salvar(post, m) {
  const slug = m.slug.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
  const dia = new Date().toISOString().slice(0, 10);
  let nome = `${dia}-${slug}.md`;
  try { await fs.access(path.join(PASTA_NOTICIAS, nome)); nome = `${dia}-${slug}-${Date.now() % 10000}.md`; } catch {}

  const fm = {
    titulo: m.titulo,
    descricao: m.descricao,
    data: new Date().toISOString(),
    dataOriginal: post.dataOriginal,
    jogo: post.jogo,
    fonteUrl: post.url,
    fonteTitulo: post.titulo,
    ...(post.autor && { fonteAutor: post.autor }),
    ...(post.imagens[0] && { imagem: post.imagens[0], imagemAlt: m.imagemAlt || m.titulo }),
    tags: m.tags.slice(0, 6),
    faq: m.faq.slice(0, 3),
  };
  // JSON é YAML válido: evita qualquer problema com aspas e dois-pontos.
  if (post.imagens[0]) {
    const capa = post.imagens[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    m.corpo = m.corpo.replace(new RegExp(`\\n?!\\[[^\\]]*\\]\\(${capa}\\)\\n?`, 'g'), '\n');
  }
  m.corpo = m.corpo.replace(/\n{3,}/g, '\n\n');
  m.corpo = await ilustrarNoticia(m, post, nome.replace(/\.md$/, ''));
  const yaml = Object.entries(fm).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join('\n');
  await fs.mkdir(PASTA_NOTICIAS, { recursive: true });
  await fs.writeFile(path.join(PASTA_NOTICIAS, nome), `---\n${yaml}\n---\n\n${m.corpo.trim()}\n`);
  return `/noticias/${nome.replace(/\.md$/, '')}/`;
}

async function lerJson(arq, padrao) {
  try { return JSON.parse(await fs.readFile(arq, 'utf8')); } catch { return padrao; }
}

main().catch((e) => { console.error(e); process.exit(1); });
