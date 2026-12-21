// Motor das artes de redes sociais (carrosséis do Instagram, 1080x1350).
// Gera cada slide no build com satori + resvg, com as cores, fontes e o
// logotipo do portal. As fotos vêm da própria matéria: capa oficial e as
// imagens que o robô já baixou para /assets/conteudo/.
//
// O texto de cada slide vem de src/data/social/<slug>.json (escrito pelo
// robô robo/social.mjs). Se o arquivo não existir, o texto é montado a
// partir dos subtítulos da matéria, para nenhuma notícia ficar sem arte.
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { SITE, JOGOS } from '../../site.config.mjs';

export const L = 1080;
export const A = 1350;
const raiz = process.cwd();
const COR = {
  obsidian: '#0B0B0D', metal: '#1C1C20', stone: '#2C2C30', ouroEscuro: '#A87926', ouro: '#E4B94E',
  ouroClaro: '#FFE397', vermelho: '#AF1C17', texto: '#F3EAD6', prata: '#BDBDC2', arcano: '#126B85',
};

let base;
async function recursos() {
  if (!base) {
    const ler = (p) => fs.readFile(path.join(raiz, p));
    const [eagle, interB, interR, logo] = await Promise.all([
      ler('public/api/fontes/EagleLake.ttf'),
      ler('public/api/fontes/Inter-Bold.ttf'),
      ler('public/api/fontes/Inter-Regular.ttf'),
      sharp(path.join(raiz, 'public/assets/aqwbrasil-logo.webp')).resize({ width: 360 }).png().toBuffer(),
    ]);
    const lm = await sharp(logo).metadata();
    base = {
      fontes: [
        { name: 'Inter', data: interR, weight: 400, style: 'normal' },
        { name: 'Inter', data: interB, weight: 700, style: 'normal' },
        { name: 'Eagle Lake', data: eagle, weight: 400, style: 'normal' },
      ],
      logo: { src: uri(logo, 'png'), w: lm.width, h: lm.height },
    };
  }
  return base;
}

const uri = (buf, tipo = 'jpeg') => `data:image/${tipo};base64,${buf.toString('base64')}`;

// Lê uma imagem local (/assets/...) ou remota (capa oficial) e devolve o buffer.
const cacheImg = new Map();
export async function carregar(src) {
  if (!src) return null;
  if (cacheImg.has(src)) return cacheImg.get(src);
  let buf = null;
  try {
    if (src.startsWith('/')) buf = await fs.readFile(path.join(raiz, 'public', src));
    else {
      const r = await fetch(src, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'Mozilla/5.0 (aqwbrasil-social)' } });
      if (r.ok) buf = Buffer.from(await r.arrayBuffer());
    }
    if (buf) await sharp(buf).metadata(); // confirma que é imagem válida
  } catch { buf = null; }
  cacheImg.set(src, buf);
  return buf;
}

// Recorta para preencher a área (cover), com leve tratamento para combinar com o portal.
async function cobrir(buf, w, h, { escurecer = 1, desfocar = 0, posicao = 'attention' } = {}) {
  let s = sharp(buf).resize(w, h, { fit: 'cover', position: posicao });
  if (escurecer !== 1) s = s.modulate({ brightness: escurecer });
  if (desfocar) s = s.blur(desfocar);
  return uri(await s.jpeg({ quality: 86 }).toBuffer());
}

// Encaixa a imagem inteira (contain) sobre um fundo desfocado da própria imagem:
// nada de cortar item, personagem ou texto da arte oficial.
async function encaixar(buf, w, h) {
  const fundo = await sharp(buf).resize(Math.round(w / 4), Math.round(h / 4), { fit: 'cover' }).modulate({ brightness: 0.35 }).blur(6).resize(w, h).jpeg({ quality: 70 }).toBuffer();
  const frente = await sharp(buf).resize(w, h, { fit: 'inside', withoutEnlargement: false }).png().toBuffer();
  const fm = await sharp(frente).metadata();
  const out = await sharp(fundo).composite([{ input: frente, left: Math.round((w - fm.width) / 2), top: Math.round((h - fm.height) / 2) }]).jpeg({ quality: 86 }).toBuffer();
  return uri(out);
}

const h = (type, style, children) => ({ type, props: { style, children } });
const img = (src, w, hh, style = {}) => ({ type: 'img', props: { src, width: w, height: hh, style: { width: w, height: hh, ...style } } });

