<?php
// Tarefa agendada (cron da Hostinger, a cada 10 minutos):
// 1) vê se saiu notícia, guia ou vídeo novo no site (feed-push.json) e manda o push;
// 2) faz faxina (sessões vencidas, acessos com mais de 400 dias, limites antigos).
// Também pode ser chamada pelo painel admin (?token=...).
declare(strict_types=1);
require __DIR__ . '/_base.php';
require __DIR__ . '/_push_envio.php';
require __DIR__ . '/_avaliador.php';

if (PHP_SAPI !== 'cli' && !hash_equals((string)cfg('cron_token'), (string)($_GET['token'] ?? ''))) responder(['erro' => 'Acesso restrito.'], 403);

$pdo = db();
configDb('cron_ultimo', agora());
$feed = json_decode((string)@file_get_contents(dirname(__DIR__) . '/feed-push.json'), true);
$itens = $feed['itens'] ?? [];
$log = [];

// Primeira execução: marca tudo o que já existe como enviado (não dispara uma enxurrada).
$primeira = (int)$pdo->query('SELECT COUNT(*) FROM push_envios')->fetchColumn() === 0;
$novos = [];
foreach ($itens as $i) {
  $q = $pdo->prepare('SELECT 1 FROM push_envios WHERE chave = ?');
  $q->execute([$i['chave']]);
  if ($q->fetchColumn()) continue;
  if ($primeira || strtotime($i['data']) < time() - 2 * 86400) {
    $pdo->prepare('INSERT IGNORE INTO push_envios (chave, tipo, titulo, url, criado) VALUES (?, ?, ?, ?, ?)')->execute([$i['chave'], $i['tipo'], mb_substr($i['titulo'], 0, 200), $i['url'], agora()]);
    continue;
  }
  $novos[] = $i;
}

// No máximo 3 avisos por rodada; o resto entra como enviado sem notificar.
foreach (array_slice($novos, 0, 3) as $i) {
  $rotulo = ['noticias' => 'Notícia nova', 'guias' => 'Guia novo', 'videos' => 'Vídeo novo da comunidade'][$i['tipo']] ?? 'Novidade';
  $r = enviarPush($i['tipo'], "{$rotulo} no AQWBRASIL", $i['titulo'], SITE_URL . $i['url'], $i['imagem'] ?? null);
  $pdo->prepare('INSERT IGNORE INTO push_envios (chave, tipo, titulo, url, enviados, falhas, criado) VALUES (?, ?, ?, ?, ?, ?, ?)')
    ->execute([$i['chave'], $i['tipo'], mb_substr($i['titulo'], 0, 200), $i['url'], $r['enviados'], $r['falhas'], agora()]);
  $log[] = "{$i['tipo']}: {$i['titulo']} → {$r['enviados']} enviados";
}
foreach (array_slice($novos, 3) as $i) {
  $pdo->prepare('INSERT IGNORE INTO push_envios (chave, tipo, titulo, url, criado) VALUES (?, ?, ?, ?, ?)')->execute([$i['chave'], $i['tipo'], mb_substr($i['titulo'], 0, 200), $i['url'], agora()]);
}

// Avaliador: reavalia as 3 contas do ranking mais desatualizadas (mais de 3 dias).
$reav = 0;
try {
  $q = $pdo->query("SELECT chave FROM avaliacoes WHERE no_ranking = 1 AND atualizado < NOW() - INTERVAL 3 DAY ORDER BY atualizado ASC LIMIT 3");
  foreach ($q->fetchAll(PDO::FETCH_COLUMN) as $ch) {
    $r = avaliarPersonagem($ch);
    if (isset($r['erro'])) {
      if (($r['status'] ?? 0) === 404) $pdo->prepare('UPDATE avaliacoes SET no_ranking = 0 WHERE chave = ?')->execute([$ch]);
      else $pdo->prepare('UPDATE avaliacoes SET atualizado = NOW() WHERE chave = ?')->execute([$ch]);
      continue;
    }
    salvarAvaliacao($ch, $r);
    $reav++;
    sleep(1);
  }
} catch (Throwable $e) { $log[] = 'avaliador: ' . $e->getMessage(); }

// Retratos que ficaram na fila (por exemplo, se um robô falhou).
try { dispararRetratos(); } catch (Throwable $e) {}

// Faxina
$pdo->exec('DELETE FROM sessoes WHERE expira < NOW()');
if (random_int(1, 12) === 1) $pdo->exec('DELETE FROM acessos WHERE dia < CURDATE() - INTERVAL 400 DAY');
$pdo->prepare('DELETE FROM limites WHERE janela < ?')->execute([time() - 86400]);

$saida = ['ok' => true, 'primeira' => $primeira, 'novos' => count($novos), 'reavaliadas' => $reav, 'log' => $log];
if (PHP_SAPI === 'cli') echo json_encode($saida, JSON_UNESCAPED_UNICODE) . "\n"; else responder($saida);
