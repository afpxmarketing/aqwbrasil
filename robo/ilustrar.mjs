// =============================================================
//  Ilustrar o que já foi publicado (uma vez por arquivo).
//  - Guias: imagem principal da página da Wiki de fonte (classe, item,
//    mapa) depois da primeira seção, mais as imagens dos itens citados.
//  - Notícias de AQW: imagens da AQW Wiki dos itens/eventos citados.
//  - Notícias de AQ3D/Infinity: as outras imagens do post oficial que
//    ainda não estão na matéria, distribuídas entre as seções.
//  Tudo é baixado para public/assets/conteudo. Estado em robo/estado-ilustrar.json.
//  Uso: node robo/ilustrar.mjs [--limite=N]
// =============================================================

import fs from 'node:fs/promises';
import path from 'node:path';
import * as cheerio from 'cheerio';
import { SITE } from '../site.config.mjs';
import { imagensDaWiki, linksDaWiki, imagemDaEntidade, ilustrarPorEntidades, localizar } from './imagens.mjs';

const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const ARQ_ESTADO = path.join(RAIZ, 'robo/estado-ilustrar.json');
const UA = `${SITE.nome}-imagens/1.0 (+${SITE.url})`;
const LIMITE = Number((process.argv.find((a) => a.startsWith('--limite=')) || '').split('=')[1]) || 80;

async function baixar(url) {
  try { const r = await fetch(url, { headers: { 'user-agent': UA } }); return r.ok ? await r.text() : null; } catch { return null; }
}

function separar(txt) {
  const m = txt.match(/^---\n([\s\S]*?)\n---\n\n?([\s\S]*)$/);
  return m ? { fm: m[1], corpo: m[2] } : null;
}
const campo = (fm, nome) => { const m = fm.match(new RegExp(`^${nome}: (.*)$`, 'm')); try { return m ? JSON.parse(m[1]) : null; } catch { return null; } };

