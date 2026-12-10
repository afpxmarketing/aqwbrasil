// =============================================================
//  CONFIGURAÇÃO DO PORTAL — mude aqui nome, domínio e textos.
//  Tudo no site e no robô lê deste arquivo.
// =============================================================

export const SITE = {
  nome: 'AQWBRASIL',
  slogan: 'Notícias de AdventureQuest Worlds, AQ3D e AQWorlds: Infinity em português, assim que saem.',
  // Domínio, sem barra no fim. Enquanto for o endereço provisório da
  // Hostinger (*.hostingersite.com), o site fica fora do Google (noindex).
  url: 'https://aqwbrasil.com.br',
  idioma: 'pt-BR',
  // Chave do IndexNow (Bing, Yandex, Naver, Seznam…). O arquivo
  // public/<chave>.txt precisa existir com o mesmo conteúdo.
  indexNowKey: 'c89a3c7d3ef621d425d01e01053ae23b',
  redes: {
    // Preencha quando criar os perfis. Vazio = não aparece no site.
    instagram: '',
    youtube: '',
    discord: '',
    x: '',
  },
};

export const PROVISORIO = SITE.url.includes('.hostingersite.com');

// Quem assina todas as matérias.
export const AUTOR = {
  nome: 'Ldonator',
  slug: 'ldonator',
  cargo: 'Editor-chefe do AQWBRASIL',
  bio: 'Jogador de AdventureQuest desde sempre e editor do AQWBRASIL. Acompanha cada Design Note, release e evento de Lore para trazer as novidades em português, com o que realmente importa para quem joga.',
  avatar: '/assets/ldonator-avatar.webp',
  retrato: '/assets/ldonator.webp',
};

// Os jogos cobertos. "slug" vira a URL da seção (/jogo/aqw/).
// "ambiente" é a variante de fundo do design system (ember / arcane / holy).
export const JOGOS = {
  aqw: {
    slug: 'aqw',
    nome: 'AQWorlds',
    nomeLongo: 'AdventureQuest Worlds',
    descricao: 'Design Notes, eventos, lançamentos semanais e novidades de AdventureQuest Worlds explicados em português.',
    ambiente: 'ember',
    cor: '#FF7135',
    arteHero: '/assets/necromancer-dragon.webp',
    cena: '/assets/cenarios/ember',
    arteCard: '/assets/artix-strike.webp',
    heroLargo: true,
  },
  aq3d: {
    slug: 'aq3d',
    nome: 'AQ3D',
    nomeLongo: 'AdventureQuest 3D',
    descricao: 'Atualizações, classes, itens e eventos de AdventureQuest 3D em português, direto das notícias oficiais.',
    ambiente: 'arcane',
    cor: '#39D8FF',
    arteHero: '/assets/necromancer-air.webp',
    cena: '/assets/cenarios/arcane',
    arteCard: '/assets/necromancer-guard.webp',
    heroLargo: false,
  },
  infinity: {
    slug: 'infinity',
    nome: 'AQW Infinity',
    nomeLongo: 'AQWorlds: Infinity',
    descricao: 'Tudo sobre AQWorlds: Infinity (AQ2D): builds alpha, testes, guias de classes e novidades do desenvolvimento.',
    ambiente: 'holy',
    cor: '#FFCF57',
    arteHero: '/assets/artix-air.webp',
    cena: '/assets/cenarios/holy',
    arteCard: '/assets/artix-guard.webp',
    heroLargo: false,
  },
};
