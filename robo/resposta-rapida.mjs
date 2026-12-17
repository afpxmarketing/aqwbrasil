// =============================================================
//  RESPOSTA RÁPIDA DOS GUIAS ANTIGOS
//  Guias escritos antes do campo "resposta" ganham, aos poucos, a resposta
//  direta de 2 a 3 frases que abre o guia (formato que o Google e as IAs citam).
//  A IA lê só o próprio guia: não entra fato novo.
//  Uso: node robo/resposta-rapida.mjs      RESPOSTAS_POR_RODADA=10 (padrão)
// =============================================================

import fs from 'node:fs/promises';
import path from 'node:path';

const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const PASTA = path.join(RAIZ, 'src/content/guias');
const POR_RODADA = Number(process.env.RESPOSTAS_POR_RODADA || 10);
const MODELO = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';

const saida = async (n) => {
  if (process.env.GITHUB_OUTPUT) await fs.appendFile(process.env.GITHUB_OUTPUT, `respostas=${n}\n`);
};

async function main() {
  if (!process.env.ANTHROPIC_API_KEY) { console.log('ANTHROPIC_API_KEY não configurada.'); return saida(0); }
  const arquivos = (await fs.readdir(PASTA)).filter((f) => f.endsWith('.md'));
  const sem = [];
  for (const f of arquivos) {
    const txt = await fs.readFile(path.join(PASTA, f), 'utf8');
    if (!/^resposta: /m.test(txt.split('\n---\n')[0])) sem.push({ f, txt });
  }
  console.log(`${sem.length} guia(s) sem resposta rápida; fazendo ${Math.min(sem.length, POR_RODADA)}.`);
  let feitos = 0;
  for (const { f, txt } of sem.slice(0, POR_RODADA)) {
    try {
      const fim = txt.indexOf('\n---\n', 4);
      const fm = txt.slice(0, fim);
      const corpo = txt.slice(fim + 5);
      const titulo = JSON.parse((fm.match(/^titulo: (.*)$/m) || [, '""'])[1]);
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({
          model: MODELO, max_tokens: 400,
          system: 'Você é o editor do AQWBRASIL. Escreva a RESPOSTA RÁPIDA que abre um guia de AdventureQuest Worlds: 2 a 3 frases, no máximo 60 palavras, em português do Brasil, que respondem sozinhas à pergunta do título. Use SOMENTE fatos que estão no guia. Nomes de itens, classes e mapas em inglês. Sem markdown, sem aspas, sem começar com "Neste guia". Responda só com o texto.',
          messages: [{ role: 'user', content: `Título: ${titulo}\n\nGuia:\n${corpo.slice(0, 20000)}` }],
        }),
      });
      if (!r.ok) throw new Error(`API ${r.status}`);
      const d = await r.json();
      const resposta = d.content.map((b) => b.text || '').join('').replace(/\s+/g, ' ').trim();
      if (resposta.length < 40 || resposta.length > 600) throw new Error('resposta fora do tamanho');
      const novoFm = fm.replace(/^(descricao: .*)$/m, `$1\nresposta: ${JSON.stringify(resposta)}`)
        .replace(/^atualizado: .*$/m, `atualizado: ${JSON.stringify(new Date().toISOString())}`);
      await fs.writeFile(path.join(PASTA, f), novoFm + txt.slice(fim));
      feitos++;
      console.log(`✓ ${f}`);
    } catch (e) { console.error(`✗ ${f}: ${e.message}`); }
  }
  await saida(feitos);
}

main().catch(async (e) => { console.error(e); await saida(0); });