function pilula(texto, cor) {
  return h('div', { display: 'flex', alignItems: 'center', gap: 12, padding: '10px 22px', borderRadius: 999, backgroundColor: '#0B0B0DD9', border: `2px solid ${cor}`, color: cor, fontSize: 26, fontWeight: 700, letterSpacing: 3, textTransform: 'uppercase' }, [
    h('div', { display: 'flex', width: 12, height: 12, borderRadius: 6, backgroundColor: cor }, ''),
    texto,
  ]);
}

function rodape(logo, n, total, deslize = true) {
  return h('div', { display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }, [
    img(logo.src, 180, Math.round(180 * logo.h / logo.w)),
    h('div', { display: 'flex', alignItems: 'center', gap: 18, color: COR.prata, fontSize: 26, fontWeight: 700 }, [
      `${n}/${total}`,
      deslize ? h('div', { display: 'flex', color: COR.ouroClaro, fontSize: 26, letterSpacing: 2 }, 'ARRASTE  →') : null,
    ].filter(Boolean)),
  ]);
}

function divisor() {
  return h('div', { display: 'flex', alignItems: 'center', gap: 14, width: '100%' }, [
    h('div', { display: 'flex', flex: 1, height: 2, backgroundImage: `linear-gradient(90deg, transparent, ${COR.ouroEscuro})` }, ''),
    h('div', { display: 'flex', width: 14, height: 14, transform: 'rotate(45deg)', backgroundColor: COR.ouro }, ''),
    h('div', { display: 'flex', flex: 1, height: 2, backgroundImage: `linear-gradient(90deg, ${COR.ouroEscuro}, transparent)` }, ''),
  ]);
}

const tamTitulo = (t, grande, medio, pequeno) => (t.length > 60 ? pequeno : t.length > 38 ? medio : grande);

async function desenhar(arvore) {
  const { fontes } = await recursos();
  const svg = await satori(arvore, { width: L, height: A, fonts: fontes });
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: L } }).render().asPng();
  return sharp(png).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
}

// ---------- Slides ----------

export async function slideCapa({ foto, selo, titulo, chamada, cor, total }) {
  const { logo } = await recursos();
  // A arte oficial costuma ser 16:9 e já traz texto: entra inteira, sem corte,
  // sobre um fundo desfocado dela mesma; o título fica embaixo, sem sobrepor.
  const FA = 820;
  const fundo = foto ? await encaixar(foto, L, FA) : null;
  return desenhar(h('div', { width: L, height: A, display: 'flex', flexDirection: 'column', backgroundColor: COR.obsidian, fontFamily: 'Inter', position: 'relative' }, [
    fundo ? img(fundo, L, FA, { position: 'absolute', top: 0, left: 0 }) : null,
    h('div', { display: 'flex', position: 'absolute', top: 0, left: 0, width: L, height: A, backgroundImage: `linear-gradient(180deg, #0B0B0D80 0%, #0B0B0D00 14%, #0B0B0D00 ${Math.round(FA / A * 100) - 14}%, #0B0B0D ${Math.round(FA / A * 100)}%, #0B0B0D 100%)` }, ''),
    h('div', { display: 'flex', position: 'absolute', top: 0, left: 0, width: L, height: A, border: `3px solid ${COR.ouroEscuro}`, boxSizing: 'border-box' }, ''),
    h('div', { display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: L, height: A, padding: '48px 64px 52px', boxSizing: 'border-box', position: 'relative' }, [
      h('div', { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }, [
        pilula(selo, cor),
        img(logo.src, 200, Math.round(200 * logo.h / logo.w)),
      ]),
      h('div', { display: 'flex', flexDirection: 'column', gap: 24 }, [
        h('div', { display: 'flex', fontFamily: 'Eagle Lake', fontSize: tamTitulo(titulo, 72, 62, 54), lineHeight: 1.18, color: COR.ouroClaro, textShadow: '0 4px 0 #331b0b, 0 6px 18px #000' }, titulo),
        chamada ? h('div', { display: 'flex', fontSize: 34, lineHeight: 1.4, color: COR.texto }, chamada) : null,
        divisor(),
        h('div', { display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: COR.prata, fontSize: 26, fontWeight: 700 }, [
          `1/${total}`,
          h('div', { display: 'flex', color: COR.ouroClaro, letterSpacing: 2 }, 'ARRASTE PARA LER  →'),
        ]),
      ].filter(Boolean)),
    ]),
  ].filter(Boolean)));
}

