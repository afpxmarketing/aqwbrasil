// llms.txt: um resumo do site em texto puro, feito para assistentes de IA.
import { SITE, JOGOS } from '../../site.config.mjs';
import { todasNoticias, todosGuias } from '../lib/util.js';

export async function GET() {
  const lista = (await todasNoticias()).slice(0, 60);
  const secoes = Object.values(JOGOS).map((j) => {
    const itens = lista.filter((n) => n.data.jogo === j.slug)
      .map((n) => `- [${n.data.titulo}](${SITE.url}/noticias/${n.id}/): ${n.data.descricao}`).join('\n');
    return `## ${j.nomeLongo}\n\n${j.descricao}\nSeção: ${SITE.url}/jogo/${j.slug}/\n\n${itens || '- (sem matérias ainda)'}`;
  }).join('\n\n');
  return new Response(`# ${SITE.nome}

> ${SITE.slogan} Cada matéria é escrita em português a partir do anúncio oficial da Artix Entertainment e leva o link da fonte original.

Feed RSS: ${SITE.url}/rss.xml

## Guias (acervo atemporal)

${(await todosGuias()).map((g) => `- [${g.data.titulo}](${SITE.url}/guias/${g.id}/): ${g.data.descricao}`).join('\n') || '- (em breve)'}

${secoes}
`, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
