<?php
// Envio de notificações push (usado pelo cron e pelo painel admin).
declare(strict_types=1);

if (basename($_SERVER['SCRIPT_FILENAME'] ?? '') === '_push_envio.php') { http_response_code(404); exit; }

use Minishlink\WebPush\WebPush;
use Minishlink\WebPush\Subscription;

// Envia para todos os inscritos que aceitam o tipo ($tipo = noticias|guias|videos|todos).
// $usuarioId: manda só para os navegadores dessa conta (teste do painel).
function enviarPush(string $tipo, string $titulo, string $corpo, string $url, ?string $imagem = null, ?int $usuarioId = null): array {
  if (!class_exists(WebPush::class)) return ['enviados' => 0, 'falhas' => 0, 'erro' => 'biblioteca web-push não instalada'];
  $c = cfg();
  $webPush = new WebPush(['VAPID' => [
    'subject' => 'mailto:' . ($c['smtp_user'] ?? 'contato@aqwbrasil.com.br'),
    'publicKey' => $c['vapid_publica'], 'privateKey' => $c['vapid_privada'],
  ]], ['TTL' => 6 * 3600, 'urgency' => 'normal']);
  $webPush->setReuseVAPIDHeaders(true);
  $payload = json_encode([
    'titulo' => mb_substr($titulo, 0, 120), 'corpo' => mb_substr($corpo, 0, 180), 'url' => $url,
    'icone' => '/icone-192.png', 'imagem' => $imagem,
  ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
  $sql = 'SELECT id, endpoint, p256dh, auth FROM push WHERE falhas < 5' . ($tipo !== 'todos' ? ' AND FIND_IN_SET(?, prefs)' : '') . ($usuarioId ? ' AND usuario_id = ?' : '');
  $par = $tipo !== 'todos' ? [$tipo] : [];
  if ($usuarioId) $par[] = $usuarioId;
  $q = db()->prepare($sql);
  $q->execute($par);
  $ids = [];
  foreach ($q->fetchAll() as $s) {
    $ids[$s['endpoint']] = (int)$s['id'];
    $webPush->queueNotification(Subscription::create(['endpoint' => $s['endpoint'], 'publicKey' => $s['p256dh'], 'authToken' => $s['auth'], 'contentEncoding' => 'aes128gcm']), $payload);
  }
  $ok = 0; $falha = 0;
  foreach ($webPush->flush(200) as $r) {
    $ep = $r->getEndpoint();
    if ($r->isSuccess()) { $ok++; db()->prepare('UPDATE push SET ultimo_envio = ?, falhas = 0 WHERE id = ?')->execute([agora(), $ids[$ep] ?? 0]); continue; }
    $falha++;
    if ($r->isSubscriptionExpired()) db()->prepare('DELETE FROM push WHERE id = ?')->execute([$ids[$ep] ?? 0]);
    else db()->prepare('UPDATE push SET falhas = falhas + 1 WHERE id = ?')->execute([$ids[$ep] ?? 0]);
  }
  return ['enviados' => $ok, 'falhas' => $falha];
}