export async function slideConteudo({ foto, titulo, texto, n, total, cor }) {
  const { logo } = await recursos();
  const FW = L - 96, FH = 620;
  const quadro = foto ? await encaixar(foto, FW, FH) : null;
  const tamTexto = texto.length > 230 ? 36 : texto.length > 160 ? 39 : 42;
  return desenhar(h('div', { width: L, height: A, display: 'flex', flexDirection: 'column', alignItems: 'center', backgroundColor: COR.obsidian, backgroundImage: `radial-gradient(ellipse at 50% 0%, ${COR.arcano}55 0%, #0B0B0D00 55%), linear-gradient(180deg, ${COR.metal}, ${COR.obsidian})`, fontFamily: 'Inter', padding: '48px 48px 44px', boxSizing: 'border-box', border: `3px solid ${COR.ouroEscuro}` }, [
    quadro
      ? h('div', { display: 'flex', borderRadius: 8, border: `3px solid ${COR.ouro}`, boxShadow: '0 10px 30px #000', overflow: 'hidden' }, [img(quadro, FW - 6, FH - 6)])
      : h('div', { display: 'flex', height: 40 }, ''),
    h('div', { display: 'flex', flexDirection: 'column', flex: 1, width: '100%', padding: '40px 8px 0', gap: 22 }, [
      h('div', { display: 'flex', width: 90, height: 6, backgroundColor: cor, borderRadius: 3 }, ''),
      h('div', { display: 'flex', fontFamily: 'Eagle Lake', fontSize: tamTitulo(titulo, 58, 50, 44), lineHeight: 1.2, color: COR.ouroClaro }, titulo),
      h('div', { display: 'flex', fontSize: tamTexto, lineHeight: 1.45, color: COR.texto }, texto),
    ]),
    rodape(logo, n, total),
  ]));
}

export async function slideCta({ foto, titulo, total, cor }) {
  const { logo } = await recursos();
  const fundo = foto ? await cobrir(foto, L, A, { escurecer: 0.28, desfocar: 14 }) : null;
  return desenhar(h('div', { width: L, height: A, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', backgroundColor: COR.obsidian, fontFamily: 'Inter', position: 'relative' }, [
    fundo ? img(fundo, L, A, { position: 'absolute', top: 0, left: 0 }) : null,
    h('div', { display: 'flex', position: 'absolute', top: 0, left: 0, width: L, height: A, border: `3px solid ${COR.ouroEscuro}`, boxSizing: 'border-box' }, ''),
    h('div', { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 36, width: 900, position: 'relative' }, [
      img(logo.src, 360, Math.round(360 * logo.h / logo.w)),
      divisor(),
      h('div', { display: 'flex', fontFamily: 'Eagle Lake', fontSize: 64, lineHeight: 1.2, color: COR.ouroClaro, textAlign: 'center', justifyContent: 'center' }, 'Matéria completa no link da bio'),
      h('div', { display: 'flex', fontSize: 34, lineHeight: 1.45, color: COR.texto, textAlign: 'center', justifyContent: 'center' }, titulo),
      h('div', { display: 'flex', padding: '22px 48px', borderRadius: 8, border: `3px solid ${COR.ouro}`, backgroundImage: 'linear-gradient(#b52822, #8c100e 52%, #610b0b)', color: 'white', fontSize: 34, fontWeight: 700, letterSpacing: 1 }, 'Toque no link da bio  ↗'),
      h('div', { display: 'flex', fontSize: 28, color: COR.prata, textAlign: 'center', justifyContent: 'center' }, 'Siga o perfil e ative as notificações para não perder nenhuma novidade de Lore.'),
    ]),
    h('div', { display: 'flex', position: 'absolute', bottom: 44, left: 64, right: 64, justifyContent: 'space-between', color: COR.prata, fontSize: 24 }, [
      'aqwbrasil.com.br · portal de fãs, não oficial',
      h('div', { display: 'flex', color: cor, fontWeight: 700 }, `${total}/${total}`),
    ]),
  ].filter(Boolean)));
}

// ---------- Texto dos carrosséis ----------

