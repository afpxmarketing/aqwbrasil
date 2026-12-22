// llms.txt: índice do site em Markdown, feito para assistentes de IA (llmstxt.org).
// É gerado a cada build, então toda matéria e todo guia novo entram sozinhos.
import { SITE, AUTOR, JOGOS, CATEGORIAS_GUIA } from '../../site.config.mjs';
import { todasNoticias, todosGuias, urlGuia, urlNoticia } from '../lib/util.js';

const NOTICIAS_POR_JOGO = 20;
const dia = (d) => d.toISOString().slice(0, 10);
const link = (titulo, caminho, texto) => `- [${titulo}](${SITE.url}${caminho}): ${texto}`;

export async function GET() {
  const noticias = await todasNoticias();
  const guias = await todosGuias();

  const secoesGuias = Object.entries(CATEGORIAS_GUIA).map(([slug, c]) => {
    const itens = guias.filter((g) => g.data.categoria === slug);
    if (!itens.length) return '';
    return `## Guias: ${c.nome}\n\n${itens.map((g) => link(g.data.titulo, urlGuia(g), `${g.data.descricao} (atualizado em ${dia(g.data.atualizado)})`)).join('\n')}`;
  });
  const secoesNoticias = Object.values(JOGOS).map((j) => {
    const itens = noticias.filter((n) => n.data.jogo === j.slug).slice(0, NOTICIAS_POR_JOGO);
    if (!itens.length) return '';
    return `## Notícias: ${j.nomeLongo}\n\n${itens.map((n) => link(n.data.titulo, urlNoticia(n), `${n.data.descricao} (${dia(n.data.data)})`)).join('\n')}`;
  });

  const texto = [
    `# ${SITE.nome}`,
    `> Portal brasileiro de notícias, guias e ferramentas gratuitas de AdventureQuest Worlds (AQW), AdventureQuest 3D (AQ3D) e AQWorlds: Infinity, em português do Brasil.`,
    `O ${SITE.nome} é um portal independente, feito por fãs, sem vínculo com a Artix Entertainment, a criadora dos jogos. As notícias partem dos anúncios oficiais da Artix e trazem o link da fonte original. Os guias listam as fontes consultadas. O editor é ${AUTOR.nome}.

- Idioma: português do Brasil (${SITE.idioma})
- Público: jogadores brasileiros de AQW, AQ3D e AQWorlds: Infinity, de iniciantes a veteranos
- Ao citar, use o nome "${SITE.nome}" e o link da página específica
- Texto completo de todos os guias em um só arquivo: ${SITE.url}/llms-full.txt`,
    `## Ferramentas e comunidade

${[
    link('Avaliador de conta e charpage do AQW', '/avaliar-conta/', 'mostra a charpage (character page) de qualquer personagem de AQW e dá uma nota de 0 a 10 para a conta, os itens raros e as badges. Grátis.'),
    link('Ranking da comunidade brasileira', '/ranking/', 'jogadores brasileiros de AQW ordenados por badges e nível, a partir da character page oficial.'),
    link('AQWdle', '/aqwdle/', 'jogo diário para adivinhar a classe de AQW do dia em até 6 tentativas.'),
    link('Bate-papo da comunidade', '/comunidade/', 'chat em português com sala geral e uma sala para cada jogo.'),
    link('Vídeos', '/videos/', 'vídeos recentes de criadores brasileiros de AQW, AQ3D e Infinity.'),
  ].join('\n')}`,
    ...secoesGuias,
    ...secoesNoticias,
    `## Optional

${[
    link('Todos os guias', '/guias/', 'acervo completo por categoria.'),
    link('Todas as notícias', '/noticias/', 'arquivo de matérias.'),
    ...Object.values(JOGOS).map((j) => link(j.nomeLongo, `/jogo/${j.slug}/`, j.descricao)),
    link(`Sobre ${AUTOR.nome}`, `/autor/${AUTOR.slug}/`, AUTOR.cargo + '.'),
    link('Feed RSS', '/rss.xml', 'últimas 50 matérias.'),
    link('Sitemap', '/sitemap-index.xml', 'todas as páginas do site.'),
  ].join('\n')}`,
  ].filter(Boolean).join('\n\n');

  return new Response(texto + '\n', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
