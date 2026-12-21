// Robô de redes sociais: para cada notícia nova, escreve o roteiro do
// carrossel do Instagram e o post do X (src/data/social/<slug>.json).
// As artes saem no build (src/pages/social/) e a fila completa fica em
// /social/fila.json, de onde o agendador da mLabs lê.
//
// Sem ANTHROPIC_API_KEY o robô não faz nada: o build monta um carrossel
// a partir dos subtítulos da matéria, então nenhuma notícia fica sem arte.
import fs from 'node:fs/promises';
import path from 'node:path';
import { SITE, JOGOS } from '../site.config.mjs';
import { coletarFotos } from './fotos-social.mjs';

const MODELO = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';
const PASTA_NOT = 'src/content/noticias';
const PASTA_SOC = 'src/data/social';
const DIAS = 4;        // só notícias recentes (não refaz o arquivo antigo)
const MAX_POR_RODADA = 6;
const RECENTES = 12;   // mesmas notícias que ganham carrossel no build (src/pages/social/_fila.js)

const INSTRUCOES = `
Você é o social media do ${SITE.nome}, portal brasileiro de fãs (NÃO oficial) de AdventureQuest Worlds, AQ3D e AQWorlds: Infinity.
Transforme a matéria abaixo em:
1) um carrossel do Instagram (capa + 4 a 6 slides de conteúdo; o slide final com "link na bio" é automático, não escreva);
2) a legenda do Instagram;
3) um post orgânico para o X (Twitter).

REGRAS
- Português do Brasil, de jogador pra jogador, animado e preciso. Gírias leves da comunidade (farmar, drop, rare, upar, AC) sem forçar.
- Nomes de itens, classes, mapas, NPCs e eventos ficam em inglês, como no jogo. Comandos como /join CapellaPeak ficam exatos.
- Nunca invente nada que não esteja na matéria. Datas, preços e níveis exatamente como na matéria.
- Nunca fale como se fosse a Artix ("lançamos", "nosso jogo"). Somos o portal que noticia.
- Cada slide conta UMA coisa útil (o quê, como pegar, onde, até quando, vale a pena?). Nada de enrolação.
- Slide: "titulo" até 45 caracteres; "texto" de 110 a 200 caracteres, frases completas, sem markdown, sem hashtags, sem emoji.
- "imagem": número da imagem da lista que melhor ilustra o slide (0 é a capa oficial). Varie as imagens; repita só se não houver outra.
- O último slide de conteúdo responde "vale a pena?" / "o que fazer agora" com a dica prática do portal.
- Capa: "selo" curtinho em maiúsculas (até 22 caracteres, ex.: "EVENTO NOVO", "RARE NOVO", "CLASSE NOVA", "ATUALIZAÇÃO"); "tituloCapa" até 60 caracteres, chamativo e verdadeiro; "chamada" até 110 caracteres que dá vontade de arrastar.
- Legenda: gancho na 1ª linha (até 90 caracteres), 2 a 4 linhas curtas com o essencial, a frase "👉 Matéria completa no link da bio." e, na última linha, as hashtags. Pode usar até 3 emojis.
- Hashtags: 3 a 5, específicas (ex.: #AQW #AQWorlds #Frostval). Inclua sempre #AQWBrasil.
- X: até 220 caracteres, SEM link (o robô coloca), SEM hashtags (o robô coloca). Soa como comentário de alguém da comunidade: uma opinião, uma dica ou uma pergunta, não um resumo burocrático. No máximo 1 emoji.

Responda APENAS com JSON válido:
{"selo":"...","tituloCapa":"...","chamada":"...","slides":[{"titulo":"...","texto":"...","imagem":0}],"legenda":"...","x":"...","hashtags":["#AQWBrasil"]}
`.trim();

function frontmatter(txt) {
  const m = txt.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return null;
  const dados = {};
  for (const linha of m[1].split('\n')) {
    const i = linha.indexOf(':');
    if (i < 0) continue;
    const k = linha.slice(0, i).trim();
    let v = linha.slice(i + 1).trim();
    try { v = JSON.parse(v); } catch {}
    dados[k] = v;
  }
  return { dados, corpo: m[2] };
}

async function existe(p) { try { await fs.access(p); return true; } catch { return false; } }

