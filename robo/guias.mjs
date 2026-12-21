// =============================================================
//  ROBÔ DE GUIAS
//  Pega os próximos assuntos de robo/guias-fila.json, pesquisa cada um
//  na AQW Wiki (conteúdo CC BY-SA 3.0), e pede à IA um guia ORIGINAL em
//  português, assinado pelo Ldonator, usando só os fatos da Wiki.
//  Cada guia sai com as páginas consultadas como fonte e a licença.
//
//  Uso: node robo/guias.mjs [--teste]     GUIAS_POR_RODADA=3 (padrão)
// =============================================================

import fs from 'node:fs/promises';
import path from 'node:path';
import * as cheerio from 'cheerio';
import { capaDoGuia } from './capas.mjs';
import { imagensDaWiki, linksDaWiki, imagemDaEntidade, ilustrarPorEntidades, localizar } from './imagens.mjs';
import { AUTOR, SITE } from '../site.config.mjs';
import { ordenar } from './prioridade.mjs';

const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const ARQ_FILA = path.join(RAIZ, 'robo/guias-fila.json');
const ARQ_ESTADO = path.join(RAIZ, 'robo/estado-guias.json');
const ARQ_NOVAS = path.join(RAIZ, 'robo/novas-guias.json');
const PASTA = path.join(RAIZ, 'src/content/guias');
const WIKI = 'http://aqwwiki.wikidot.com';
const TESTE = process.argv.includes('--teste');
const POR_RODADA = Number(process.env.GUIAS_POR_RODADA || 3);
const MODELO = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';
const MAX_TENTATIVAS = 2;
const UA = `${SITE.nome}-guias/1.0 (+${SITE.url})`;

const ARTES = {
  sombrio: ['/assets/necromancer-guard.webp', '/assets/necromancer-air.webp', '/assets/ldonator.webp'],
  luz: ['/assets/artix-guard.webp', '/assets/artix-air.webp', '/assets/artix-strike.webp'],
};
const SOMBRIO = /dark|doom|shadow|necro|void|legion|chaos|blood|death|undead|vampire|lich|abyss|nulgath|nation|evil|corrupt|night|lycan|witch|reaper|soul/i;

async function main() {
  if (!TESTE && !process.env.ANTHROPIC_API_KEY) {
    console.log('ANTHROPIC_API_KEY não configurada: nenhum guia escrito.');
    return saida(0);
  }
  const fila = JSON.parse(await fs.readFile(ARQ_FILA, 'utf8'));
  const estado = await lerJson(ARQ_ESTADO, { feitos: {}, falhas: {} });
  const existentes = new Set((await fs.readdir(PASTA).catch(() => [])).map((f) => f.replace(/\.md$/, '')));

  // Ordem: evento sazonal chegando > o que já aparece no Google > prioridade da pauta (robo/prioridade.mjs).
  const pendentes = await ordenar(fila.filter((t) => !estado.feitos[t.id] && !existentes.has(t.id)));
  const lote = pendentes.slice(0, POR_RODADA);
  console.log(`${pendentes.length} guia(s) na fila; escrevendo ${lote.length} nesta rodada.\n`);

  const novos = [];
  for (const tema of lote) {
    try {
      const paginas = await pesquisar(tema);
      if (!paginas.length) throw new Error('nenhuma fonte encontrada');
      console.log(`• ${tema.tema}: ${paginas.length} fonte(s)`);
      if (TESTE) { paginas.forEach((p) => console.log(`   ${p.url} (${p.texto.length} chars)`)); continue; }
      const g = await escrever(tema, paginas);
      if (g.pular) {
        estado.feitos[tema.id] = `pulado: ${g.motivo || 'sem fatos suficientes'}`;
        console.log(`   – pulado: ${g.motivo}`);
        continue;
      }
      g.corpo = await ilustrar(g.corpo, paginas, tema.id);
      await salvar(tema, g, paginas);
      try { await capaDoGuia(path.join(PASTA, `${tema.id}.md`)); } catch (e) { console.log(`   (sem capa: ${e.message})`); }
      estado.feitos[tema.id] = new Date().toISOString();
      delete estado.falhas[tema.id];
      novos.push(`/guias/${tema.id}/`);
      console.log(`   ✓ ${g.titulo}`);
    } catch (e) {
      const n = (estado.falhas[tema.id] || 0) + 1;
      estado.falhas[tema.id] = n;
      console.error(`✗ ${tema.tema} (tentativa ${n}): ${e.message}`);
      if (n >= MAX_TENTATIVAS) { estado.feitos[tema.id] = `desistiu: ${e.message}`; delete estado.falhas[tema.id]; }
    }
  }
  if (!TESTE) {
    await fs.writeFile(ARQ_ESTADO, JSON.stringify(estado, null, 2) + '\n');
    await fs.writeFile(ARQ_NOVAS, JSON.stringify(novos, null, 2) + '\n');
  }
  console.log(`\nFim: ${novos.length} guia(s) novo(s).`);
  return saida(novos.length);
}

