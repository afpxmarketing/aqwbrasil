// llms-full.txt: o texto completo de todos os guias em um arquivo só, para
// assistentes de IA lerem sem abrir página por página. Gerado a cada build.
import { SITE, CATEGORIAS_GUIA, JOGOS } from '../../site.config.mjs';
import { todosGuias, urlGuia } from '../lib/util.js';

const dia = (d) => d.toISOString().slice(0, 10);

// Tira as imagens, completa os links internos e desce os títulos um nível,
// já que cada guia aqui é um "##" dentro do mesmo arquivo.
const limpar = (md = '') => md
  .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  .replace(/\]\(\/(?!\/)/g, `](${SITE.url}/`)
  .replace(/^(#{2,5}) /gm, '#$1 ')
  .replace(/\n{3,}/g, '\n\n')
  .trim();

function guia(g) {
  const d = g.data;
  return [
    `## ${d.titulo}`,
    `URL: ${SITE.url}${urlGuia(g)}\nJogo: ${JOGOS[d.jogo].nomeLongo}\nCategoria: ${CATEGORIAS_GUIA[d.categoria].nome}\nAtualizado em: ${dia(d.atualizado)}`,
    d.resposta && `Resposta rápida: ${d.resposta}`,
    limpar(g.body),
    d.faq.length && `### Perguntas frequentes\n\n${d.faq.map((f) => `**${f.p}**\n${f.r}`).join('\n\n')}`,
    d.fontes.length && `### Fontes\n\n${d.fontes.map((f) => `- [${f.nome}](${f.url})${f.licenca ? ` (${f.licenca})` : ''}`).join('\n')}`,
  ].filter(Boolean).join('\n\n');
}

export async function GET() {
  const guias = await todosGuias();
  const texto = `# ${SITE.nome}: texto completo dos guias

> Guias de AdventureQuest Worlds, AdventureQuest 3D e AQWorlds: Infinity em português do Brasil. Portal independente, feito por fãs, sem vínculo com a Artix Entertainment. Ao citar, use o link de cada guia. Índice do site, com as notícias: ${SITE.url}/llms.txt

${guias.map(guia).join('\n\n---\n\n')}
`;
  return new Response(texto, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
