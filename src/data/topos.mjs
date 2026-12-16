// Fundos aprovados para os topos internos; a home mantém sua composição própria.
export const ARTES_TOPO = {
  ldonator: { src: '/assets/ldonator-espada-20261210.webp', width: 1122, height: 1402 },
  artix: { src: '/assets/artix-salto-20261210.webp', width: 1103, height: 1426 },
  artixGuarda: { src: '/assets/artix-guard.webp', width: 1216, height: 1294 },
  bob: { src: '/assets/bobby.webp', width: 800, height: 464 },
};

const cena = (arquivo, principal, opcoes = {}) => ({
  fundo: `/assets/cenarios/aqw-classico/${arquivo}`,
  principal,
  formacao: 'dupla',
  bob: true,
  posicao: '50% 46%',
  posicaoMobile: '50% center',
  ...opcoes,
});

export const TOPOS = {
  aqw: cena('01-aqw-castelo', 'artixGuarda', { posicao: '50% 43%', posicaoMobile: '50% center' }),
  aq3d: cena('02-aq3d-greenguard', 'ldonator', { posicaoMobile: '55% center' }),
  infinity: cena('03-infinity-patio', 'artix', { posicaoMobile: '100% center' }),
  noticias: cena('04-noticias-battleon', 'ldonator'),
  guias: cena('05-guias-librarium', 'ldonator', { posicaoMobile: '60% center', formacao: 'biblioteca' }),
  videos: cena('06-videos-yulgar', 'bob', { formacao: 'mascote', bob: false, posicao: '50% 40%' }),
  aqwdle: cena('07-aqwdle-arcangrove', 'ldonator', { posicao: '50% 52%' }),
  ranking: cena('08-ranking-salao', 'ldonator', { formacao: 'trio', apoio: 'artix', posicaoMobile: '67% center' }),
  avaliar: cena('08-ranking-salao', 'artixGuarda', { formacao: 'trio', apoio: 'ldonator', posicaoMobile: '67% center' }),
  ldonator: cena('09-ldonator-lair', 'ldonator', { posicao: '45% 43%', posicaoMobile: '40% center' }),
  perdido: cena('02-aq3d-greenguard', 'bob', { formacao: 'mascote', bob: false }),
};
