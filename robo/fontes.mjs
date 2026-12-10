// Onde o robô procura notícias. Cada fonte tem uma página de listagem
// e um padrão que reconhece o link de cada post individual.
// Se a Artix mudar o formato das URLs, é só ajustar o "padrao".

export const FONTES = [
  {
    id: 'aqw-design-notes',
    jogo: 'aqw',
    listagem: 'https://www.aq.com/gamedesignnotes/',
    // ex.: /gamedesignnotes/aqw-frostvalgifting2026-4dec26-10545
    padrao: /^https?:\/\/(www\.)?aq\.com\/gamedesignnotes\/(?!tag\/|date\/)[A-Za-z0-9_-]+-\d+\/?$/i,
  },
  {
    id: 'aq3d-news',
    jogo: 'aq3d',
    listagem: 'https://aq3d.com/news/',
    // ex.: /news/somehow-mort-gage-returned/
    padrao: /^https?:\/\/(www\.)?aq3d\.com\/news\/[a-z0-9][a-z0-9-]+\/?$/i,
  },
  {
    id: 'infinity-posts',
    jogo: 'infinity',
    listagem: 'https://aq2d.com/posts/',
    // ex.: /posts/aqworlds_infinity_android_apk
    padrao: /^https?:\/\/(www\.)?aq2d\.com\/posts\/[A-Za-z0-9_-]+\/?$/i,
  },
  {
    id: 'infinity-quick-posts',
    jogo: 'infinity',
    listagem: 'https://aq2d.com/quick-posts/',
    // ex.: /quick-posts/battleon-briefing-vol-21/
    padrao: /^https?:\/\/(www\.)?aq2d\.com\/quick-posts\/[A-Za-z0-9_-]+\/?$/i,
  },
];
