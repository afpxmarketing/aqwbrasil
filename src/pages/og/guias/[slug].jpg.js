// Imagem de compartilhamento (1200x630) de cada guia: usada no og:image, no Discover e nas prévias de WhatsApp, X e Discord.
// Gerada no build com satori + resvg, a partir da capa do guia, do fundo padrão e das fontes do portal.
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { SITE, CATEGORIAS_GUIA } from '../../../../site.config.mjs';
import { todosGuias } from '../../../lib/util.js';

const raiz = process.cwd();
const ler = (p) => fs.readFile(path.join(raiz, p));
let cache;
async function base() {
  if (!cache) {
    const [eagle, inter, fundo] = await Promise.all([
      ler('public/api/fontes/EagleLake.ttf'),
      ler('public/api/fontes/Inter-Bold.ttf'),
      sharp(path.join(raiz, 'public/og-padrao.jpg')).resize(1200, 630, { fit: 'cover' }).modulate({ brightness: 0.22 }).blur(10).jpeg({ quality: 80 }).toBuffer(),
    ]);
    cache = { eagle, inter, fundo: `data:image/jpeg;base64,${fundo.toString('base64')}` };
  }
  return cache;
}

export async function getStaticPaths() {
  const lista = await todosGuias();
  return lista.map((g) => ({ params: { slug: g.id }, props: { g } }));
}

export async function GET({ props }) {
  const d = props.g.data;
  const { eagle, inter, fundo } = await base();
  let capa = null;
  if (d.capa && d.capa.startsWith('/')) {
    try {
      const buf = await sharp(path.join(raiz, 'public', d.capa)).resize({ height: 520, width: 420, fit: 'inside' }).png().toBuffer();
      const m = await sharp(buf).metadata();
      capa = { src: `data:image/png;base64,${buf.toString('base64')}`, w: m.width, h: m.height };
    } catch { capa = null; }
  }
  const cat = CATEGORIAS_GUIA[d.categoria]?.nome || 'Guia';
  const titulo = d.titulo.length > 90 ? d.titulo.slice(0, 87) + '…' : d.titulo;
  const h = (type, style, children) => ({ type, props: { style, children } });
  const arvore = h('div', { width: 1200, height: 630, display: 'flex', backgroundColor: '#0B0B0D', backgroundImage: `url(${fundo})`, backgroundSize: '1200px 630px', fontFamily: 'Inter' }, [
    h('div', { display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '56px 0 56px 64px', width: capa ? 720 : 1072, height: 630, boxSizing: 'border-box' }, [
      h('div', { display: 'flex', fontSize: 26, color: '#FF7135', textTransform: 'uppercase', letterSpacing: 2 }, `Guia · ${cat}`),
      h('div', { display: 'flex', fontFamily: 'Eagle Lake', fontSize: titulo.length > 45 ? 50 : 60, lineHeight: 1.2, color: '#E4B94E' }, titulo),
      h('div', { display: 'flex', fontSize: 28, color: '#39D8FF' }, `${SITE.nome} · aqwbrasil.com.br`),
    ]),
    capa ? h('div', { display: 'flex', alignItems: 'center', justifyContent: 'center', width: 480, height: 630 }, [
      { type: 'img', props: { src: capa.src, width: capa.w, height: capa.h, style: { borderRadius: 16, border: '3px solid #E4B94E' } } },
    ]) : null,
  ].filter(Boolean));
  const svg = await satori(arvore, {
    width: 1200, height: 630,
    fonts: [{ name: 'Inter', data: inter, weight: 700, style: 'normal' }, { name: 'Eagle Lake', data: eagle, weight: 400, style: 'normal' }],
  });
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: 1200 } }).render().asPng();
  const jpg = await sharp(png).jpeg({ quality: 82 }).toBuffer();
  return new Response(jpg, { headers: { 'Content-Type': 'image/jpeg' } });
}
