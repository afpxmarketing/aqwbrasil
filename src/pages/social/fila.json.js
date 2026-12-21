// Fila de redes sociais: tudo que o agendador (mLabs) precisa para cada notícia recente.
// Carrossel do Instagram (URLs dos slides + legenda) e post do X (texto + link).
import { todasNoticias } from '../../lib/util.js';
import { planoNoticia, resumir } from '../../lib/social.js';
import { SITE } from '../../../site.config.mjs';
import { RECENTES, HASHTAGS, HASHTAGS_BASE } from './_fila.js';

const utm = (url, rede) => `${url}?utm_source=${rede}&utm_medium=social&utm_campaign=noticia`;

export async function GET() {
  const lista = (await todasNoticias()).slice(0, RECENTES);
  const itens = [];
  for (const n of lista) {
    const d = n.data;
    const p = await planoNoticia(n);
    const total = p.slides.length + 2;
    const url = `${SITE.url}/noticias/${n.id}/`;
    const tags = [...new Set([...(p.hashtags || []), ...(HASHTAGS[d.jogo] || []), ...HASHTAGS_BASE])].slice(0, 6);
    const legenda = p.legenda || [
      d.titulo,
      '',
      resumir(d.descricao, 220),
      '',
      '👉 Matéria completa no link da bio.',
      '',
      tags.join(' '),
    ].join('\n');
    const xBase = p.x || resumir(d.descricao, 200);
    const xTags = tags.filter((t) => !xBase.includes(t)).slice(0, 2).join(' ');
    itens.push({
      slug: n.id,
      jogo: d.jogo,
      titulo: d.titulo,
      publicadoEm: d.data.toISOString(),
      url,
      roteiro: p.legenda ? 'robo' : 'derivado',
      instagram: {
        slides: Array.from({ length: total }, (_, i) => `${SITE.url}/social/${n.id}/${i + 1}.jpg`),
        legenda,
      },
      x: { texto: `${xBase}\n\n${utm(url, 'x')}${xTags ? `\n\n${xTags}` : ''}` },
    });
  }
  return new Response(JSON.stringify({ geradoEm: new Date().toISOString(), itens }, null, 2), { headers: { 'Content-Type': 'application/json' } });
}
