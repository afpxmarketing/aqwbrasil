---
titulo: "AQWorlds Infinity: checklist de progresso mostra o que falta"
descricao: "Artix divulga o Progress Update Checklist de AQWorlds: Infinity: combate, quests e housing em 100%, Book of Lore e Upgrade Screen em 0% e mobile em andamento."
data: "2026-12-10T11:43:36.856Z"
dataOriginal: "2026-01-27T15:00:00.000Z"
jogo: "infinity"
fonteUrl: "https://aq2d.com/posts/aqworlds_infinity_progress"
fonteTitulo: "Progress Update Checklist"
imagem: "https://www.artix.com/media/6011/progress-update.png"
imagemAlt: "Imagem do Progress Update Checklist de AQWorlds: Infinity divulgado pela Artix"
tags: ["aqworlds infinity","progress update","checklist","power gems","spellstone","mobile"]
faq: [{"p":"AQWorlds: Infinity já tem data de lançamento?","r":"Não. O Progress Update Checklist mostra o andamento de cada sistema, mas a Artix não confirmou data de lançamento nesse post."},{"p":"Meu personagem do AQWorlds vai funcionar no Infinity?","r":"Segundo o checklist, personagens existentes do AQWorlds já conseguem fazer login no Infinity, e a sincronização de personagem entre os dois jogos está marcada como pronta (100%)."},{"p":"Em quais plataformas o AQWorlds: Infinity vai rodar?","r":"A lista inclui Windows e Mac (Steam), Linux (Steam), iOS e Android. PC e Mac aparecem em 100%, Android em 90% e iOS em 50. Windows é a versão usada nos testes hoje."}]
---

A Artix publicou em 27 de janeiro de 2026 o **Progress Update Checklist** de **AQWorlds: Infinity**, uma lista com a porcentagem de conclusão de cada sistema do jogo. Para quem espera o novo AQW, é o retrato mais completo até agora do que já está pronto, do que está em obras e do que ainda nem começou.

## Sistemas que já aparecem em 100%

A base técnica do Infinity está bem avançada. Estes sistemas estão marcados como concluídos:

- Character Creation, Login e Server Selection
- Servidor multiplayer customizado, Database e Admin Tools (versões base)
- Loading Screens e Character Loading
- Chat e Movement
- Map System (estrutura de Maps, Cells e Pads, formato de Asset Bundle finalizado e Dynamic Map Reload)
- Sound System (música, efeitos da engine e sons customizados em assets carregados dinamicamente)
- Cutscene System, incluindo animação cinematográfica, integração de som e música e o Dialoger, ferramenta para criar cutscenes de diálogo
- Shop System: Item Preview, compra e venda de itens de Gold e de AdventureCoin (AC) e a loja de Buyback/Whops
- Combat System: combate multiplayer, sistema de classes, Class Skill Node Editor, sistema de skills customizadas para bosses e Monster AI
- Quest System, APOPs (os popups de NPC) e House System

O post destaca alguns detalhes interessantes:

- Os **APOPs** agora são controlados pelo banco de dados, e não fixos no código como no jogo original. Têm painéis customizáveis, botões que podem fazer qualquer coisa, posicionamento customizado de NPC e overlay de quest.
- As **quests** usam bits em vez de queststrings. Há tracker de NPC, teletransporte para a quest se você estiver em outro mapa, suporte a Sagas e cutscene no início da Saga.
- O **ActionState System**, vindo do Project Omni, permite action-scripts nos mapas.
- O Immortal Joe pode pedir novos recursos para futuros Boss Monsters.

## Itens, Power Gems e Spellstones: o que está em andamento

O sistema de itens tem a estrutura de Asset Bundle finalizada, cores customizadas e drops de monstros, todos em 100%. A conversão de itens do AQWorlds para o Infinity está assim:

