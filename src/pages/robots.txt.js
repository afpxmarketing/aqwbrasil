import { SITE, PROVISORIO } from '../../site.config.mjs';

// Liberado para buscadores e para os robôs das IAs (ChatGPT, Claude,
// Perplexity, Gemini…): queremos ser citados como fonte.
const ROBOS_IA = [
  'GPTBot', 'OAI-SearchBot', 'ChatGPT-User',
  'ClaudeBot', 'Claude-SearchBot', 'Claude-User',
  'PerplexityBot', 'Perplexity-User',
  'Google-Extended', 'Applebot-Extended',
];

export function GET() {
  if (PROVISORIO) {
    return new Response('User-agent: *\nDisallow: /\n', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }
  // Um robô citado pelo nome ignora o grupo "*", então os bloqueios precisam
  // estar no mesmo grupo que ele. Por isso é um grupo só para todos.
  return new Response(`User-agent: *
${ROBOS_IA.map((r) => `User-agent: ${r}`).join('\n')}
Allow: /
Disallow: /admin/
Disallow: /social/
Disallow: /api/
Disallow: /conta/
Disallow: /entrar/
Disallow: /redefinir-senha/

Sitemap: ${SITE.url}/sitemap-index.xml
Sitemap: ${SITE.url}/news-sitemap.xml
`, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
