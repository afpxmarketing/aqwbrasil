// =============================================================
//  PRIORIDADE DA FILA DE GUIAS
//  Reordena as pautas pendentes por três sinais, do mais forte ao mais fraco:
//   1. Evento sazonal chegando (robo/eventos.json): pautas do evento sobem
//      a partir de 21 dias antes do início e saem da frente quando ele acaba.
//   2. Busca real (robo/sinais-busca.json): consultas em que o portal já
//      aparece no Google (Search Console) e ainda não tem guia próprio.
//   3. O campo "prioridade" de cada pauta (o que já existia).
//  Empate: mantém a ordem original da fila.
// =============================================================

import fs from 'node:fs/promises';
import path from 'node:path';

const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIA = 86400000;
const ANTECEDENCIA = 21 * DIA;

const lerJson = async (arq, padrao) => { try { return JSON.parse(await fs.readFile(path.join(RAIZ, arq), 'utf8')); } catch { return padrao; } };
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const VAZIAS = new Set(['aqw', 'aq', 'de', 'do', 'da', 'no', 'na', 'o', 'a', 'e', 'como', 'the', 'of', 'em', 'para', 'qual', '2026', '2027']);
const termos = (s) => norm(s).split(' ').filter((t) => t && !VAZIAS.has(t));

function textoDaPauta(t) {
  return norm([t.id.replace(/-/g, ' '), t.tema, t.palavraChave, ...(t.relacionadas || []), ...(t.consultas || [])].join(' '));
}

// A consulta "bate" com a pauta quando todos os termos úteis dela aparecem no texto da pauta.
function bate(consulta, texto) {
  const ts = termos(consulta);
  return ts.length > 0 && ts.every((x) => texto.includes(x));
}

export function eventoAtivo(ev, agora = Date.now()) {
  const ini = Date.parse(ev.inicio);
  const fim = Date.parse(ev.fim) + DIA;
  return agora >= ini - ANTECEDENCIA && agora <= fim;
}

export function eventoPassou(ev, agora = Date.now()) {
  return agora > Date.parse(ev.fim) + DIA;
}

export async function ordenar(pendentes, agora = Date.now()) {
  const sinais = await lerJson('robo/sinais-busca.json', { consultas: [] });
  const eventos = await lerJson('robo/eventos.json', []);
  const pontos = pendentes.map((t, i) => {
    const texto = textoDaPauta(t);
    let p = Number(t.prioridade || 0);
    let busca = 0;
    const principal = norm([t.tema, t.palavraChave].join(' '));
    for (const c of sinais.consultas || []) {
      // Consulta de uma palavra só ("aqw xp") precisa bater com o assunto principal, não com as relacionadas.
      const alvo = termos(c.q).length > 1 ? texto : principal;
      if (bate(c.q, alvo)) busca += Math.log2(1 + Number(c.impressoes || 0));
    }
    p += Math.min(busca, 12);
    for (const ev of eventos) {
      const doEvento = t.evento === ev.id || (ev.termos || []).some((x) => bate(x, texto));
      if (!doEvento) continue;
      if (eventoAtivo(ev, agora)) p += 20;
      else if (t.evento === ev.id && eventoPassou(ev, agora)) p -= 50; // guia de evento que já acabou espera o próximo ano
    }
    return { t, p, i };
  });
  pontos.sort((a, b) => b.p - a.p || a.i - b.i);
  return pontos.map((x) => x.t);
}

// node robo/prioridade.mjs  → mostra as próximas 15 pautas e o porquê
if (process.argv[1] && process.argv[1].endsWith('prioridade.mjs')) {
  const fila = JSON.parse(await fs.readFile(path.join(RAIZ, 'robo/guias-fila.json'), 'utf8'));
  const estado = await lerJson('robo/estado-guias.json', { feitos: {} });
  const existentes = new Set((await fs.readdir(path.join(RAIZ, 'src/content/guias'))).map((f) => f.replace(/\.md$/, '')));
  const pend = fila.filter((t) => !estado.feitos[t.id] && !existentes.has(t.id));
  const ord = await ordenar(pend);
  console.log(`${pend.length} pautas pendentes. Próximas 15:`);
  ord.slice(0, 15).forEach((t, i) => console.log(`${String(i + 1).padStart(2)}. ${t.id}`));
}