async function saida(n) {
  if (process.env.GITHUB_OUTPUT) await fs.appendFile(process.env.GITHUB_OUTPUT, `guias=${n}\n`);
}

// ---------- Wiki ----------

async function baixar(url) {
  const r = await fetch(url, { headers: { 'user-agent': UA } });
  if (!r.ok) return null;
  return r.text();
}

// Páginas de desambiguação da Wiki (ex.: "ArchPaladin" lista as versões da classe):
// segue o primeiro link que aponta para a página da classe em si.
async function seguirDesambiguacao(u, html) {
  const $ = cheerio.load(html);
  const txt = $('#page-content').text();
  if (txt.length > 1800 || /rank\s*1|auto attack/i.test(txt)) return { u, html };
  const alvo = $('#page-content a[href]').map((_, a) => $(a).attr('href')).get()
    .map((h) => (h.startsWith('/') ? WIKI + h : h))
    .find((h) => h.startsWith(WIKI) && /class/i.test(h) && !/\/classes$/i.test(h) && h !== u);
  if (!alvo) return { u, html };
  const h2 = await baixar(alvo);
  return paginaValida(h2) ? { u: alvo, html: h2 } : { u, html };
}

function paginaValida(html) {
  if (!html) return false;
  const $ = cheerio.load(html);
  const txt = $('#page-content').text();
  return txt.trim().length > 80 && !/does not \(yet\) exist|page does not exist/i.test(txt);
}

function textoDaPagina(html) {
  const $ = cheerio.load(html);
  const c = $('#page-content');
  c.find('script, style, .page-tags, .footnotes-footer').remove();
  c.find('br').replaceWith('\n');
  c.find('tr').each((_, tr) => { $(tr).append('\n'); });
  c.find('td, th').each((_, td) => { $(td).append(' | '); });
  c.find('p, li, h1, h2, h3, h4, div').each((_, el) => { $(el).append('\n'); });
  const titulo = $('#page-title').text().trim();
  const texto = c.text().replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
  return { titulo, texto };
}

async function buscarNaWiki(consulta) {
  const html = await baixar(`${WIKI}/search:site/q/${encodeURIComponent(consulta)}`);
  if (!html) return [];
  const $ = cheerio.load(html);
  return $('.search-results .item .title a, .search-results .title a').map((_, a) => $(a).attr('href')).get()
    .filter((h) => h && h.startsWith(WIKI)).slice(0, 2);
}

function textoGenerico(html, url) {
  const $ = cheerio.load(html);
  const titulo = ($('h1').first().text() || $('title').text() || url).replace(/\s+/g, ' ').trim();
  $('script, style, nav, header, footer, form, iframe, noscript, .menu, .navbar, .sidebar, #sidebar, .footer, .header').remove();
  const raiz = $('article').first().length ? $('article').first() : $('main').first().length ? $('main').first() : $('body');
  raiz.find('br').replaceWith('\n');
  raiz.find('p, li, h1, h2, h3, h4, tr, div').each((_, el) => { $(el).append('\n'); });
  const texto = raiz.text().replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
  return { titulo, texto };
}

