// =============================================================
//  FICHA DO LDONATOR
//  Lê a character page pública (account.aq.com/CharPage?id=...) e as
//  badges dela, e salva em src/data/charpage.json. Só grava quando algo
//  mudou (nível, classe, equipamento, guild, badges), para não gerar
//  publicações à toa.   Uso: node robo/charpage.mjs [--teste]
// =============================================================

import fs from 'node:fs/promises';
import path from 'node:path';
import * as cheerio from 'cheerio';
import { AUTOR, SITE } from '../site.config.mjs';

const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const ARQ = path.join(RAIZ, 'src/data/charpage.json');
const BASE = 'https://account.aq.com';
const TESTE = process.argv.includes('--teste');
const UA = `${SITE.nome}-ficha/1.0 (+${SITE.url})`;
const CAMPOS = ['Class', 'Faction', 'Guild', 'Weapon', 'Armor', 'Helm', 'Cape', 'Pet', 'Misc'];

async function main() {
  const atual = await lerJson(ARQ, null);
  const url = `${BASE}/CharPage?id=${encodeURIComponent(AUTOR.charpage)}`;
  const r = await fetch(url, { headers: { 'user-agent': UA } });
  if (!r.ok) throw new Error(`character page respondeu HTTP ${r.status}`);
  const html = await r.text();
  const $ = cheerio.load(html);

  // Texto da página com quebras de linha, para ler "Rótulo: valor".
  const corpo = $('body').clone();
  corpo.find('script, style, nav, footer').remove();
  corpo.find('br, p, div, li, h1, h2, h3, h4, label, tr').each((_, el) => { $(el).append('\n'); });
  const linhas = corpo.text().split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);

  const nome = $('h1').first().text().trim() || linhas[0];
  const nivel = Number((linhas.join(' ').match(/Level:?\s*(\d{1,3})/i) || [])[1]) || null;
  const ficha = {};
  for (const campo of CAMPOS) {
    const i = linhas.findIndex((l) => new RegExp(`^${campo}:?(\\s|$)`, 'i').test(l));
    if (i < 0) continue;
    let valor = linhas[i].replace(new RegExp(`^${campo}:?\\s*`, 'i'), '').trim();
    if (!valor && linhas[i + 1] && !CAMPOS.some((c) => new RegExp(`^${c}:`, 'i').test(linhas[i + 1]))) valor = linhas[i + 1];
    if (valor) ficha[campo.toLowerCase()] = valor;
  }
  // Link da Wiki de cada item, quando a página traz.
  const links = {};
  $('a[href*="aqwwiki.wikidot.com"]').each((_, a) => { links[$(a).text().trim()] = $(a).attr('href'); });

  if (!nome || !nivel || !ficha.class) throw new Error(`não consegui ler a ficha (nome=${nome}, nível=${nivel}, classe=${ficha.class})`);

  // Badges: a página carrega por JavaScript a partir do ccid.
  let badges = atual?.badges || [];
  const ccid = (html.match(/ccid\s*[=:]\s*['"]?(\d+)/i) || [])[1];
  if (ccid) {
    try {
      const rb = await fetch(`${BASE}/CharPage/Badges?ccid=${ccid}`, { headers: { 'user-agent': UA, accept: 'application/json' } });
      if (rb.ok) {
        const lista = await rb.json();
        badges = (Array.isArray(lista) ? lista : []).map((b) => ({
          titulo: b.sTitle || b.title || '',
          categoria: b.sCategory || b.category || 'Outras',
          descricao: (b.sDesc || b.description || '').replace(/<[^>]+>/g, '').trim(),
        })).filter((b) => b.titulo);
      } else console.log(`(badges: HTTP ${rb.status}, mantendo as anteriores)`);
    } catch (e) { console.log(`(badges: ${e.message}, mantendo as anteriores)`); }
  } else console.log('(ccid não encontrado na página; badges mantidas)');

  const novo = {
    nome, nivel, ...ficha,
    links: Object.fromEntries(Object.values(ficha).filter((v) => links[v]).map((v) => [v, links[v]])),
    badges,
    url,
  };
  const igual = atual && JSON.stringify({ ...atual, atualizado: undefined }) === JSON.stringify({ ...novo, atualizado: undefined });
  console.log(`Ficha: ${nome}, nível ${nivel}, ${ficha.class}, ${badges.length} badges${igual ? ' (sem mudanças)' : ' (MUDOU)'}`);
  if (!igual && !TESTE) {
    await fs.mkdir(path.dirname(ARQ), { recursive: true });
    await fs.writeFile(ARQ, JSON.stringify({ ...novo, atualizado: new Date().toISOString() }, null, 2) + '\n');
  }
  if (process.env.GITHUB_OUTPUT) await fs.appendFile(process.env.GITHUB_OUTPUT, `ficha=${igual || TESTE ? 0 : 1}\n`);
}

async function lerJson(arq, padrao) {
  try { return JSON.parse(await fs.readFile(arq, 'utf8')); } catch { return padrao; }
}

main().catch(async (e) => {
  // Falha na ficha nunca derruba o robô: só registra e segue.
  console.error(`✗ ficha do personagem: ${e.message}`);
  if (process.env.GITHUB_OUTPUT) await fs.appendFile(process.env.GITHUB_OUTPUT, 'ficha=0\n');
});
