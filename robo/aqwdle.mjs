// =============================================================
//  AQWdle — base de classes para o jogo diário
//  Lê a lista de classes da AQW Wiki (CC BY-SA 3.0) e cada página
//  de classe, e salva public/dados/aqwdle.json com as dicas.
//  A ordem das classes nunca muda: classes novas entram no fim,
//  assim a resposta de cada dia continua a mesma.
//  Uso: node robo/aqwdle.mjs [--teste] [--limite=N]
// =============================================================

import fs from 'node:fs/promises';
import path from 'node:path';
import * as cheerio from 'cheerio';
import { SITE } from '../site.config.mjs';

const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const ARQ = path.join(RAIZ, 'public/dados/aqwdle.json');
const WIKI = 'http://aqwwiki.wikidot.com';
const UA = `${SITE.nome}-aqwdle/1.0 (+${SITE.url})`;
const TESTE = process.argv.includes('--teste');
const LIMITE = Number((process.argv.find((a) => a.startsWith('--limite=')) || '').split('=')[1]) || 600;
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

async function baixar(url) {
  for (let t = 0; t < 3; t++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': UA } });
      if (r.ok) return await r.text();
      if (r.status === 404) return null;
    } catch {}
    await pausa(1500 * (t + 1));
  }
  return null;
}

// Linhas de texto do conteúdo da página, para ler "Rótulo: valor".
function linhasDe($, el) {
  const c = el.clone();
  c.find('script, style, .footnotes-footer').remove();
  c.find('br, p, div, li, h1, h2, h3, h4, tr, table').each((_, e) => { $(e).append('\n'); });
  return c.text().split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

function campo(linhas, rotulo) {
  const re = new RegExp(`^${rotulo}:?\\s*(.*)$`, 'i');
  for (let i = 0; i < linhas.length; i++) {
    const m = linhas[i].match(re);
    if (!m) continue;
    let v = m[1].trim();
    if (!v && linhas[i + 1] && !/^[A-Z][\w ]{1,20}:/.test(linhas[i + 1])) v = linhas[i + 1];
    return v || null;
  }
  return null;
}

async function listaDeClasses() {
  const html = await baixar(`${WIKI}/classes`);
  if (!html) throw new Error('não consegui abrir a lista de classes da Wiki');
  const $ = cheerio.load(html);
  const vistos = new Map();
  $('#page-content a[href]').each((_, a) => {
    const href = $(a).attr('href') || '';
    const nome = $(a).text().replace(/\s+/g, ' ').trim();
    if (!/^\/[a-z0-9-]+$/i.test(href) || !nome || nome.length > 40) return;
    if (/^(classes|class|rank|ranks|enhancements?|faq|skills?)$/i.test(href.slice(1))) return;
    if (!vistos.has(href)) vistos.set(href, nome);
  });
  return [...vistos].map(([href, nome]) => ({ slug: href.slice(1), nome }));
}

async function lerClasse({ slug, nome }) {
  const html = await baixar(`${WIKI}/${slug}`);
  if (!html) return null;
  const $ = cheerio.load(html);
  const titulo = $('#page-title').text().trim() || nome;
  const conteudo = $('#page-content');
  const linhas = linhasDe($, conteudo);
  const texto = linhas.join(' ');
  // Só páginas de classe de verdade (têm a tabela de ranks/skills).
  if (!/rank\s*1|skills|auto attack/i.test(texto)) return null;
  const local = campo(linhas, 'Locations?');
  const preco = campo(linhas, 'Price');
  const raridade = campo(linhas, 'Rarity');
  const descricao = campo(linhas, 'Description');
  const img = conteudo.find('img').map((_, i) => $(i).attr('src')).get()
    .find((s) => s && !/wikidot\.com\/common|image-tags|local--resized|avatar|icon|\.gif$/i.test(s)) || null;
  const tags = [];
  if (/member/i.test(texto.slice(0, 600)) || /membership/i.test(preco || '')) tags.push('Member');
  if (/\bAC\b|adventure coins/i.test(preco || '')) tags.push('AC');
  if (/\bgold\b/i.test(preco || '')) tags.push('Gold');
  if (/legend/i.test(texto.slice(0, 400))) tags.push('Legend');
  if (/rare/i.test(raridade || '')) tags.push('Rare');
  if (!descricao && !local) return null;
  if (/test|trial|preview|\(ioda\)/i.test(titulo)) return null;
  return {
    nome: limparNome(titulo),
    slug,
    local: local?.slice(0, 160) || null,
    preco: preco?.slice(0, 80) || null,
    raridade: raridade?.slice(0, 40) || null,
    descricao: descricao?.replace(/\[[^\]]*\]\s*/g, '').replace(/Recommended enhancements?:[^.]*\.?\s*/gi, '').trim().slice(0, 400) || null,
    tags: [...new Set(tags)],
    imagem: img ? (img.startsWith('//') ? 'https:' + img : img) : null,
  };
}

async function main() {
  const atual = JSON.parse(await fs.readFile(ARQ, 'utf8').catch(() => 'null')) || { classes: [] };
  const conhecidas = new Map(atual.classes.map((c) => [c.slug, c]));
  const lista = (await listaDeClasses()).slice(0, LIMITE);
  console.log(`${lista.length} links na lista de classes da Wiki`);
  const novas = [];
  const atualizadas = new Map();
  for (const item of lista) {
    const c = await lerClasse(item);
    await pausa(400);
    if (!c) continue;
    if ([...atualizadas.values(), ...novas].some((x) => x.nome.toLowerCase() === c.nome.toLowerCase() && x.slug !== c.slug)) continue;
    if (conhecidas.has(c.slug)) atualizadas.set(c.slug, c); else novas.push(c);
    if (TESTE && atualizadas.size + novas.length <= 3) console.log(JSON.stringify(c));
  }
  // Mantém a ordem antiga; classes novas vão para o fim em ordem embaralhada fixa.
  const classes = atual.classes.map((c) => atualizadas.get(c.slug) || c);
  novas.sort((a, b) => hash(a.slug) - hash(b.slug)).forEach((c) => classes.push(c));
  console.log(`AQWdle: ${classes.length} classes (${novas.length} novas)`);
  if (TESTE || classes.length < 30) { if (classes.length < 30) console.log('poucas classes lidas; arquivo mantido'); return; }
  await fs.mkdir(path.dirname(ARQ), { recursive: true });
  await fs.writeFile(ARQ, JSON.stringify({ fonte: `${WIKI}/classes`, licenca: 'CC BY-SA 3.0', atualizado: new Date().toISOString(), classes }) + '\n');
}

function limparNome(n) {
  let antes;
  do { antes = n; n = n.replace(/\s*\((class|merge|0 ac|legend|non-legend|ac|ioda)\)\s*$/i, ''); } while (n !== antes);
  return n.trim();
}

function hash(s) { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

main().catch((e) => { console.error(`✗ AQWdle: ${e.message}`); process.exitCode = 1; });
