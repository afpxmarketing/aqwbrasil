// =============================================================
//  RETRATO DO PERSONAGEM — "print" da charpage para o Avaliador
//  Abre o player oficial do personagem (characterB.swf) com o Ruffle
//  num navegador headless, tira um print e converte para WebP.
//
//  Modo fila (GitHub Actions): com BILHETE no ambiente, pega a fila em
//  /api/retrato.php, tira os prints e envia cada um de volta ao site.
//  Modo teste: node robo/retrato.mjs NICK[,NICK...]  (salva em retratos/)
// =============================================================
import fs from 'node:fs/promises';
import { chromium } from 'playwright';
import sharp from 'sharp';

const UA = 'AQWBRASIL-avaliador/1.0 (+https://aqwbrasil.com.br)';
const SITE = process.env.SITE_URL || 'https://aqwbrasil.com.br';
const BILHETE = process.env.BILHETE || '';
const FUNDO = '#FEF0C1';
const LIMITE_MS = 14 * 60 * 1000;
const inicio = Date.now();

async function dadosDoPlayer(nick) {
  const r = await fetch('https://account.aq.com/CharPage?id=' + encodeURIComponent(nick), { headers: { 'user-agent': UA } });
  if (!r.ok) return null;
  const html = await r.text();
  const swf = (html.match(/https?:\/\/game\.aq\.com\/[^"'\s]*chardetail\/[^"'\s]*\.swf[^"'\s]*/i) || [])[0];
  const fv = html.match(/flashvars\s*[=:]\s*["'`]([^"'`]+)["'`]/i) || html.match(/name=["']flashvars["']\s+value=["']([^"']+)["']/i)
    || html.match(/parameters\s*[=:]\s*["'`]([^"'`]+)["'`]/i);
  if (!swf || !fv) return null;
  return { swf, flashvars: fv[1].replace(/&amp;/g, '&') };
}

const pagina = (d) => `<!doctype html><html><head><style>html,body{margin:0;background:${FUNDO}}#p{width:715px;height:455px}</style></head><body><div id="p"></div>
<script>window.RufflePlayer={config:{autoplay:'on',unmuteOverlay:'hidden',splashScreen:false,contextMenu:'off',letterbox:'off',scale:'showAll',quality:'high',backgroundColor:'${FUNDO}',warnOnUnsupportedContent:false,preferredRenderer:'canvas'}};</script>
<script src="https://unpkg.com/@ruffle-rs/ruffle"></script>
<script>window.addEventListener('load',function(){var pl=window.RufflePlayer.newest().createPlayer();pl.style.width='715px';pl.style.height='455px';document.getElementById('p').appendChild(pl);
pl.load({url:${JSON.stringify(d.swf)},parameters:${JSON.stringify(d.flashvars)},base:'https://game.aq.com/game/gamefiles/',allowScriptAccess:true}).then(function(){window.pronto=1}).catch(function(e){window.erro=String(e)});});</script></body></html>`;

async function tirarPrint(navegador, nick) {
  const d = await dadosDoPlayer(nick);
  if (!d) return null;
  const ctx = await navegador.newContext({ viewport: { width: 715, height: 455 }, deviceScaleFactor: 1.5 });
  const pg = await ctx.newPage();
  // Os arquivos do jogo não mandam cabeçalho CORS: o navegador do robô adiciona.
  await pg.route(/game\.aq\.com/, async (route) => {
    try {
      const resp = await route.fetch();
      await route.fulfill({ response: resp, headers: { ...resp.headers(), 'access-control-allow-origin': '*' } });
    } catch { await route.abort(); }
  });
  try {
    await pg.setContent(pagina(d), { waitUntil: 'load' });
    await pg.waitForFunction(() => window.pronto || window.erro, null, { timeout: 30000 }).catch(() => {});
    if (await pg.evaluate(() => window.erro)) return null;
    await pg.waitForTimeout(9000);
    const png = await pg.locator('#p').screenshot({ type: 'png' });
    // Corta as faixas vazias da cor de fundo e converte para WebP.
    return await sharp(png).trim({ background: FUNDO, threshold: 12 }).resize({ width: 960, withoutEnlargement: true }).webp({ quality: 84 }).toBuffer();
  } finally { await ctx.close(); }
}

const api = (q, opt) => fetch(`${SITE}/api/retrato.php?bilhete=${encodeURIComponent(BILHETE)}&${q}`, { headers: { 'user-agent': UA, ...(opt?.headers || {}) }, ...opt });

const navegador = await chromium.launch();
try {
  if (BILHETE) {
    const feitos = new Set();
    while (Date.now() - inicio < LIMITE_MS) {
      const r = await api('fila=1');
      if (!r.ok) { console.log(`fila: HTTP ${r.status}`); break; }
      const nicks = (await r.json()).nicks.filter((n) => !feitos.has(n.chave));
      if (!nicks.length) break;
      for (const n of nicks) {
        feitos.add(n.chave);
        const img = await tirarPrint(navegador, n.nome).catch((e) => { console.log(`${n.nome}: ${e.message}`); return null; });
        if (!img) { console.log(`${n.nome}: sem print`); await api(`nick=${encodeURIComponent(n.chave)}&falhou=1`, { method: 'POST' }); continue; }
        const e = await api(`nick=${encodeURIComponent(n.chave)}`, { method: 'POST', body: img, headers: { 'content-type': 'image/webp' } });
        console.log(`${n.nome}: ${img.length} bytes, envio HTTP ${e.status}`);
      }
    }
    await api('fim=1', { method: 'POST' });
  } else {
    await fs.mkdir('retratos', { recursive: true });
    for (const nick of process.argv.slice(2).flatMap((n) => n.split(',')).map((n) => n.trim()).filter(Boolean)) {
      const img = await tirarPrint(navegador, nick);
      if (!img) { console.log(`${nick}: sem print`); continue; }
      const arq = `retratos/${nick.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.webp`;
      await fs.writeFile(arq, img);
      console.log(`${nick}: ${arq} (${img.length} bytes)`);
    }
  }
} finally { await navegador.close(); }
