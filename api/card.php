<?php
// Imagem de prévia (Open Graph) da avaliação: /a/NICK.jpg -> api/card.php?nick=NICK
declare(strict_types=1);
require __DIR__ . '/_base.php';
require __DIR__ . '/_avaliador.php';
require __DIR__ . '/_card.php';

$nick = trim((string)($_GET['nick'] ?? ''));
if (!preg_match('/^[A-Za-z0-9 _\-]{1,30}$/', $nick)) { http_response_code(400); exit; }
$chave = chaveNick($nick);
$q = db()->prepare('SELECT dados, nota, atualizado, retrato_em FROM avaliacoes WHERE chave = ?');
$q->execute([$chave]);
$l = $q->fetch(PDO::FETCH_ASSOC);
if (!$l) { header('Location: /og-avaliador.jpg', true, 302); exit; }

$pasta = dirname(__DIR__, 2) . '/aqwbr-privado/cards';
if (!is_dir($pasta)) @mkdir($pasta, 0750, true);
$base = hash('sha1', $chave);
$arq = $pasta . '/' . $base . '-' . substr(md5($l['atualizado'] . '|' . $l['retrato_em'] . '|' . $l['nota'] . '|2'), 0, 10) . '.jpg';
if (!is_file($arq)) {
  foreach (glob($pasta . '/' . $base . '-*.jpg') ?: [] as $velho) @unlink($velho);
  $d = json_decode((string)$l['dados'], true) ?: [];
  $retrato = $l['retrato_em'] ? arquivoRetrato($chave) : null;
  file_put_contents($arq, gerarCardOg($d, $retrato), LOCK_EX);
}
header_remove('Cache-Control');
header('Content-Type: image/jpeg');
header('Cache-Control: public, max-age=3600');
header('Content-Length: ' . filesize($arq));
readfile($arq);
