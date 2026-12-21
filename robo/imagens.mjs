// =============================================================
//  Imagens ilustrativas dentro das matérias e guias.
//  - imagensDaWiki(html, url): imagens principais e ícones de skill de
//    uma página da AQW Wiki, cada uma com um contexto em texto.
//  - imagemDaEntidade(nome): procura a página da Wiki de um item, classe,
//    mapa ou monstro pelo nome e devolve a imagem principal dela.
//  - ilustrarPorEntidades(md, entidades): coloca a imagem de cada entidade
//    logo depois do primeiro parágrafo que a menciona.
//  - localizar(md, prefixo): baixa toda imagem externa do markdown, converte
//    para WebP em public/assets/conteudo/ e troca o endereço. Imagem que não
//    baixa sai do texto (nunca fica imagem quebrada).
// =============================================================

import fs from 'node:fs/promises';
import path from 'node:path';
import * as cheerio from 'cheerio';
import sharp from 'sharp';
import { SITE } from '../site.config.mjs';

const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const PASTA = path.join(RAIZ, 'public/assets/conteudo');
const WIKI = 'http://aqwwiki.wikidot.com';
const UA = `${SITE.nome}-imagens/1.0 (+${SITE.url})`;
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

async function baixar(url, binario = false) {
  for (let t = 0; t < 2; t++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': UA } });
      if (r.ok) return binario ? Buffer.from(await r.arrayBuffer()) : await r.text();
      if (r.status === 404) return null;
    } catch {}
    await pausa(1000);
  }
  return null;
}

const IGNORAR = /image-tags|\/common--|avatar|\.gif(\?|$)|local--resized|thumb|wikidot\.com\/default/i;
const absoluta = (s) => (s.startsWith('//') ? 'https:' + s : s.startsWith('/') ? WIKI + s : s);

export function imagensDaWiki(html, url) {
  const $ = cheerio.load(html);
  const titulo = $('#page-title').text().trim();
  const lista = [];
  $('#page-content img').each((_, el) => {
    const src = absoluta($(el).attr('src') || '');
    if (!/^https?:/.test(src) || IGNORAR.test(src)) return;
    const icone = /classes-skills/i.test(src);
    // Contexto: texto da célula/linha mais próxima (nome da skill, "Male", "Female"...)
    const perto = ($(el).closest('td').text() || $(el).closest('tr').text() || $(el).parent().text() || '').replace(/\s+/g, ' ').trim().slice(0, 90);
    lista.push({ url: src, pagina: titulo, fonte: url, icone, contexto: perto });
  });
  const vistas = new Set();
  return lista.filter((i) => !vistas.has(i.url) && vistas.add(i.url));
}

// Links da página para outras páginas da Wiki (itens, mapas, recompensas).
export function linksDaWiki(html) {
  const $ = cheerio.load(html);
  const out = new Map();
  $('#page-content a[href]').each((_, a) => {
    const h = $(a).attr('href') || '';
    const nome = $(a).text().replace(/\s+/g, ' ').trim();
    if (!/^\/[a-z0-9-]+$/i.test(h) || !nome || nome.length > 50) return;
    if (/^\/(classes|class|enhancements?|factions|system|forum|search|exp-class)/i.test(h)) return;
    if (!out.has(h)) out.set(h, nome);
  });
  return [...out].map(([h, nome]) => ({ url: WIKI + h, nome }));
}

const slugDe = (nome) => nome.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/['’]/g, '-').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Imagem principal da página de uma entidade (pelo link ou pelo nome).
export async function imagemDaEntidade(nomeOuUrl) {
  const url = nomeOuUrl.startsWith('http') ? nomeOuUrl : `${WIKI}/${slugDe(nomeOuUrl)}`;
  let html = await baixar(url);
  if (!html) return null;
  let final = url;
  let imgs = imagensDaWiki(html, url).filter((i) => !i.icone);
  if (!imgs.length) {
    // Página de desambiguação: segue o primeiro link que leva a uma versão com imagem.
    const alvo = linksDaWiki(html).find((l) => /class|-0-ac|-ac$|merge|non-legend|legend/i.test(l.url)) || linksDaWiki(html)[0];
    if (!alvo) return null;
    html = await baixar(alvo.url);
    if (!html) return null;
    final = alvo.url;
    imgs = imagensDaWiki(html, alvo.url).filter((i) => !i.icone);
  }
  if (!imgs.length) return null;
  const $ = cheerio.load(html);
  return { url: imgs[0].url, pagina: $('#page-title').text().trim(), fonte: final };
}

// Coloca cada imagem de entidade depois do primeiro parágrafo (fora de títulos,
// listas e tabelas) que menciona o nome, sem repetir e no máximo `max`.
export function ilustrarPorEntidades(md, entidades, max = 3) {
  const blocos = md.split(/\n{2,}/);
  const usadas = new Set(md.match(/!\[[^\]]*\]\(([^)\s]+)/g) || []);
  let n = 0;
  for (const e of entidades) {
    if (n >= max || !e.imagem) continue;
    if ([...usadas].some((u) => u.includes(e.imagem))) continue;
    const re = new RegExp(`\\b${e.nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    // Pode ser parágrafo ou lista (itens de shop costumam vir em lista); a imagem entra depois do bloco.
    const i = blocos.findIndex((b, k) => k > 0 && re.test(b) && !/^(#|\||!\[|>)/.test(b.trim()));
    if (i < 0) continue;
    // não encostar duas imagens
    if ((blocos[i + 1] || '').startsWith('![') || (blocos[i - 1] || '').startsWith('![')) continue;
    blocos.splice(i + 1, 0, `![${e.nome} no jogo (imagem: AQW Wiki)](${e.imagem})`);
    usadas.add(e.imagem);
    n++;
  }
  return blocos.join('\n\n');
}

// Baixa e converte as imagens externas do markdown.
export async function localizar(md, prefixo) {
  await fs.mkdir(PASTA, { recursive: true });
  const achados = [...md.matchAll(/!\[([^\]]*)\]\((https?:\/\/[^)\s]+)(\s+"[^"]*")?\)/g)];
  let k = 0;
  for (const m of achados) {
    const [inteiro, alt, url, titulo = ''] = m;
    const buf = await baixar(url, true);
    let novo = null;
    if (buf && buf.length > 500) {
      try {
        const meta = await sharp(buf, { animated: true }).metadata();
        const nome = `${prefixo}-${++k}`;
        if ((meta.pages || 1) > 1) {
          // GIF animado: mantém animado, só converte para WebP animado.
          await sharp(buf, { animated: true }).resize({ width: 960, withoutEnlargement: true }).webp({ quality: 80 }).toFile(path.join(PASTA, `${nome}.webp`));
        } else {
          await sharp(buf).trim({ threshold: 10 }).resize({ width: 1100, height: 900, fit: 'inside', withoutEnlargement: true }).webp({ quality: 84 }).toFile(path.join(PASTA, `${nome}.webp`));
        }
        novo = `![${alt}](/assets/conteudo/${nome}.webp${titulo})`;
      } catch {}
    }
    md = md.replace(inteiro, novo || '');
    await pausa(150);
  }
  return md.replace(/\n{3,}/g, '\n\n');
}
