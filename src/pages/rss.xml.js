import rss from '@astrojs/rss';
import { SITE, JOGOS } from '../../site.config.mjs';
import { todasNoticias } from '../lib/util.js';

export async function GET(context) {
  const lista = (await todasNoticias()).slice(0, 50);
  return rss({
    title: SITE.nome,
    description: SITE.slogan,
    site: context.site,
    xmlns: { atom: 'http://www.w3.org/2005/Atom' },
    customData: `<language>pt-br</language><atom:link href="https://pubsubhubbub.appspot.com/" rel="hub"/><atom:link href="${SITE.url}/rss.xml" rel="self" type="application/rss+xml"/>`,
    items: lista.map((n) => ({
      title: n.data.titulo,
      description: n.data.descricao,
      pubDate: n.data.data,
      link: `/noticias/${n.id}/`,
      categories: [JOGOS[n.data.jogo].nomeLongo, ...n.data.tags],
    })),
  });
}