// Insere imagens depois do 1º parágrafo de seções diferentes (## ...).
function distribuir(corpo, imagens) {
  const blocos = corpo.split(/\n{2,}/);
  let img = 0;
  for (let i = 0; i < blocos.length && img < imagens.length; i++) {
    if (!blocos[i].startsWith('## ')) continue;
    const alvo = i + 1;
    if (!blocos[alvo] || /^(#|!\[|\||-|\*|\d)/.test(blocos[alvo].trim())) continue;
    if ((blocos[alvo + 1] || '').startsWith('![')) continue;
    blocos.splice(alvo + 1, 0, `![${imagens[img].alt}](${imagens[img].url})`);
    img++;
    i = alvo + 1;
  }
  return blocos.join('\n\n');
}

async function guia(arq, fm, corpo) {
  const fontes = (campo(fm, 'fontes') || []).filter((f) => /wikidot/.test(f.url)).slice(0, 3);
  const titulo = (campo(fm, 'titulo') || '').split(':')[0].trim();
  const extras = [];
  const links = [];
  for (const f of fontes) {
    const html = await baixar(f.url.replace(/^https:/, 'http:'));
    if (!html) continue;
    const principais = imagensDaWiki(html, f.url).filter((i) => !i.icone);
    // a capa já usa a 1ª imagem da 1ª fonte; aqui entram as próximas (ex.: versão feminina)
    const usar = fontes.indexOf(f) === 0 ? principais.slice(1, 2) : principais.slice(0, 1);
    usar.forEach((i) => extras.push({ url: i.url, alt: `${i.pagina || titulo}${/female/i.test(i.contexto) ? ' (versão feminina)' : ''} no jogo (imagem: AQW Wiki)` }));
    links.push(...linksDaWiki(html));
  }
  let novo = distribuir(corpo, extras);
  const citados = links.filter((l, i, a) => a.findIndex((x) => x.url === l.url) === i)
    .filter((l) => l.nome.length >= 4 && new RegExp(`\\b${l.nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(novo)).slice(0, 5);
  const entidades = [];
  for (const c of citados) { const img = await imagemDaEntidade(c.url); if (img) entidades.push({ nome: c.nome, imagem: img.url }); }
  novo = ilustrarPorEntidades(novo, entidades, 2);
  return novo;
}

async function noticia(arq, fm, corpo) {
  const jogo = campo(fm, 'jogo');
  const capa = campo(fm, 'imagem');
  if (jogo === 'aqw') {
    const negrito = [...corpo.matchAll(/\*\*([^*\n]{4,40})\*\*/g)].map((x) => x[1]);
    const nomes = [...new Set([...negrito, ...(campo(fm, 'tags') || [])])]
      .filter((n) => !/^(aqw|aqworlds|adventurequest|artix|evento|ac|acs|membership|frostval)$/i.test(n.trim())).slice(0, 6);
    const entidades = [];
    for (const n of nomes) {
      const img = await imagemDaEntidade(n.replace(/\s*\(.*\)$/, ''));
      if (img) entidades.push({ nome: n, imagem: img.url });
      if (entidades.length >= 3) break;
    }
    return ilustrarPorEntidades(corpo, entidades, 2);
  }
  const url = campo(fm, 'fonteUrl');
  const html = url && await baixar(url);
  if (!html) return corpo;
  const $ = cheerio.load(html);
  const raiz = $('article').first().length ? $('article').first() : $('main').first().length ? $('main').first() : $('body');
  const ja = new Set([capa, ...[...corpo.matchAll(/\]\(([^)\s]+)/g)].map((m) => m[1])]);
  const imgs = [];
  raiz.find('img').each((_, el) => {
    try {
      const u = new URL($(el).attr('src') || '', url); u.protocol = 'https:';
      const s = u.toString();
      if (/(icon|logo|avatar|header|offcanvas|divider|button|banner-side|kickstarter|instantfan)/i.test(s)) return;
      if (!/\.(png|jpe?g|webp|gif)(\?|$)/i.test(s) || ja.has(s) || imgs.some((i) => i.url === s)) return;
      imgs.push({ url: s, alt: ($(el).attr('alt') || 'Imagem do post oficial da Artix').slice(0, 120) });
    } catch {}
  });
  return distribuir(corpo, imgs.slice(0, 3));
}

async function main() {
  const estado = JSON.parse(await fs.readFile(ARQ_ESTADO, 'utf8').catch(() => '{}'));
  const alvos = [];
  for (const [pasta, tipo] of [['src/content/guias', 'guia'], ['src/content/noticias', 'noticia']]) {
    for (const f of await fs.readdir(path.join(RAIZ, pasta))) if (f.endsWith('.md') && !estado[`${tipo}/${f}`]) alvos.push({ arq: path.join(RAIZ, pasta, f), tipo, chave: `${tipo}/${f}` });
  }
  let feitos = 0;
  for (const a of alvos.slice(0, LIMITE)) {
    const txt = await fs.readFile(a.arq, 'utf8');
    const p = separar(txt);
    if (!p) continue;
    if (p.corpo.includes('/assets/conteudo/')) { estado[a.chave] = 'ja-ilustrado'; continue; }
    try {
      let corpo = a.tipo === 'guia' ? await guia(a.arq, p.fm, p.corpo) : await noticia(a.arq, p.fm, p.corpo);
      corpo = await localizar(corpo, path.basename(a.arq, '.md'));
      if (corpo.trim() !== p.corpo.trim()) {
        await fs.writeFile(a.arq, `---\n${p.fm}\n---\n\n${corpo.trim()}\n`);
        const n = (corpo.match(/!\[/g) || []).length;
        console.log(`   ✓ ${a.chave}: ${n} imagem(ns) no texto`);
        feitos++;
      } else console.log(`   – ${a.chave}: nada novo`);
      estado[a.chave] = new Date().toISOString();
    } catch (e) { console.log(`   ✗ ${a.chave}: ${e.message}`); }
  }
  await fs.writeFile(ARQ_ESTADO, JSON.stringify(estado, null, 2) + '\n');
  console.log(`Ilustrar: ${feitos} arquivo(s) com imagens novas.`);
}

main();
