<?php
// Bate-papo da comunidade (só para quem tem conta confirmada).
//   GET  ?sala=geral&depois=ID     -> mensagens novas (ou as últimas 60) + quem está online
//   POST ?acao=enviar  {sala, texto}
//   POST ?acao=denunciar {id, motivo}
//   POST ?acao=ocultar {id}         (moderador/admin)
declare(strict_types=1);
require __DIR__ . '/_base.php';

const SALAS = ['geral', 'aqw', 'aq3d', 'infinity'];

function formatar(array $m, array $eu): array {
  return [
    'id' => (int)$m['id'], 'usuario' => $m['usuario'], 'cor' => $m['cor'], 'papel' => $m['papel'],
    'jogos' => array_values(array_filter(explode(',', $m['jogos']))),
    'texto' => $m['oculto'] ? null : $m['texto'], 'oculto' => (bool)$m['oculto'],
    'criado' => date('c', strtotime($m['criado'])), 'meu' => (int)$m['usuario_id'] === (int)$eu['id'],
  ];
}

$acao = $_GET['acao'] ?? 'ler';
$eu = exigirUsuario();

if ($acao === 'ler') {
  $sala = in_array($_GET['sala'] ?? '', SALAS, true) ? $_GET['sala'] : 'geral';
  $depois = max(0, (int)($_GET['depois'] ?? 0));
  $pdo = db();
  if ($depois) {
    $q = $pdo->prepare('SELECT c.*, u.usuario, u.cor, u.papel, u.jogos FROM chat c JOIN usuarios u ON u.id = c.usuario_id WHERE c.sala = ? AND c.id > ? ORDER BY c.id ASC LIMIT 100');
    $q->execute([$sala, $depois]);
    $msgs = $q->fetchAll();
  } else {
    $q = $pdo->prepare('SELECT * FROM (SELECT c.*, u.usuario, u.cor, u.papel, u.jogos FROM chat c JOIN usuarios u ON u.id = c.usuario_id WHERE c.sala = ? ORDER BY c.id DESC LIMIT 60) t ORDER BY id ASC');
    $q->execute([$sala]);
    $msgs = $q->fetchAll();
  }
  // mensagens ocultadas recentemente (para sumir de quem já tinha carregado)
  $q = $pdo->prepare('SELECT id FROM chat WHERE sala = ? AND oculto = 1 AND id > ? ORDER BY id DESC LIMIT 50');
  $q->execute([$sala, max(0, $depois - 300)]);
  $ocultas = array_map('intval', $q->fetchAll(PDO::FETCH_COLUMN));
  $online = (int)$pdo->query("SELECT COUNT(*) FROM usuarios WHERE ultimo_acesso > NOW() - INTERVAL 3 MINUTE")->fetchColumn();
  responder(['mensagens' => array_map(fn($m) => formatar($m, $eu), $msgs), 'ocultas' => $ocultas, 'online' => $online,
    'eu' => ['usuario' => $eu['usuario'], 'papel' => $eu['papel']]]);
}

exigirPost();
$d = corpoJson();

if ($acao === 'enviar') {
  $sala = in_array($d['sala'] ?? '', SALAS, true) ? $d['sala'] : 'geral';
  // O painel admin pode fechar o chat para mensagens novas (equipe continua falando).
  if (configDb('chat_fechado') === '1' && !in_array($eu['papel'], ['mod', 'admin'], true)) responder(['erro' => configDb('chat_fechado_msg') ?: 'O bate-papo está fechado para mensagens novas no momento. Volte daqui a pouco.'], 423);
  limitar('chat-rapido', 1, 3, (string)$eu['id']);
  limitar('chat-minuto', 15, 60, (string)$eu['id']);
  $texto = filtrarTexto((string)($d['texto'] ?? ''));
  if ($texto === '' || $texto === '***') responder(['erro' => 'Escreva uma mensagem.'], 400);
  db()->prepare('INSERT INTO chat (sala, usuario_id, texto, criado) VALUES (?, ?, ?, ?)')->execute([$sala, $eu['id'], $texto, agora()]);
  if (random_int(1, 20) === 1) evento('chat_msg', $sala);
  responder(['ok' => true, 'id' => (int)db()->lastInsertId()]);
}

if ($acao === 'denunciar') {
  $id = (int)($d['id'] ?? 0);
  limitar('denuncia', 10, 3600, (string)$eu['id']);
  $motivo = mb_substr(trim((string)($d['motivo'] ?? '')), 0, 120) ?: null;
  db()->prepare('INSERT IGNORE INTO denuncias (mensagem_id, denunciante_id, motivo, criado) VALUES (?, ?, ?, ?)')->execute([$id, $eu['id'], $motivo, agora()]);
  // 3 denúncias de pessoas diferentes escondem a mensagem até a moderação revisar
  $q = db()->prepare('SELECT COUNT(*) FROM denuncias WHERE mensagem_id = ? AND resolvida = 0');
  $q->execute([$id]);
  if ((int)$q->fetchColumn() >= 3) db()->prepare("UPDATE chat SET oculto = 1, motivo_oculto = 'denúncias' WHERE id = ?")->execute([$id]);
  responder(['ok' => true]);
}

if ($acao === 'ocultar') {
  if (!in_array($eu['papel'], ['mod', 'admin'], true)) responder(['erro' => 'Só a moderação pode fazer isso.'], 403);
  db()->prepare("UPDATE chat SET oculto = 1, motivo_oculto = ? WHERE id = ?")->execute(['moderação: ' . $eu['usuario'], (int)($d['id'] ?? 0)]);
  responder(['ok' => true]);
}

responder(['erro' => 'Ação desconhecida.'], 404);
