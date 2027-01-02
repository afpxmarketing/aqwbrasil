<?php
// Página de compartilhamento da avaliação: /a/NICK
// Os robôs do WhatsApp, X e Discord leem as tags Open Graph (com o card da
// avaliação como imagem); quem clica vai direto para o avaliador, no modo desafio.
declare(strict_types=1);
require __DIR__ . '/_base.php';
require __DIR__ . '/_avaliador.php';

const URL_SITE = 'https://aqwbrasil.com.br';
$nick = trim((string)($_GET['nick'] ?? ''));
$valido = (bool)preg_match('/^[A-Za-z0-9 _\-]{1,30}$/', $nick);
$l = null;
if ($valido) {
  $q = db()->prepare('SELECT nome, dados, nota, atualizado, retrato_em FROM avaliacoes WHERE chave = ?');
  $q->execute([chaveNick($nick)]);
  $l = $q->fetch(PDO::FETCH_ASSOC) ?: null;
}
$h = fn($s) => htmlspecialchars((string)$s, ENT_QUOTES | ENT_HTML5, 'UTF-8');
$destino = '/avaliar-conta/' . ($l ? '?nick=' . rawurlencode($l['nome']) . '&desafio=1' : '');
// Repassa as UTMs (ex.: link de criador parceiro) para o contador do site medir a origem.
$utm = array_filter(array_intersect_key($_GET, array_flip(['utm_source', 'utm_medium', 'utm_campaign'])), fn($v) => is_string($v) && preg_match('/^[A-Za-z0-9_\-]{1,40}$/', $v));
$ir = $destino . ($utm ? (str_contains($destino, '?') ? '&' : '?') . http_build_query($utm) : '');

if ($l) {
  $d = json_decode((string)$l['dados'], true) ?: [];
  $nota = str_replace('.', ',', (string)(float)$l['nota']);
  $titulo = $l['nome'] . ' tirou ' . $nota . ' no Avaliador de conta de AQW';
  $desc = 'Conta ' . ($d['titulo'] ?? '') . ' · ' . ($d['itens']['contagem']['raros'] ?? 0) . ' itens raros · ' . ($d['badges']['total'] ?? 0)
    . ' badges. Será que a sua conta de AdventureQuest Worlds é mais rara? Descubra a sua nota em segundos.';
  $img = URL_SITE . '/a/' . rawurlencode($l['nome']) . '.jpg?v=' . substr(md5($l['atualizado'] . '|' . $l['retrato_em'] . '|2'), 0, 8);
  $url = URL_SITE . '/a/' . rawurlencode($l['nome']);
} else {
  $titulo = 'Avaliador de conta de AQW: quanto vale a sua conta?';
  $desc = 'Digite o nome do seu personagem e receba uma nota de 0 a 10 para a conta, os itens raros e as badges.';
  $img = URL_SITE . '/og-avaliador.jpg';
  $url = URL_SITE . '/avaliar-conta/';
}
header('Content-Type: text/html; charset=utf-8');
?><!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<title><?= $h($titulo) ?> | AQWBRASIL</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="<?= $h($desc) ?>">
<meta name="robots" content="noindex,follow">
<link rel="canonical" href="<?= $h(URL_SITE . $destino) ?>">
<meta property="og:type" content="website">
<meta property="og:site_name" content="AQWBRASIL">
<meta property="og:locale" content="pt_BR">
<meta property="og:title" content="<?= $h($titulo) ?>">
<meta property="og:description" content="<?= $h($desc) ?>">
<meta property="og:url" content="<?= $h($url) ?>">
<meta property="og:image" content="<?= $h($img) ?>">
<meta property="og:image:secure_url" content="<?= $h($img) ?>">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="<?= $h($titulo) ?>">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="<?= $h($titulo) ?>">
<meta name="twitter:description" content="<?= $h($desc) ?>">
<meta name="twitter:image" content="<?= $h($img) ?>">
<meta name="theme-color" content="#E4B94E">
<meta http-equiv="refresh" content="0;url=<?= $h($ir) ?>">
<style>body{background:#0c0a10;color:#fff7e6;font:16px system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0}a{color:#E4B94E}</style>
</head>
<body>
<p>Abrindo o avaliador… <a href="<?= $h($ir) ?>">clique aqui se não abrir</a>.</p>
<script>location.replace(<?= json_encode($ir) ?>);</script>
</body>
</html>