async function escrever(slug, dados, corpo, extras = []) {
  const imagens = [dados.imagem, ...[...corpo.matchAll(/!\[([^\]]*)\]\((\/assets\/conteudo\/[^)\s]+)\)/g)].map((m) => `${m[2]} (${m[1]})`), ...extras.map((f) => `${f.src} (${f.legenda || f.origem})`)].filter(Boolean);
  const entrada = `
Jogo: ${JOGOS[dados.jogo]?.nomeLongo || dados.jogo}
Título: ${dados.titulo}
Descrição: ${dados.descricao}

Imagens disponíveis:
${imagens.map((u, i) => `${i}: ${u}`).join('\n')}

Matéria:
${corpo.replace(/!\[[^\]]*\]\([^)]*\)/g, '').slice(0, 9000)}
`.trim();
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: MODELO, max_tokens: 2500, system: INSTRUCOES, messages: [{ role: 'user', content: entrada }] }),
  });
  if (!r.ok) throw new Error(`API ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = await r.json();
  const txt = j.content.map((c) => c.text || '').join('');
  const json = JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1));
  if (!Array.isArray(json.slides) || json.slides.length < 3) throw new Error('roteiro sem slides suficientes');
  json.slides = json.slides.slice(0, 6).map((s) => ({
    titulo: String(s.titulo || '').slice(0, 60),
    texto: String(s.texto || '').slice(0, 240),
    imagem: Number.isInteger(s.imagem) && s.imagem >= 0 && s.imagem < imagens.length ? s.imagem : undefined,
  }));
  json.x = String(json.x || '').replace(/https?:\/\/\S+/g, '').replace(/#\S+/g, '').trim().slice(0, 230);
  json.hashtags = [...new Set(['#AQWBrasil', ...(json.hashtags || []).filter((t) => /^#\w+$/u.test(t))])].slice(0, 5);
  json.geradoEm = new Date().toISOString();
  await fs.writeFile(path.join(PASTA_SOC, `${slug}.json`), JSON.stringify(json, null, 2) + '\n');
}

async function lerBuf(src) {
  try {
    if (src.startsWith('/')) return await fs.readFile(path.join('public', src));
    const r = await fetch(src, { signal: AbortSignal.timeout(15000) });
    return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
  } catch { return null; }
}

async function main() {
  const saida = (k, v) => process.env.GITHUB_OUTPUT && fs.appendFile(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);
  await fs.mkdir(PASTA_SOC, { recursive: true });
  const arquivos = (await fs.readdir(PASTA_NOT)).filter((f) => f.endsWith('.md')).sort().reverse();
  const recentes = [];
  for (const f of arquivos) {
    if (recentes.length >= RECENTES) break;
    const fm = frontmatter(await fs.readFile(path.join(PASTA_NOT, f), 'utf8'));
    if (!fm || fm.dados.oculto === true) continue;
    recentes.push({ slug: f.replace(/\.md$/, ''), ...fm });
  }

  // 1) Fotos extras (post oficial + AQW Wiki). Não depende da API.
  let fotosNovas = 0;
  for (const n of recentes) {
    if (await existe(path.join(PASTA_SOC, 'fotos', `${n.slug}.json`))) continue;
    const jaTem = [];
    for (const src of [n.dados.imagem, ...[...n.corpo.matchAll(/\]\((\/assets\/conteudo\/[^)\s]+)\)/g)].map((m) => m[1])].filter(Boolean)) {
      const b = await lerBuf(src);
      if (b) jaTem.push(b);
    }
    try {
      const fotos = await coletarFotos(n.slug, n.dados, jaTem, n.corpo);
      fotosNovas++;
      console.log(`fotos extras: ${n.slug} (${fotos.length})`);
    } catch (e) { console.log(`fotos falharam ${n.slug}: ${e.message}`); }
  }

  // 2) Roteiro do carrossel e post do X (precisa da API da Anthropic).
  let feitos = 0;
  if (!process.env.ANTHROPIC_API_KEY) console.log('Sem ANTHROPIC_API_KEY: carrosséis usam o texto da matéria.');
  else {
    const limite = Date.now() - DIAS * 864e5;
    for (const n of recentes) {
      if (feitos >= MAX_POR_RODADA) break;
      if (await existe(path.join(PASTA_SOC, `${n.slug}.json`))) continue;
      if (new Date(n.dados.data).getTime() < limite) continue;
      let extras = [];
      try { extras = JSON.parse(await fs.readFile(path.join(PASTA_SOC, 'fotos', `${n.slug}.json`), 'utf8')).fotos || []; } catch {}
      try {
        await escrever(n.slug, n.dados, n.corpo, extras);
        feitos++;
        console.log(`roteiro social: ${n.slug}`);
      } catch (e) {
        console.log(`roteiro falhou ${n.slug}: ${e.message}`);
        if (/credit balance/i.test(e.message)) break; // sem crédito: não adianta insistir nas outras
      }
    }
  }
  console.log(`${fotosNovas} lista(s) de fotos e ${feitos} roteiro(s) novo(s).`);
  await saida('social', fotosNovas + feitos);
}

main().catch((e) => { console.error(e); process.exit(0); });
