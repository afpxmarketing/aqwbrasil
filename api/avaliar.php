<?php
// Avaliador de conta.
//   GET  /api/avaliar.php?nick=X      -> avaliação (guardada por 24 horas)
//   GET  /api/avaliar.php?ranking=1   -> as 100 contas mais bem avaliadas do ranking
//   GET  /api/avaliar.php?semana=1    -> desafio da semana (líderes, total e campeão anterior)
//   POST /api/avaliar.php {nick}      -> coloca uma conta já avaliada no ranking
declare(strict_types=1);
require __DIR__ . '/_base.php';
require __DIR__ . '/_avaliador.php';

function comPosicao(array $r, float $nota, int $noRanking): array {
  $pdo = db();
  $total = (int)$pdo->query('SELECT COUNT(*) FROM avaliacoes')->fetchColumn();
  $q = $pdo->prepare('SELECT COUNT(*) FROM avaliacoes WHERE nota < ?');
  $q->execute([$nota]);
  $abaixo = (int)$q->fetchColumn();
  $r['comparacao'] = ['avaliadas' => $total, 'melhorQue' => $total > 1 ? (int)round(100 * $abaixo / ($total - 1)) : null];
  $r['noRanking'] = (bool)$noRanking;
  if ($noRanking) {
    $q = $pdo->prepare('SELECT COUNT(*) FROM avaliacoes WHERE no_ranking = 1 AND nota > ?');
    $q->execute([$nota]);
    $r['posicaoRanking'] = (int)$q->fetchColumn() + 1;
  }
  return $r;
}

function comRetrato(array $r, string $chave): array {
  try { pedirRetrato($chave); } catch (Throwable $e) {}
  $q = db()->prepare('SELECT retrato_em, retrato_pedido FROM avaliacoes WHERE chave = ?');
  $q->execute([$chave]);
  $l = $q->fetch(PDO::FETCH_ASSOC) ?: [];
  $pronto = !empty($l['retrato_em']) && is_file(arquivoRetrato($chave));
  $r['retrato'] = $pronto ? '/api/retrato.php?nick=' . rawurlencode($r['nome'] ?? $chave) . '&v=' . strtotime($l['retrato_em']) : null;
  $r['retratoPendente'] = !empty($l['retrato_pedido']);
  return $r;
}

function nickValido(string $nick): string {
  $nick = trim($nick);
  if (!preg_match('/^[A-Za-z0-9 _\-]{1,30}$/', $nick)) responder(['erro' => 'Digite o nome do personagem como aparece no jogo (letras, números, espaço, _ ou -).'], 400);
  return $nick;
}

// Marca que um visitante avaliou a conta agora (o robô de reavaliação não conta).
function marcarVisita(string $chave): void {
  try { db()->prepare('UPDATE avaliacoes SET visita = ? WHERE chave = ?')->execute([date('Y-m-d H:i:s'), $chave]); } catch (Throwable $e) {}
}