const limpar = (s) => s
  .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  .replace(/\*\*|__|`/g, '')
  .replace(/\s+/g, ' ')
  .trim();

// Corta em frase inteira até o limite, sem deixar palavra pela metade.
export function resumir(s, max) {
  s = limpar(s);
  if (s.length <= max) return s;
  const frases = s.match(/[^.!?]+[.!?]+/g) || [s];
  let out = '';
  for (const f of frases) {
    if ((out + f).trim().length > max) break;
    out += f;
  }
  out = out.trim();
  if (!out) out = s.slice(0, max - 1).replace(/\s+\S*$/, '') + '…';
  return out;
}

// Monta o carrossel a partir dos subtítulos da matéria (usado quando o robô ainda não escreveu o texto).
export function derivar(corpo, dados) {
  const secoes = [];
  const partes = corpo.split(/^## +/m);
  for (const p of partes.slice(1)) {
    const [tit, ...resto] = p.split('\n');
    const bloco = resto.join('\n');
    const imagem = (bloco.match(/\/assets\/conteudo\/[^)\s]+/) || [])[0] || null;
    const itens = bloco.split('\n').filter((l) => /^\s*[-*] /.test(l)).map((l) => limpar(l.replace(/^\s*[-*] /, '')));
    const paragrafo = bloco.split(/\n\n+/).map((x) => x.trim()).find((x) => x && !x.startsWith('!') && !/^[-*] /.test(x) && !x.startsWith('|'));
    let texto = paragrafo ? resumir(paragrafo, 210) : '';
    if (itens.length && texto.length < 120) texto = (texto ? texto + ' ' : '') + itens.slice(0, 3).map((i) => '• ' + resumir(i, 70)).join(' ');
    if (texto) secoes.push({ titulo: limpar(tit).slice(0, 70), texto, imagem });
  }
  const lide = corpo.split(/\n\n+/).map((x) => x.trim()).find((x) => x && !x.startsWith('#') && !x.startsWith('!'));
  const slides = [];
  if (lide) slides.push({ titulo: 'O que aconteceu', texto: resumir(lide, 230), imagem: null });
  slides.push(...secoes.slice(0, 5));
  return {
    selo: JOGOS[dados.jogo]?.nome || 'Notícia',
    chamada: resumir(dados.descricao, 120),
    slides: slides.slice(0, 6),
  };
}

// Carrossel final de uma notícia: texto (robô ou derivado) + fotos resolvidas.
export async function planoNoticia(n) {
  const d = n.data;
  let roteiro = null;
  try { roteiro = JSON.parse(await fs.readFile(path.join(raiz, 'src/data/social', `${n.id}.json`), 'utf8')); } catch {}
  const derivado = derivar(n.body || '', d);
  const r = roteiro?.slides?.length ? roteiro : null;

  // Fotos disponíveis: capa oficial + imagens do corpo, na ordem.
  const corpoImgs = [...(n.body || '').matchAll(/\]\((\/assets\/conteudo\/[^)\s]+)\)/g)].map((m) => m[1]);
  const fotos = [d.imagem, ...corpoImgs].filter(Boolean);
  const capa = (await carregar(d.imagem)) || (await carregar(corpoImgs[0]));

  const brutos = r ? r.slides : derivado.slides;
  const usadas = new Set();
  const slides = [];
  for (let i = 0; i < brutos.length; i++) {
    const s = brutos[i];
    // imagem: número (0 = capa, 1.. = imagens do corpo) ou caminho; senão, a próxima foto ainda não usada.
    let src = typeof s.imagem === 'number' ? fotos[s.imagem] : s.imagem;
    if (!src || usadas.has(src)) src = fotos.find((f, k) => k > 0 && !usadas.has(f)) || fotos[i % Math.max(1, fotos.length)];
    usadas.add(src);
    slides.push({ titulo: s.titulo, texto: s.texto, foto: (await carregar(src)) || capa });
  }
  return {
    cor: JOGOS[d.jogo]?.cor || COR.ouro,
    selo: (r?.selo || derivado.selo).slice(0, 28),
    titulo: r?.tituloCapa || d.titulo,
    chamada: r?.chamada || derivado.chamada,
    capa,
    slides,
    legenda: r?.legenda || null,
    x: r?.x || null,
    hashtags: r?.hashtags || null,
  };
}

export async function renderizar(plano, n) {
  const total = plano.slides.length + 2;
  if (n === 1) return slideCapa({ foto: plano.capa, selo: plano.selo, titulo: plano.titulo, chamada: plano.chamada, cor: plano.cor, total });
  if (n === total) return slideCta({ foto: plano.capa, titulo: plano.titulo, total, cor: plano.cor });
  const s = plano.slides[n - 2];
  return slideConteudo({ foto: s.foto, titulo: s.titulo, texto: s.texto, n, total, cor: plano.cor });
}

export { SITE };
