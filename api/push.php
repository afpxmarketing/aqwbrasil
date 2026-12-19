<?php
// Notificações push do navegador.
//   GET  ?acao=chave                       -> chave pública VAPID
//   POST ?acao=inscrever {subscription, prefs}
//   POST ?acao=cancelar  {endpoint}
declare(strict_types=1);
require __DIR__ . '/_base.php';

$acao = $_GET['acao'] ?? 'chave';
if ($acao === 'chave') {
  header('Cache-Control: public, max-age=3600');
  responder(['chave' => cfg('vapid_publica')]);
}

exigirPost();
$d = corpoJson();

if ($acao === 'inscrever') {
  limitar('push', 20, 3600);
  $s = $d['subscription'] ?? [];
  $endpoint = (string)($s['endpoint'] ?? '');
  $p256 = (string)($s['keys']['p256dh'] ?? '');
  $auth = (string)($s['keys']['auth'] ?? '');
  if (!preg_match('#^https://[^\s]{10,1000}$#', $endpoint) || !$p256 || !$auth) responder(['erro' => 'Inscrição inválida.'], 400);
  $prefs = implode(',', array_values(array_intersect(['noticias', 'guias', 'videos'], (array)($d['prefs'] ?? ['noticias', 'guias', 'videos'])))) ?: 'noticias';
  $u = usuarioAtual();
  db()->prepare('INSERT INTO push (endpoint, endpoint_hash, p256dh, auth, prefs, usuario_id, criado) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE p256dh = VALUES(p256dh), auth = VALUES(auth), prefs = VALUES(prefs), usuario_id = COALESCE(VALUES(usuario_id), usuario_id), falhas = 0')
    ->execute([$endpoint, hash('sha256', $endpoint), mb_substr($p256, 0, 200), mb_substr($auth, 0, 100), $prefs, $u['id'] ?? null, agora()]);
  evento('push_ativado', $prefs);
  responder(['ok' => true, 'prefs' => explode(',', $prefs)]);
}

if ($acao === 'cancelar') {
  db()->prepare('DELETE FROM push WHERE endpoint_hash = ?')->execute([hash('sha256', (string)($d['endpoint'] ?? ''))]);
  evento('push_desativado');
  responder(['ok' => true]);
}

responder(['erro' => 'Ação desconhecida.'], 404);