// Desafio da semana: a conta mais lendária entre as que foram avaliadas de segunda
// (00h, horário de Brasília) até domingo e estão no ranking. O líder de cada semana
// fica guardado na tabela meta para virar o "campeão da semana passada".
function desafioSemana(): array {
  $pdo = db();
  $ini = new DateTimeImmutable('monday this week 00:00');
  $fim = $ini->modify('+7 days');
  $antIni = $ini->modify('-7 days');
  $q = $pdo->prepare('SELECT nome, nivel, classe, nota, dados, retrato_em FROM avaliacoes
      WHERE no_ranking = 1 AND visita >= ? AND visita < ? ORDER BY nota DESC, nota_itens DESC, nota_badges DESC, visita ASC LIMIT 3');
  $q->execute([$ini->format('Y-m-d H:i:s'), $fim->format('Y-m-d H:i:s')]);
  $lideres = [];
  foreach ($q as $l) {
    $d = json_decode((string)$l['dados'], true) ?: [];
    $lideres[] = ['nome' => $l['nome'], 'nivel' => (int)$l['nivel'], 'classe' => $l['classe'], 'nota' => (float)$l['nota'],
      'titulo' => $d['titulo'] ?? null, 'url' => '/a/' . rawurlencode($l['nome']),
      'retrato' => $l['retrato_em'] ? '/api/retrato.php?nick=' . rawurlencode($l['nome']) . '&v=' . strtotime($l['retrato_em']) : null];
  }
  $q = $pdo->prepare('SELECT COUNT(*) FROM avaliacoes WHERE visita >= ? AND visita < ?');
  $q->execute([$ini->format('Y-m-d H:i:s'), $fim->format('Y-m-d H:i:s')]);
  $avaliadas = (int)$q->fetchColumn();
  if ($lideres) {
    $pdo->prepare('REPLACE INTO meta (chave, valor) VALUES (?, ?)')
      ->execute(['desafio:' . $ini->format('Y-m-d'), json_encode(array_diff_key($lideres[0], ['retrato' => 1]), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
  }
  $q = $pdo->prepare('SELECT valor FROM meta WHERE chave = ?');
  $q->execute(['desafio:' . $antIni->format('Y-m-d')]);
  $anterior = ($v = $q->fetchColumn()) ? (json_decode((string)$v, true) ?: null) : null;
  return ['inicio' => $ini->format('c'), 'fim' => $fim->format('c'), 'avaliadas' => $avaliadas, 'lideres' => $lideres, 'anterior' => $anterior];
}

$metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($metodo === 'GET' && isset($_GET['semana'])) {
  $r = desafioSemana();
  header('Cache-Control: public, max-age=120');
  responder($r);
}

if ($metodo === 'GET' && isset($_GET['ranking'])) {
  $q = db()->query('SELECT nome, nivel, classe, nota, nota_itens, nota_badges, dados, atualizado, retrato_em FROM avaliacoes WHERE no_ranking = 1 ORDER BY nota DESC, nota_itens DESC, nota_badges DESC, criado ASC LIMIT 100');
  $lista = [];
  $pos = 0;
  foreach ($q as $l) {
    $d = json_decode((string)$l['dados'], true) ?: [];
    $lista[] = ['pos' => ++$pos, 'nome' => $l['nome'], 'nivel' => (int)$l['nivel'], 'classe' => $l['classe'], 'nota' => (float)$l['nota'],
      'itens' => $l['nota_itens'] === null ? null : (float)$l['nota_itens'], 'badges' => (float)$l['nota_badges'],
      'titulo' => $d['titulo'] ?? null, 'raros' => $d['itens']['contagem']['raros'] ?? null,
      'retrato' => $l['retrato_em'] ? '/api/retrato.php?nick=' . rawurlencode($l['nome']) . '&v=' . strtotime($l['retrato_em']) : null];
  }
  $total = (int)db()->query('SELECT COUNT(*) FROM avaliacoes WHERE no_ranking = 1')->fetchColumn();
  responder(['total' => $total, 'contas' => $lista]);
}

if ($metodo === 'GET') {
  $nick = nickValido((string)($_GET['nick'] ?? ''));
  $chave = chaveNick($nick);
  $q = db()->prepare('SELECT dados, nota, no_ranking, atualizado FROM avaliacoes WHERE chave = ?');
  $q->execute([$chave]);
  $l = $q->fetch(PDO::FETCH_ASSOC);
  if ($l) {
    $d = json_decode((string)$l['dados'], true);
    if (is_array($d) && ($d['versao'] ?? 0) === AVALIADOR_VERSAO && strtotime($l['atualizado']) > time() - 86400) {
      marcarVisita($chave);
      responder(comRetrato(comPosicao($d, (float)$l['nota'], (int)$l['no_ranking']), $chave) + ['doCache' => true]);
    }
  }
  limitar('avaliar', 12, 600);
  limitar('avaliar-geral', 400, 3600, 'geral'); // protege a character page oficial
  $r = avaliarPersonagem($nick);
  if (isset($r['erro'])) responder(['erro' => $r['erro']], $r['status']);
  salvarAvaliacao($chave, $r);
  marcarVisita($chave);
  if (!naoContar()) evento('avaliacao', $r['nome'] . ' ' . $r['notas']['overall']);
  responder(comRetrato(comPosicao($r, (float)$r['notas']['overall'], $l ? (int)$l['no_ranking'] : 0), $chave));
}

if ($metodo === 'POST') {
  exigirPost();
  $d = corpoJson();
  $chave = chaveNick(nickValido((string)($d['nick'] ?? '')));
  limitar('avaliar-ranking', 10, 600);
  $q = db()->prepare('UPDATE avaliacoes SET no_ranking = 1 WHERE chave = ?');
  $q->execute([$chave]);
  $q = db()->prepare('SELECT dados, nota FROM avaliacoes WHERE chave = ?');
  $q->execute([$chave]);
  $l = $q->fetch(PDO::FETCH_ASSOC);
  if (!$l) responder(['erro' => 'Avalie a conta primeiro.'], 404);
  marcarVisita($chave);
  $r = comRetrato(comPosicao(json_decode((string)$l['dados'], true) ?: [], (float)$l['nota'], 1), $chave);
  if (!naoContar()) evento('avaliacao_ranking', $r['nome'] ?? $chave);
  responder($r);
}

responder(['erro' => 'Método não aceito.'], 405);
