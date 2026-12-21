import { SITE, PROVISORIO } from '../../site.config.mjs';

// Liberado para buscadores e para os robôs das IAs (ChatGPT, Claude,
// Perplexity, Gemini…): queremos ser citados como fonte.
export function GET() {
  if (PROVISORIO) {
    return new Response('User-agent: *\nDisallow: /\n', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }
  return new Response(`User-agent: *
Allow: /
Disallow: /admin/
Disallow: /social/
Disallow: /api/
Disallow: /conta/
Disallow: /entrar/
Disallow: /redefinir-senha/

User-agent: GPTBot
Allow: /
User-agent: OAI-SearchBot
Allow: /
User-agent: ChatGPT-User
Allow: /
User-agent: ClaudeBot
Allow: /
User-agent: Claude-SearchBot
Allow: /
User-agent: PerplexityBot
Allow: /
User-agent: Google-Extended
Allow: /
User-agent: Applebot-Extended
Allow: /

Sitemap: ${SITE.url}/sitemap-index.xml
Sitemap: ${SITE.url}/news-sitemap.xml
`, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