- Weapon Conversion System: 100%
- Armor Conversion System: 100% (atualizado)
- Helms Conversion System: 99%
- Pets Conversion System: 20%, com o protótipo sendo reconstruído
- Cape Conversion System: aparece na lista sem porcentagem

A Artix também avisa que ainda falta uma forma de suportar **animações e partículas** nos itens, e que uma reunião de brainstorm estava marcada para a semana do post.

Outras novidades de itens:

- **Power Gems (90%):** a coluna "Wild %" foi adicionada à Gem Adjustment Table. A interface dessa parte teve uma reunião rápida de design marcada para terça-feira, 27 de janeiro.
- **Spellstone (80%):** é um novo tipo de item. Também começou a mudança para tirar as classes do inventário principal. Na Fase 1, as classes só serão filtradas na interface.

## O que ainda está em 0%

A lista também mostra o que não saiu do papel. Estes itens estão em 0%:

- Ground Items
- Damage Skins
- Custom Nameplates
- Custom Idle Poses
- House Items (na categoria de itens)
- Book of Lore
- Upgrade Screen
- Gold Boost e XP Boost
- Moglin Safe Chat

A Localization aparece com "??%", ou seja, sem porcentagem definida. A Artix não deu detalhes sobre idiomas, então não dá para saber se o português entra.

## Inventário e telas de interface

O Inventory System está em 98%. O Item Inventory, o Loot Inventory (que guarda os drops novos e não limpa ao relogar), o Power Gem Inventory e o House Inventory estão em 100%. Dusting Power Gems está em 80%.

A Artix listou problemas conhecidos:

- O fluxo ainda não trata o caso de um drop de item único que você já possui.
- O botão "Discard all" não está funcionando.
- A equipe vai testar colocar as abas na lateral, incluindo as de Housing e Gem.

As UI Screens estão em 75%. Character Creation, Character Panel, Party, Guild e Housing estão em 100%. Book of Lore e Upgrade Screen estão em 0%. O Character Panel vai trazer amigos, guilds e as stats do AQWorlds original.

## Ferramentas de conversão

A conversão em massa de conteúdo é o que vai definir a velocidade de produção. A situação hoje:

- **Funcionais, mas sem converter animações:** Weapon Converter, Item Conversion e o conversor de Hair/Helm (este quase todo funcional)
- **Armor Converter:** funcional, mas sem suporte a animações ou partículas
- **Batch Item Conversion:** funcional, serve para importar rápido os itens das Weekly Releases do AQWorlds
- **Manuais:** conversão de NPC, Map, Pet e Monster

## Plataformas: PC e Mac em 100%, mobile a caminho

O checklist traz estes números por plataforma:

- PC: 100%
- Mac: 100%
- Android: 90%
- Apple iOS: 50

O Windows (Steam) é a versão usada nos testes. Mac, Linux, iOS e Android esperam a atualização da build farm para a próxima publicação. A build farm precisa ser reconfigurada depois que os repositórios mudaram de lugar.

No fechamento, a Artix diz que a produção de conteúdo deve começar num ritmo razoável e acelerar muito com o tempo, como aconteceu no jogo original. A empresa não confirmou data de lançamento.

## O que isso muda pra você

Se você joga AQW há anos, o ponto mais importante é que seu personagem já loga no Infinity e sincroniza com o AQWorlds. Isso indica que o progresso e os itens que você farmou não vão ficar para trás.

Para quem quer saber o que esperar do jogo, o combate, as quests e o sistema de housing estão praticamente prontos. O que falta está mais nos extras, como Book of Lore, Upgrade Screen, boosts e cosméticos. A conversão de animações e partículas de itens também é um gargalo para trazer o catálogo inteiro de armors, helms e capes.

Se você joga no celular, Android está bem perto (90%), mas iOS ainda está pela metade. Vale acompanhar o AQWBRASIL para saber quando a build farm for atualizada, porque é isso que destrava Mac, Linux e mobile.
