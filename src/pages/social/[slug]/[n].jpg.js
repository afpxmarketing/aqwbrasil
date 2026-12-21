// Slides do carrossel do Instagram de cada notícia recente (1080x1350).
// URL: /social/<slug>/<n>.jpg — a mLabs baixa daqui na hora de agendar.
import { todasNoticias } from '../../../lib/util.js';
import { planoNoticia, renderizar } from '../../../lib/social.js';
import { RECENTES } from '../_fila.js';

export async function getStaticPaths() {
  const lista = (await todasNoticias()).slice(0, RECENTES);
  const caminhos = [];
  for (const n of lista) {
    const plano = await planoNoticia(n);
    const total = plano.slides.length + 2;
    for (let i = 1; i <= total; i++) caminhos.push({ params: { slug: n.id, n: String(i) }, props: { plano, i } });
  }
  return caminhos;
}

export async function GET({ props }) {
  const jpg = await renderizar(props.plano, props.i);
  return new Response(jpg, { headers: { 'Content-Type': 'image/jpeg' } });
}