async function pesquisar(tema) {
  const urls = [];
  const lidas = [];
  for (const u of tema.urls || []) {
    const html = await baixar(u);
    if (!html) { console.log(`   (fonte fora do ar: ${u})`); continue; }
    if (u.includes('wikidot.com')) { if (paginaValida(html)) urls.push(await seguirDesambiguacao(u, html)); }
    else { const t = textoGenerico(html, u); if (t.texto.length > 300) lidas.push({ url: u, ...t }); }
  }
  for (const s of tema.slugs || []) {
    const u = `${WIKI}/${s}`;
    if (urls.some((x) => x.u === u)) continue;
    const html = await baixar(u);
    if (paginaValida(html)) urls.push(await seguirDesambiguacao(u, html));
    if (urls.length >= (tema.tipo === 'badges' || tema.tipo === 'geral' || tema.tipo === 'pauta' ? 5 : 1)) break;
  }
  if (!urls.length || (tema.tipo === 'pauta' && urls.length + lidas.length < 2)) {
    for (const q of (tema.consultas || []).slice(0, 2)) {
      for (const u of await buscarNaWiki(q)) {
        if (urls.some((x) => x.u === u)) continue;
        const html = await baixar(u);
        if (paginaValida(html)) urls.push({ u, html });
      }
      if (urls.length) break;
    }
  }
  // Classes: segue também a página de quests/loja ligada à classe.
  const extras = [];
  if (tema.tipo === 'classe' && urls[0]) {
    const $ = cheerio.load(urls[0].html);
    $('#page-content a[href]').each((_, a) => {
      const h = $(a).attr('href') || '';
      const t = $(a).text();
      const abs = h.startsWith('/') ? WIKI + h : h;
      if (abs.startsWith(WIKI) && (/-s-quests|quests$/i.test(abs) || /quests/i.test(t)) && !extras.includes(abs)) extras.push(abs);
    });
  }
  for (const u of extras.slice(0, 2)) {
    const html = await baixar(u);
    if (paginaValida(html)) urls.push({ u, html });
  }
  return [...lidas, ...urls.map(({ u, html }) => ({ url: u, ...textoDaPagina(html), imagens: imagensDaWiki(html, u), links: linksDaWiki(html) }))];
}

// ---------- IA ----------

const INSTRUCOES = `
Você é ${AUTOR.nome}, editor-chefe do ${SITE.nome}, escrevendo um GUIA ATEMPORAL sobre os jogos da Artix
(AdventureQuest Worlds, AdventureQuest 3D ou AQWorlds Infinity) para o acervo do portal. O público é o jogador brasileiro.

REGRAS DE CONTEÚDO (obrigatórias)
- Use SOMENTE os fatos do material fornecido (páginas da AQW Wiki e páginas oficiais da Artix). Não invente itens, quantidades, mapas, drops,
  preços, requisitos nem datas. Se o material não diz algo, não diga (ou diga que a Wiki não informa).
- Nunca escreva "o material", "o material fornecido" ou "as páginas que usei": fale como editor e cite a fonte
  pelo nome ("segundo a AQW Wiki", "segundo a Artix"). Sem avisos sobre o processo de escrita.
- NÃO traduza frase por frase: organize e explique com suas palavras, como um guia didático.
- Nomes de itens, classes, mapas, monstros, quests e badges ficam em INGLÊS, exatamente como no jogo.
  Quando citar um mapa, pode indicar o comando: /join nome-do-mapa (só se o nome do mapa estiver no material).
- Se o material não tiver fatos suficientes para um guia útil (ex.: página vazia ou só uma linha),
  responda {"pular": true, "motivo": "explicação curta"}.

ESTRUTURA
- resposta: 2 a 3 frases (no máximo 60 palavras) que respondem SOZINHAS à pergunta da palavra-chave ou do tema,
  como a resposta que o Google ou o ChatGPT mostraria. Vai numa caixa "Resposta rápida" no topo, então o corpo não
  precisa repeti-la palavra por palavra.
- Primeiro parágrafo: o que é, para quem serve e o que o leitor vai conseguir com o guia.
- TABELA: inclua pelo menos uma tabela em markdown sempre que o material tiver dados comparáveis (requisitos,
  skills, recompensas, preços, locais, encantamentos, partes de uma saga). Cabeçalho curto, uma linha por item.
- Seções com "## " e subtítulos descritivos. Use listas para requisitos, passos, itens e quantidades.
- Classes: como conseguir (requisitos, quests/loja, itens), como joga (tabela de skills se houver dados),
  enhancement recomendado se o material disser.
- Sagas/missões: onde começa, ordem das partes, recompensas importantes.
- Badges: como funciona cada badge do grupo que aparecer no material; agrupe por tipo; diga quando é
  promocional/de compra ou de evento passado se o material indicar.
- Pautas de SEO (tipo "pauta"): o pedido traz a PALAVRA-CHAVE e o ÂNGULO. Responda primeiro, de forma direta,
  à pergunta que a pessoa digitou no Google (no primeiro parágrafo), e depois aprofunde. Use a palavra-chave
  no título, no primeiro parágrafo e em pelo menos um subtítulo, de forma natural. Subtítulos podem ser
  perguntas reais ("Dá para jogar AQW no celular?"). Não prometa nada que o material não sustente; quando
  algo for opinião, deixe claro que é a opinião do Ldonator e explique o porquê com base nos fatos.
- IMAGENS: se o pedido trouxer "IMAGENS DISPONÍVEIS", coloque de 2 a 5 delas ao longo do guia, onde
  ajudam a entender (a imagem da classe/item logo depois da visão geral, mapas e recompensas na seção
  correspondente). Use SOMENTE URLs da lista, no formato ![descrição curta em português](URL), cada
  imagem sozinha numa linha. Ícones de skill podem abrir o item da lista daquela skill, assim:
  - ![Ícone da skill Nome](URL "icone") **Nome da skill**: explicação…
  Não repita a mesma imagem e não coloque duas imagens seguidas.
- Termine com "## Dica do Ldonator": conselho prático baseado no material (sem inventar fatos).
- Tom: claro, de jogador pra jogador, português do Brasil.

SEO
- titulo: até 70 caracteres, com o nome principal no começo. Ex.: "Void Highlord: como conseguir a classe no AQW".
- descricao: 140 a 160 caracteres.
- faq: 3 a 5 perguntas que um jogador faria no Google ou no ChatGPT, respostas curtas e completas (cada resposta se sustenta sozinha).
- tags: 3 a 6, minúsculas.
- nivel: "Iniciante", "Intermediário" ou "Avançado".

SAÍDA: apenas um JSON válido, sem texto fora dele:
{"titulo":"...","descricao":"...","resposta":"...","nivel":"...","tags":["..."],"faq":[{"p":"...","r":"..."}],"corpo":"markdown"}
`.trim();

