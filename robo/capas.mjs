// =============================================================
//  Capas dos guias: usa a imagem oficial do assunto, como aparece
//  na AQW Wiki (ex.: o guia da classe Rogue usa a imagem da Rogue).
//  A imagem é baixada, recortada, convertida para WebP e guardada em
//  public/assets/guias/<slug>.webp. O guia ganha no frontmatter:
//    capa, capaFonte (página da Wiki) e capaTransparente.
//  Uso: node robo/capas.mjs            (todos os guias sem capa)
//       node robo/capas.mjs <slug>...  (só esses)
// =============================================================

import fs from 'node:fs/promises';
import path from 'node:path';
import * as cheerio from 'cheerio';
import sharp from 'sharp';
import { SITE } from '../site.config.mjs';

const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const PASTA_GUIAS = path.join(RAIZ, 'src/content/guias');
const PASTA_CAPAS = path.join(RAIZ, 'public/assets/guias');
const WIKI = 'http://aqwwiki.wikidot.com';
const UA = `${SITE.nome}-capas/1.0 (+${SITE.url})`;
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

async function baixar(url, binario = false) {
  for (let t = 0; t < 3; t++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': UA } });
      if (r.ok) return binario ? Buffer.from(await r.arrayBuffer()) : await r.text();
      if (r.status === 404) return null;
    } catch {}
    await pausa(1200 * (t + 1));
  }
  return null;
}

// Imagens que não servem de capa: ícones de tag, ícones de skill, avatares.
const IGNORAR = /image-tags|classes-skills|\/common--|avatar|icon|\.gif(\?|$)|local--resized|thumb/i;

function candidatas(html) {
  const $ = cheerio.load(html);
  const lista = [];
  $('#page-content img').each((_, el) => {
    let src = $(el).attr('src') || '';
    if (src.startsWith('//')) src = 'https:' + src;
    if (!/^https?:/.test(src) || IGNORAR.test(src)) return;
    lista.push(src);
  });
  // imgur (onde a Wiki guarda as imagens de itens e classes) primeiro
  return [...new Set(lista)].sort((a, b) => /imgur/.test(b) - /imgur/.test(a));
}

// Se a página é de desambiguação, segue o primeiro link da versão "class".
async function paginaFinal(url) {
  const html = await baixar(url);
  if (!html) return null;
  if (candidatas(html).length) return { url, html };
  const $ = cheerio.load(html);
  const alvo = $('#page-content a[href]').map((_, a) => $(a).attr('href')).get()
    .map((h) => (h.startsWith('/') ? WIKI + h : h))
    .find((h) => h.startsWith(WIKI) && /class/i.test(h) && !/\/classes$/i.test(h) && h !== url);
  if (!alvo) return { url, html };
  const h2 = await baixar(alvo);
  return h2 ? { url: alvo, html: h2 } : { url, html };
}

async function gerarCapa(slug, fontes) {
  const wiki = fontes.map((f) => f.url).filter((u) => /wikidot\.com/.test(u));
  for (const u of wiki.slice(0, 3)) {
    const pag = await paginaFinal(u.replace(/^https:/, 'http:'));
    await pausa(300);
    if (!pag) continue;
    for (const img of candidatas(pag.html).slice(0, 3)) {
      const buf = await baixar(img, true);
      if (!buf || buf.length < 2000) continue;
      try {
        const meta = await sharp(buf).metadata();
        if ((meta.width || 0) < 120 || (meta.height || 0) < 120) continue; // pequena demais
        const trans = !!meta.hasAlpha && (await sharp(buf).stats()).channels[3]?.min < 250;
        const saida = path.join(PASTA_CAPAS, `${slug}.webp`);
        await fs.mkdir(PASTA_CAPAS, { recursive: true });
        await sharp(buf)
          .trim({ threshold: 12 })
          .resize({ height: 720, width: 900, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 86, alphaQuality: 90 })
          .toFile(saida);
        return { capa: `/assets/guias/${slug}.webp`, capaFonte: pag.url, capaTransparente: trans };
      } catch (e) { console.log(`   (imagem inválida ${img}: ${e.message})`); }
    }
  }
  return null;
}

// Lê e reescreve só as linhas de capa no frontmatter (o resto fica intacto).
function lerFrontmatter(txt) {
  const m = txt.match(/^---\n([\s\S]*?)\n---\n/);
  return m ? m[1] : '';
}

function campoJson(fm, nome) {
  const m = fm.match(new RegExp(`^${nome}: (.*)$`, 'm'));
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch { return null; }
}

export async function capaDoGuia(arquivo, { forcar = false } = {}) {
  const txt = await fs.readFile(arquivo, 'utf8');
  const fm = lerFrontmatter(txt);
  if (!fm || (/^capa: /m.test(fm) && !forcar)) return false;
  const fontes = campoJson(fm, 'fontes') || [];
  const slug = path.basename(arquivo, '.md');
  const r = await gerarCapa(slug, fontes);
  if (!r) { console.log(`   sem imagem na Wiki: ${slug}`); return false; }
  const limpo = fm.replace(/^capa(Fonte|Transparente)?: .*\n?/gm, '').replace(/\n$/, '');
  const novoFm = `${limpo}\ncapa: ${JSON.stringify(r.capa)}\ncapaFonte: ${JSON.stringify(r.capaFonte)}\ncapaTransparente: ${r.capaTransparente}`;
  await fs.writeFile(arquivo, txt.replace(fm, novoFm));
  console.log(`   capa: ${slug} ← ${r.capaFonte}${r.capaTransparente ? ' (fundo transparente)' : ''}`);
  return true;
}

async function main() {
  const pedidos = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const forcar = process.argv.includes('--forcar');
  const arquivos = (await fs.readdir(PASTA_GUIAS)).filter((f) => f.endsWith('.md'))
    .filter((f) => !pedidos.length || pedidos.includes(f.replace(/\.md$/, '')));
  let n = 0;
  for (const f of arquivos) {
    try { if (await capaDoGuia(path.join(PASTA_GUIAS, f), { forcar })) n++; }
    catch (e) { console.log(`   ✗ ${f}: ${e.message}`); }
  }
  console.log(`Capas: ${n} nova(s).`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
