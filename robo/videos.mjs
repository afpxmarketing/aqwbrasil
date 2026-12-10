// =============================================================
//  ROBÔ DE VÍDEOS
//  Lê o feed RSS público de cada canal do YouTube listado em CANAIS
//  (site.config.mjs), separa só os vídeos de AQW, AQ3D, AQ2D/Infinity
//  e salva cada um em src/content/videos/<id>.json. O site mostra os
//  vídeos pelo player oficial do YouTube (embed).
//
//  Uso: node robo/videos.mjs [--teste]
// =============================================================

import fs from 'node:fs/promises';
import path from 'node:path';
import * as cheerio from 'cheerio';
import { CANAIS, AUTOR } from '../site.config.mjs';

const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const ARQ_ESTADO = path.join(RAIZ, 'robo/estado-videos.json');
const ARQ_NOVAS = path.join(RAIZ, 'robo/novas-videos.json');
const PASTA = path.join(RAIZ, 'src/content/videos');
const TESTE = process.argv.includes('--teste');
const PRIMEIRA_VEZ_DIAS = 45;  // na 1ª leitura de um canal, só vídeos recentes
const PRIMEIRA_VEZ_MAX = 5;
const MODELO = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';

// Só entra vídeo cujo título ou descrição fale de um jogo AQ.
const FILTRO_AQ = /\b(aqw|aq3d|aq2d|aqwi|aqworlds|adventure\s?quest|adventurequest|aq\s?infinity|aqw\s?infinity|battleon|artix|nulgath|drakath|doomknight|legion revenant|ultra\s?boss|dage the evil)\b/i;

function jogoDo(texto) {
  if (/\b(aq3d|adventure\s?quest\s?3d|adventurequest\s?3d)\b/i.test(texto)) return 'aq3d';
  if (/\b(aq2d|aqwi|infinity)\b/i.test(texto)) return 'infinity';
  return 'aqw';
}

async function main() {
  const estado = await lerJson(ARQ_ESTADO, { canais: {}, vistos: {} });
  const novos = [];

  for (const canal of CANAIS) {
    let feed;
    try {
      feed = await lerFeed(canal, estado);
    } catch (e) {
      console.error(`✗ ${canal.nome}: ${e.message}`);
      continue;
    }
    const primeira = !estado.canais[canal.handle]?.lido;
    const limite = Date.now() - PRIMEIRA_VEZ_DIAS * 86400000;
    let entradas = feed.filter((v) => !estado.vistos[v.videoId]);
    const doAQ = entradas.filter((v) => FILTRO_AQ.test(`${v.titulo} ${v.descricao}`));
    entradas.forEach((v) => { if (!doAQ.includes(v)) estado.vistos[v.videoId] = 'fora-do-tema'; });
    let fila = doAQ;
    if (primeira) {
      fila = doAQ.filter((v) => v.data.getTime() > limite).slice(0, PRIMEIRA_VEZ_MAX);
      doAQ.filter((v) => !fila.includes(v)).forEach((v) => (estado.vistos[v.videoId] = 'antigo'));
    }
    console.log(`• ${canal.nome}: ${feed.length} no feed, ${doAQ.length} de AQ novos, ${fila.length} para publicar`);
    estado.canais[canal.handle] = { ...(estado.canais[canal.handle] || {}), lido: new Date().toISOString() };

    for (const v of fila) {
      if (TESTE) { console.log(`   — ${v.titulo}`); continue; }
      const resumo = await resumir(v, canal).catch((e) => { console.error(`   (sem resumo: ${e.message})`); return ''; });
      const dados = {
        videoId: v.videoId,
        titulo: v.titulo,
        canal: canal.nome,
        canalHandle: canal.handle,
        canalId: estado.canais[canal.handle].id || canal.id,
        data: v.data.toISOString(),
        jogo: jogoDo(`${v.titulo} ${v.descricao}`),
        resumo,
        curto: /#shorts?\b/i.test(`${v.titulo} ${v.descricao}`),
      };
      await fs.mkdir(PASTA, { recursive: true });
      await fs.writeFile(path.join(PASTA, `${v.videoId}.json`), JSON.stringify(dados, null, 2) + '\n');
      estado.vistos[v.videoId] = new Date().toISOString();
      novos.push(`/videos/${v.videoId}/`);
      console.log(`   ✓ ${v.titulo}`);
    }
  }

  if (!TESTE) {
    await fs.writeFile(ARQ_ESTADO, JSON.stringify(estado, null, 2) + '\n');
    await fs.writeFile(ARQ_NOVAS, JSON.stringify(novos, null, 2) + '\n');
  }
  if (process.env.GITHUB_OUTPUT) await fs.appendFile(process.env.GITHUB_OUTPUT, `videos=${novos.length}\n`);
  console.log(`\nFim: ${novos.length} vídeo(s) novo(s).`);
}

async function baixar(url) {
  const r = await fetch(url, { headers: { 'accept-language': 'pt-BR,pt;q=0.9,en;q=0.8' } });
  if (!r.ok) throw new Error(`HTTP ${r.status} em ${url}`);
  return r.text();
}

async function lerFeed(canal, estado) {
  let id = estado.canais[canal.handle]?.id || canal.id;
  let xml;
  try {
    xml = await baixar(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`);
  } catch {
    // ID errado ou mudou: descobre pelo @handle e guarda.
    const html = await baixar(`https://www.youtube.com/@${canal.handle}`);
    const m = html.match(/"(?:channelId|externalId)":"(UC[\w-]{22})"/) || html.match(/channel\/(UC[\w-]{22})/);
    if (!m) throw new Error('não achei o ID do canal');
    id = m[1];
    xml = await baixar(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`);
  }
  estado.canais[canal.handle] = { ...(estado.canais[canal.handle] || {}), id };
  const $ = cheerio.load(xml, { xmlMode: true });
  return $('entry').map((_, el) => {
    const e = $(el);
    return {
      videoId: e.find('yt\\:videoId').text().trim(),
      titulo: e.find('title').first().text().trim(),
      descricao: e.find('media\\:description').text().trim(),
      data: new Date(e.find('published').text().trim()),
    };
  }).get().filter((v) => v.videoId);
}

// Um parágrafo curto, na voz do Ldonator, para a página do vídeo não ser só o player.
async function resumir(v, canal) {
  const chave = process.env.ANTHROPIC_API_KEY;
  if (!chave) return '';
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': chave, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: MODELO,
      max_tokens: 400,
      system: `Você é ${AUTOR.nome}, editor do AQWBRASIL. Escreva em português do Brasil, de jogador pra jogador, 2 a 3 frases apresentando o vídeo de um criador brasileiro de AdventureQuest. Diga do que o vídeo trata com base SÓ no título e na descrição; não invente detalhes nem opine sobre a qualidade. Mencione o criador pelo nome. Nomes de itens, classes e eventos ficam em inglês. Responda só com o parágrafo, sem aspas.`,
      messages: [{ role: 'user', content: `Criador: ${canal.nome}\nTítulo: ${v.titulo}\nDescrição:\n${v.descricao.slice(0, 2500)}` }],
    }),
  });
  if (!r.ok) throw new Error(`API ${r.status}`);
  const d = await r.json();
  return d.content.map((b) => b.text || '').join('').trim();
}

async function lerJson(arq, padrao) {
  try { return JSON.parse(await fs.readFile(arq, 'utf8')); } catch { return padrao; }
}

main().catch((e) => { console.error(e); process.exit(1); });