// Depois do texto pronto: imagens dos itens/mapas citados (links das páginas-fonte)
// e download de todas as imagens para o próprio site.
async function ilustrar(corpo, paginas, slug) {
  try {
    const candidatos = paginas.flatMap((p) => p.links || [])
      .filter((l, i, a) => a.findIndex((x) => x.url === l.url) === i)
      .filter((l) => l.nome.length >= 4 && new RegExp(`\\b${l.nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(corpo))
      .slice(0, 5);
    const entidades = [];
    for (const c of candidatos) {
      const img = await imagemDaEntidade(c.url);
      if (img) entidades.push({ nome: c.nome, imagem: img.url });
    }
    corpo = ilustrarPorEntidades(corpo, entidades, 2);
    return await localizar(corpo, slug);
  } catch (e) { console.log(`   (imagens: ${e.message})`); return corpo; }
}

function listaDeImagens(paginas) {
  const imgs = paginas.flatMap((p) => p.imagens || []).slice(0, 30);
  if (!imgs.length) return '';
  return '\n\nIMAGENS DISPONÍVEIS (da AQW Wiki):\n' + imgs.map((i, k) =>
    `${k + 1}. ${i.icone ? '[ícone de skill] ' : ''}${i.url} — página "${i.pagina}"${i.contexto ? ` — perto de: "${i.contexto}"` : ''}`).join('\n');
}

async function escrever(tema, paginas) {
  let material = '';
  for (const p of paginas) {
    const origem = p.url.includes('wikidot.com') ? 'Página da AQW Wiki (CC BY-SA 3.0)' : 'Página oficial da Artix';
    const bloco = `\n=== ${origem}: ${p.titulo} (${p.url}) ===\n${p.texto}\n`;
    if (material.length + bloco.length > 45000) { material += bloco.slice(0, Math.max(0, 45000 - material.length)); break; }
    material += bloco;
  }
  const jogoNome = { aqw: 'AdventureQuest Worlds (AQW)', aq3d: 'AdventureQuest 3D (AQ3D)', infinity: 'AQWorlds Infinity (AQ2D)' }[tema.jogo || 'aqw'];
  const pedido = `Jogo: ${jogoNome}\nTema do guia: ${tema.tema}\nTipo: ${tema.tipo}\n`
    + (tema.palavraChave ? `PALAVRA-CHAVE principal: ${tema.palavraChave}\n` : '')
    + (tema.relacionadas ? `Buscas relacionadas para cobrir: ${tema.relacionadas.join('; ')}\n` : '')
    + (tema.angulo ? `ÂNGULO: ${tema.angulo}\n` : '')
    + `${tema.badges ? `Badges do grupo: ${tema.badges.join(', ')}\n` : ''}\nMaterial:\n${material}`
    + listaDeImagens(paginas);
  // Saída por ferramenta: a API devolve JSON já validado (evita aspas quebradas no markdown).
  const ferramenta = {
    name: 'entregar_guia',
    description: 'Entrega o guia pronto, ou pede para pular o tema quando o material não basta.',
    input_schema: {
      type: 'object',
      properties: {
        pular: { type: 'boolean', description: 'true só se o material não sustentar um guia útil' },
        motivo: { type: 'string' },
        titulo: { type: 'string' },
        descricao: { type: 'string' },
        resposta: { type: 'string', description: 'Resposta rápida: 2 a 3 frases, até 60 palavras' },
        nivel: { type: 'string', enum: ['Iniciante', 'Intermediário', 'Avançado'] },
        tags: { type: 'array', items: { type: 'string' } },
        faq: { type: 'array', items: { type: 'object', properties: { p: { type: 'string' }, r: { type: 'string' } }, required: ['p', 'r'] } },
        corpo: { type: 'string', description: 'Markdown do guia' },
      },
      required: ['pular'],
    },
  };
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: MODELO, max_tokens: 8000,
      system: INSTRUCOES.replace(/SAÍDA:[\s\S]*$/, 'SAÍDA: chame a ferramenta entregar_guia com os campos titulo, descricao, resposta, nivel, tags, faq e corpo (markdown), ou com pular=true e o motivo.'),
      tools: [ferramenta],
      messages: [{ role: 'user', content: pedido + '\n\nEntregue chamando a ferramenta entregar_guia.' }],
    }),
  });
  if (!r.ok) throw new Error(`API ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const d = await r.json();
  const bloco = d.content.find((b) => b.type === 'tool_use');
  let obj;
  if (bloco) obj = bloco.input;
  else {
    const txt = d.content.map((b) => b.text || '').join('');
    obj = JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1));
  }
  if (!obj.pular) for (const k of ['titulo', 'descricao', 'corpo']) if (!obj[k]) throw new Error(`IA sem "${k}"`);
  return obj;
}

async function salvar(tema, g, paginas) {
  const agora = new Date().toISOString();
  const arte = (SOMBRIO.test(tema.tema) ? ARTES.sombrio : ARTES.luz)[tema.id.length % 3];
  const nivel = ['Iniciante', 'Intermediário', 'Avançado'].includes(g.nivel) ? g.nivel : undefined;
  const fm = {
    titulo: g.titulo,
    descricao: g.descricao,
    ...(g.resposta && { resposta: g.resposta.replace(/\s+/g, ' ').trim() }),
    categoria: tema.categoria,
    jogo: tema.jogo || 'aqw',
    publicado: agora,
    atualizado: agora,
    ...(nivel && { nivel }),
    arte,
    tags: lista(g.tags).filter((t) => typeof t === 'string' && t.trim()).map((t) => t.trim().toLowerCase()).slice(0, 6),
    faq: lista(g.faq).filter((f) => f && typeof f.p === 'string' && typeof f.r === 'string').slice(0, 5),
    fontes: paginas.map((p) => (p.url.includes('wikidot.com')
      ? { nome: `AQW Wiki: ${p.titulo || p.url.split('/').pop()}`, url: p.url, licenca: 'CC BY-SA 3.0' }
      : { nome: `Artix: ${(p.titulo || p.url).slice(0, 80)}`, url: p.url })),
  };
  const yaml = Object.entries(fm).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join('\n');
  await fs.mkdir(PASTA, { recursive: true });
  await fs.writeFile(path.join(PASTA, `${tema.id}.md`), `---\n${yaml}\n---\n\n${g.corpo.replace(/\n{3,}/g, '\n\n').trim()}\n`);
}

// A IA às vezes devolve listas como texto (ex.: "[\"hero"), o que quebra o build do site inteiro.
function lista(v) {
  if (Array.isArray(v)) return v;
  if (typeof v !== 'string') return [];
  try { const j = JSON.parse(v); if (Array.isArray(j)) return j; } catch {}
  return v.replace(/[\[\]"]/g, '').split(',').map((t) => t.trim()).filter(Boolean);
}

async function lerJson(arq, padrao) {
  try { return JSON.parse(await fs.readFile(arq, 'utf8')); } catch { return padrao; }
}

main().catch((e) => { console.error(e); process.exit(1); });
