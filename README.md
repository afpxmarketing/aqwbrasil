# AQWBRASIL

Portal de notícias de AdventureQuest Worlds, AQ3D e AQWorlds: Infinity em português, 100% automático.

## Como funciona

A cada 15 minutos o GitHub roda o robô (`.github/workflows/robo.yml`), de graça:

1. **Coleta.** Lê as listagens oficiais e descobre posts novos:
   - AQWorlds: https://www.aq.com/gamedesignnotes/
   - AQ3D: https://aq3d.com/news/
   - AQWorlds: Infinity: https://aq2d.com/posts/
2. **Extrai** título, data, autor, imagens e texto de cada post novo.
3. **Reescreve com IA (Claude).** Gera uma matéria original em português, com a voz do portal: lide, subtítulos, listas de recompensas e a seção "O que isso muda pra você". Também gera título e descrição otimizados para SEO, tags e um FAQ. A matéria não é tradução literal e sempre leva o link do anúncio oficial.
4. **Publica.** Salva a matéria em `src/content/noticias/`, gera o site e entrega no ramo `site`. A Hostinger (aqwbrasil.com.br) está ligada a esse ramo e publica sozinha.
5. **Avisa os buscadores.** Usa o IndexNow (Bing, que alimenta o ChatGPT Search e o Copilot, além de Yandex e outros) e o WebSub do Google para o feed RSS.

### SEO e IA já embutidos

- Sitemap normal (`/sitemap-index.xml`) e sitemap do Google Notícias (`/news-sitemap.xml`)
- Dados estruturados em cada matéria: `NewsArticle`, `FAQPage` e `BreadcrumbList`
- Feed RSS (`/rss.xml`) com hub WebSub
- `/llms.txt` com o índice do portal e `/llms-full.txt` com o texto completo dos guias, para assistentes de IA (gerados a cada build)
- `robots.txt` liberando os robôs do Google, Bing, ChatGPT, Claude, Perplexity e Gemini
- Página rápida (HTML estático), fontes hospedadas no próprio site e versão mobile

## Colocar no ar (uma vez só, cerca de 30 minutos)

### 1. Nome e domínio
Abra `site.config.mjs` e troque `nome` e `url` pelo nome e domínio definitivos. Todo o site lê desse arquivo.

### 2. GitHub
1. Crie uma conta em github.com e um repositório **público** (ex.: `aqwbrasil`). Em repositório público, o robô roda de graça sem limite de minutos.
2. Suba todos os arquivos desta pasta, inclusive a pasta oculta `.github`. O jeito mais fácil é pelo GitHub Desktop.

### 3. Chave da IA
1. Em https://console.anthropic.com crie uma API key e coloque créditos (US$ 5 rendem centenas de matérias).
2. No repositório, vá em **Settings → Secrets and variables → Actions → New repository secret**.
   - Nome: `ANTHROPIC_API_KEY`
   - Valor: a chave criada

### 4. Hospedagem (Hostinger)
O site já existe na Hostinger (aqwbrasil.com.br, conta u617833478). Para ligar a publicação automática:
1. No hPanel: **Sites → aqwbrasil.com.br → Avançado → Git**, conecte o GitHub (uma vez só).
2. Escolha este repositório, ramo **`site`**, pasta vazia (raiz). A cada push nesse ramo, a Hostinger publica.

### 5. Ligar o robô
**Actions → Robô de notícias → Run workflow.** Na primeira rodada ele publica os 3 posts mais recentes de cada fonte e marca os mais antigos como vistos, para não encher o portal de uma vez. Daí em diante, roda sozinho a cada 15 minutos.

### 6. Domínio
O aqwbrasil.com.br foi registrado na Hostinger e o DNS já aponta para o site. Domínio .com.br novo precisa da verificação por SMS no hPanel (Domínios → aqwbrasil.com.br) antes de abrir.

### 7. Buscadores (para aparecer rápido)
- **Google Search Console:** adicione o domínio e envie `sitemap-index.xml` e `news-sitemap.xml`.
- **Bing Webmaster Tools:** importe o site direto do Search Console (1 clique). É o que alimenta o ChatGPT e o Copilot.
- **Google Notícias:** cadastre o portal no Publisher Center.

## Design e assinatura

- O visual segue o **AQWBRASIL Design System v2**: `src/styles/tokens.css` e `src/styles/imagery.css` (copiados do pacote) e `src/styles/portal.css` (extensões do portal, com as decisões registradas no topo do arquivo).
- Cada jogo usa uma ambientação: AQWorlds = Ember, AQ3D = Arcane, AQW Infinity = Holy. As artes e cores de cada um ficam em `site.config.mjs` (`JOGOS`).
- Todas as matérias são assinadas por **Ldonator** (bloco `AUTOR` em `site.config.mjs`), com página de autor em `/autor/ldonator/`. O Google também recebe o Ldonator como autor (dado estruturado `Person`).
- As artes ficam em `public/assets/`.

## Ajustes do dia a dia

| Quero… | Onde mexo |
|---|---|
| Mudar bio, cargo ou avatar do Ldonator | `site.config.mjs`, bloco `AUTOR` |
| Mudar o tom das matérias | `robo/reescrever.mjs`, bloco `VOZ` |
| Mudar a frequência | `.github/workflows/robo.yml`, linha `cron` |
| Adicionar uma fonte nova | `robo/fontes.mjs` |
| Corrigir ou apagar uma matéria | edite ou apague o arquivo em `src/content/noticias/` (o site se atualiza sozinho) |
| Ver o que o robô encontraria, sem publicar | `node robo/coletar.mjs --teste` |
| Trocar o modelo de IA | em Settings → Variables, crie `CLAUDE_MODEL` |

## Custos

- GitHub: R$ 0 (repositório público). Hospedagem: já incluída no plano Business da Hostinger
- IA: uns centavos por matéria
- Domínio aqwbrasil.com.br: R$ 39,99 no 1º ano, R$ 64,99 nos seguintes

## Bom saber

- O agendamento do GitHub pode atrasar alguns minutos em horário de pico.
- O robô reconhece os posts pelo formato das URLs oficiais. Se a Artix mudar esse formato, ajuste o `padrao` em `robo/fontes.mjs`. Quando uma notícia falha 3 vezes, o robô desiste dela e segue com as outras.
- As imagens são carregadas direto dos servidores da Artix, com crédito. Se alguma não carregar, o site mostra um fundo na cor do jogo no lugar.
- Portal de fãs, sem vínculo com a Artix Entertainment. Marcas e imagens pertencem a ela.
