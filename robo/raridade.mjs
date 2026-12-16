// =============================================================
//  BASE DE RARIDADE — usada pelo Avaliador de conta
//  Lê as listas de páginas por tag da AQW Wiki (CC BY-SA 3.0):
//  rare, seasonal, pseudo-rare e legend, e salva os "slugs" em
//  public/dados/raridade.json. O avaliador (api/avaliar.php) cruza
//  o nome de cada item do inventário com essas listas.
//  Uso: node robo/raridade.mjs [--teste]
// =============================================================

import fs from 'node:fs/promises';
import path from 'node:path';
import { SITE } from '../site.config.mjs';

const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const ARQ = path.join(RAIZ, 'public/dados/raridade.json');
const WIKI = 'http://aqwwiki.wikidot.com/system:page-tags/tag/';
const UA = `${SITE.nome}-avaliador/1.0 (+${SITE.url})`;
const TESTE = process.argv.includes('--teste');
const TAGS = { r: 'rare', s: 'seasonal', p: 'pseudo-rare', l: 'legend' };
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

async function baixar(url) {
  for (let t = 0; t < 3; t++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': UA } });
      if (r.ok) return await r.text();
    } catch {}
    await pausa(3000 * (t + 1));
  }
  return null;
}

const slugs = (html) => new Set([...html.matchAll(/href="\/([a-z0-9][a-z0-9-]*)"/g)].map((m) => m[1]));

async function main() {
  // Uma tag vazia mostra só os links fixos do menu: eles são descartados.
  const menu = slugs((await baixar(WIKI + 'temporary-item')) || '');
  const saida = { fonte: 'AQW Wiki (aqwwiki.wikidot.com), CC BY-SA 3.0', atualizado: new Date().toISOString() };
  for (const [k, tag] of Object.entries(TAGS)) {
    const html = await baixar(WIKI + tag);
    if (!html) throw new Error(`não consegui ler a tag ${tag}`);
    const lista = [...slugs(html)].filter((s) => !menu.has(s)).sort();
    if (lista.length < 200) throw new Error(`tag ${tag} veio pequena demais (${lista.length})`);
    saida[k] = lista;
    console.log(`${tag}: ${lista.length} páginas`);
    await pausa(1500);
  }
  if (!TESTE) {
    await fs.mkdir(path.dirname(ARQ), { recursive: true });
    await fs.writeFile(ARQ, JSON.stringify(saida) + '\n');
  }
}

main().catch((e) => { console.error(`✗ raridade: ${e.message}`); process.exit(1); });
