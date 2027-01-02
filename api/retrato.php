<?php
// Retrato (print da charpage) do Avaliador de conta.
//   GET  /api/retrato.php?nick=X              -> a imagem (webp) ou 404
//   GET  /api/retrato.php?nick=X&estado=1     -> {pronto, pendente, url}
//   GET  /api/retrato.php?fila=1&bilhete=B    -> (robô) nicks esperando print
//   POST /api/retrato.php?bilhete=B&nick=X    -> (robô) envia o webp no corpo
//   POST /api/retrato.php?bilhete=B&fim=1     -> (robô) terminou; libera nova rodada
declare(strict_types=1);
require __DIR__ . '/_base.php';
require __DIR__ . '/_avaliador.php';

$metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$bilhete = (string)($_GET['bilhete'] ?? '');

if (isset($_GET['fila']) || $metodo === 'POST') {
  if (!bilheteValido($bilhete)) responder(['erro' => 'Bilhete inválido ou vencido.'], 403);
}

if (isset($_GET['fila'])) {
  $q = db()->query('SELECT chave, nome FROM avaliacoes WHERE retrato_pedido IS NOT NULL AND retrato_pedido > NOW() - INTERVAL 1 DAY AND (retrato_em IS NULL OR retrato_em < retrato_pedido) ORDER BY retrato_pedido ASC LIMIT 20');
  responder(['nicks' => $q->fetchAll(PDO::FETCH_ASSOC)]);
}

if ($metodo === 'POST') {
  if (isset($_GET['fim'])) {
    configDb('retrato_bilhete', null);
    dispararRetratos(); // chegou pedido novo durante a rodada? dispara outra
    responder(['ok' => true]);
  }
  $chave = chaveNick((string)($_GET['nick'] ?? ''));
  if (isset($_GET['falhou'])) {
    db()->prepare('UPDATE avaliacoes SET retrato_pedido = NULL WHERE chave = ?')->execute([$chave]);
    responder(['ok' => true]);
  }
  $q = db()->prepare('SELECT 1 FROM avaliacoes WHERE chave = ? AND retrato_pedido IS NOT NULL');
  $q->execute([$chave]);
  if (!$q->fetchColumn()) responder(['erro' => 'Esse personagem não está na fila.'], 404);
  $img = file_get_contents('php://input', false, null, 0, 1500001) ?: '';
  if (strlen($img) < 2000 || strlen($img) > 1500000 || substr($img, 0, 4) !== 'RIFF' || substr($img, 8, 4) !== 'WEBP') responder(['erro' => 'Imagem inválida.'], 400);
  $info = @getimagesizefromstring($img);
  if (!$info || $info[0] > 1600 || $info[1] > 1600) responder(['erro' => 'Imagem inválida.'], 400);
  file_put_contents(arquivoRetrato($chave), $img, LOCK_EX);
  db()->prepare('UPDATE avaliacoes SET retrato_em = ?, retrato_pedido = NULL WHERE chave = ?')->execute([date('Y-m-d H:i:s'), $chave]);
  responder(['ok' => true]);
}

$nick = trim((string)($_GET['nick'] ?? ''));
if (!preg_match('/^[A-Za-z0-9 _\-]{1,30}$/', $nick)) responder(['erro' => 'Nick inválido.'], 400);
$chave = chaveNick($nick);
$arq = arquivoRetrato($chave);

if (isset($_GET['estado'])) {
  $q = db()->prepare('SELECT retrato_em, retrato_pedido FROM avaliacoes WHERE chave = ?');
  $q->execute([$chave]);
  $l = $q->fetch(PDO::FETCH_ASSOC) ?: [];
  $pronto = !empty($l['retrato_em']) && is_file($arq);
  if (!$pronto && !empty($l['retrato_pedido'])) dispararRetratos(); // garante que o robô vai passar
  responder(['pronto' => $pronto, 'pendente' => !empty($l['retrato_pedido']),
    'url' => $pronto ? '/api/retrato.php?nick=' . rawurlencode($nick) . '&v=' . strtotime($l['retrato_em']) : null]);
}

if (!is_file($arq)) { header('Content-Type: application/json'); responder(['erro' => 'Sem retrato ainda.'], 404); }
header_remove('Cache-Control');
header('Content-Type: image/webp');
header('Cache-Control: public, max-age=86400');
header('Content-Length: ' . filesize($arq));
readfile($arq);
