// =============================================================
//  RETRATO DO PERSONAGEM — "print" da charpage para o Avaliador
//  Abre o player oficial do personagem (characterB.swf) com o Ruffle
//  num navegador headless, tira um print PNG e (opcional) envia ao site.
//  Uso: node robo/retrato.mjs NICK [NICK...]   (salva em retratos/)
//  Com AVALIADOR_TOKEN e ENVIAR=1, envia para /api/retrato.php.
// =============================================================
import fs from 'node:fs/promises';
import { chromium } from 'playwright';

const UA = 'AQWBRASIL-avaliador/1.0 (+https://aqwbrasil.com.br)';
const nicks = process.argv.slice(2).flatMap((n) => n.split(',')).map((n) => n.trim()).filter(Boolean);

async function dadosDoPlayer(nick) {
  const r = await fetch('https://account.aq.com/CharPage?id=' + encodeURIComponent(nick), { headers: { 'user-agent': UA } });
  const html = await r.text();
  const swf = (html.match(/https?:\/\/game\.aq\.com\/[^"'\s]*chardetail\/[^"'\s]*\.swf[^"'\s]*/i) || [])[0];
  const fv = html.match(/flashvars\s*[=:]\s*["'`]([^"'`]+)["'`]/i) || html.match(/name=["']flashvars["']\s+value=["']([^"']+)["']/i)
    || html.match(/parameters\s*[=:]\s*["'`]([^"'`]+)["'`]/i);
  if (!swf || !fv) return null;
  return { swf, flashvars: fv[1].replace(/&amp;/g, '&') };
}

const pagina = (d) => `<!doctype html><html><head><style>html,body{margin:0;background:#FEF0C1}#p{width:600px;height:500px}</style></head><body><div id="p"></div>
<script>
window.RufflePlayer={config:{autoplay:'on',unmuteOverlay:'hidden',splashScreen:false,contextMenu:'off',letterbox:'off',scale:'showAll',quality:'high',backgroundColor:'#FEF0C1',warnOnUnsupportedContent:false,preferredRenderer:'canvas'}};
</script>
<script src="https://unpkg.com/@ruffle-rs/ruffle"></script>
<script>
window.addEventListener('load',function(){var pl=window.RufflePlayer.newest().createPlayer();pl.style.width='600px';pl.style.height='500px';document.getElementById('p').appendChild(pl);
pl.load({url:${JSON.stringify(d.swf)},parameters:${JSON.stringify(d.flashvars)},base:'https://game.aq.com/game/gamefiles/',allowScriptAccess:true}).then(function(){window.pronto=1}).catch(function(e){window.erro=String(e)});});
</script></body></html>`;

const navegador = await chromium.launch();
await fs.mkdir('retratos', { recursive: true });
for (const nick of nicks) {
  try {
    const d = await dadosDoPlayer(nick);
    if (!d) { console.log(`${nick}: sem player na charpage`); continue; }
    const ctx = await navegador.newContext({ viewport: { width: 600, height: 500 } });
    const pg = await ctx.newPage();
    let falhas = 0;
    // Os arquivos do jogo não mandam cabeçalho CORS: o navegador do robô adiciona.
    await pg.route(/game\.aq\.com/, async (route) => {
      try {
        const resp = await route.fetch();
        await route.fulfill({ response: resp, headers: { ...resp.headers(), 'access-control-allow-origin': '*' } });
      } catch { falhas++; await route.abort(); }
    });
    pg.on('console', (m) => { if (/error|panic/i.test(m.type() + m.text())) console.log(`  [${nick}] ${m.text().slice(0, 200)}`); });
    await pg.setContent(pagina(d), { waitUntil: 'load' });
    await pg.waitForFunction(() => window.pronto || window.erro, null, { timeout: 30000 }).catch(() => {});
    await pg.waitForTimeout(9000);
    const png = await pg.locator('#p').screenshot({ type: 'png' });
    const arq = `retratos/${nick.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
    await fs.writeFile(arq, png);
    console.log(`${nick}: ${arq} (${png.length} bytes, falhas de rede ${falhas}, erro ${await pg.evaluate(() => window.erro || '-')})`);
    await ctx.close();
  } catch (e) { console.log(`${nick}: ${e.message}`); }
}
await navegador.close();
