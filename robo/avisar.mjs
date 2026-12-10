// Depois que o site novo está no ar, avisa os buscadores:
//  • IndexNow → Bing (que alimenta ChatGPT Search e Copilot), Yandex, Naver, Seznam
//  • WebSub   → hub do Google para o feed RSS (descoberta rápida do feed)
// O Google lê também o sitemap e o news-sitemap (cadastrados uma vez no Search Console).

import fs from 'node:fs/promises';
import { SITE, PROVISORIO } from '../site.config.mjs';

const ler = async (f) => JSON.parse(await fs.readFile(new URL(f, import.meta.url), 'utf8').catch(() => '[]'));
const novas = [...(await ler('./novas.json')), ...(await ler('./novas-videos.json')), ...(await ler('./novas-guias.json'))];
if (PROVISORIO) {
  console.log('Endereço provisório: buscadores não são avisados.');
  process.exit(0);
}
if (!novas.length) {
  console.log('Nada novo para avisar.');
  process.exit(0);
}

const host = new URL(SITE.url).host;
const urls = [...novas.map((p) => SITE.url + p), `${SITE.url}/`, `${SITE.url}/rss.xml`];

const r1 = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'content-type': 'application/json; charset=utf-8' },
  body: JSON.stringify({
    host,
    key: SITE.indexNowKey,
    keyLocation: `${SITE.url}/${SITE.indexNowKey}.txt`,
    urlList: urls,
  }),
}).catch((e) => ({ status: e.message }));
console.log(`IndexNow: ${r1.status} (${urls.length} URLs)`);

const r2 = await fetch('https://pubsubhubbub.appspot.com/', {
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ 'hub.mode': 'publish', 'hub.url': `${SITE.url}/rss.xml` }),
}).catch((e) => ({ status: e.message }));
console.log(`WebSub (Google): ${r2.status}`);
