<?php
// Ranking da comunidade.
//   GET  /api/ranking.php            -> lista (ordenada por badges, depois nível)
//   GET  /api/ranking.php?nome=X     -> posição de um personagem
//   POST /api/ranking.php {nome}     -> cadastra/atualiza um personagem
// Os dados vêm da character page pública (account.aq.com). Cada visita à
// lista atualiza em segundo plano os 2 personagens mais desatualizados.
declare(strict_types=1);
require __DIR__ . '/_base.php';

const CAMPOS = ['Class', 'Faction', 'Guild'];

function lerPersonagem(string $nome): ?array {
  $html = baixar('https://account.aq.com/CharPage?id=' . rawurlencode($nome));
  if ($html === null) return ['erro' => 'rede'];
  $limpo = preg_replace('#<(script|style|nav|footer)\b[^>]*>.*?</\1>#is', ' ', $html);
  $limpo = preg_replace('#<(br|p|div|li|h[1-6]|label|tr)\b[^>]*>#i', "\n", $limpo);
  $txt = html_entity_decode(strip_tags($limpo), ENT_QUOTES | ENT_HTML5, 'UTF-8');
  $linhas = array_values(array_filter(array_map(fn($l) => trim(preg_replace('/\s+/u', ' ', $l)), explode("\n", $txt)), 'strlen'));
  $junto = implode(' ', $linhas);
  if (!preg_match('/Level:?\s*(\d{1,3})/i', $junto, $m)) return null;
  $nivel = (int)$m[1];
  $nomeReal = $nome;
  if (preg_match('#<h1[^>]*>(.*?)</h1>#is', $html, $h)) $nomeReal = trim(html_entity_decode(strip_tags($h[1]), ENT_QUOTES | ENT_HTML5, 'UTF-8')) ?: $nome;
  $ficha = [];
  foreach (CAMPOS as $c) {
    foreach ($linhas as $i => $l) {
      if (preg_match('/^' . $c . ':?\s*(.*)$/i', $l, $mm)) {
        $v = trim($mm[1]);
        if ($v === '' && isset($linhas[$i + 1]) && !preg_match('/^[A-Z][a-z]+:/', $linhas[$i + 1])) $v = $linhas[$i + 1];
        $ficha[strtolower($c)] = mb_substr($v, 0, 80);
        break;
      }
    }
  }
  if (empty($ficha['class'])) return null;
  $badges = 0; $lend = 0;
  if (preg_match('/ccid\s*[=:]\s*[\'"]?(\d+)/i', $html, $cc)) {
    $j = baixar('https://account.aq.com/CharPage/Badges?ccid=' . $cc[1]);
    $arr = $j ? json_decode($j, true) : null;
    if (is_array($arr)) {
      $badges = count($arr);
      foreach ($arr as $b) if (stripos((string)($b['sCategory'] ?? $b['category'] ?? ''), 'legend') !== false) $lend++;
    }
  }
  return [
    'nome' => mb_substr($nomeReal, 0, 40), 'nivel' => $nivel, 'classe' => $ficha['class'] ?? null,
    'guild' => ($ficha['guild'] ?? '') !== '' && stripos($ficha['guild'], 'none') === false ? $ficha['guild'] : null,
    'faccao' => $ficha['faction'] ?? null, 'badges' => $badges, 'lendarias' => $lend,
  ];
}

function salvar(array $p, string $chave): void {
  $agora = date('Y-m-d H:i:s');
  db()->prepare('INSERT INTO ranking (chave, nome, nivel, classe, guild, faccao, badges, lendarias, criado, atualizado, falhas)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
      ON DUPLICATE KEY UPDATE nome=VALUES(nome), nivel=VALUES(nivel), classe=VALUES(classe), guild=VALUES(guild),
        faccao=VALUES(faccao), badges=IF(VALUES(badges)=0, badges, VALUES(badges)), lendarias=IF(VALUES(badges)=0, lendarias, VALUES(lendarias)), atualizado=VALUES(atualizado), falhas=0')
    ->execute([$chave, $p['nome'], $p['nivel'], $p['classe'], $p['guild'], $p['faccao'], $p['badges'], $p['lendarias'], $agora, $agora]);
}

function chaveDe(string $nome): string { return mb_strtolower(trim($nome)); }

function posicao(string $chave): ?array {
  $q = db()->prepare('SELECT nome, nivel, classe, guild, badges, lendarias, atualizado,
      1 + (SELECT COUNT(*) FROM ranking r2 WHERE r2.badges > r.badges OR (r2.badges = r.badges AND r2.nivel > r.nivel)
           OR (r2.badges = r.badges AND r2.nivel = r.nivel AND r2.criado < r.criado)) AS pos
    FROM ranking r WHERE chave = ?');
  $q->execute([$chave]);
  return $q->fetch() ?: null;
}

function atualizarAntigos(int $n): void {
  $pdo = db();
  $q = $pdo->prepare('SELECT chave, nome, falhas FROM ranking WHERE atualizado < ? ORDER BY atualizado ASC LIMIT ' . $n);
  $q->execute([date('Y-m-d H:i:s', time() - 12 * 3600)]);
  foreach ($q->fetchAll() as $r) {
    // Marca antes, para duas visitas ao mesmo tempo não buscarem o mesmo personagem.
    $pdo->prepare('UPDATE ranking SET atualizado = ? WHERE chave = ?')->execute([date('Y-m-d H:i:s'), $r['chave']]);
    $p = lerPersonagem($r['nome']);
    if ($p && !isset($p['erro'])) salvar($p, $r['chave']);
    elseif ($p === null) {
      if ($r['falhas'] >= 4) $pdo->prepare('DELETE FROM ranking WHERE chave = ?')->execute([$r['chave']]);
      else $pdo->prepare('UPDATE ranking SET falhas = falhas + 1 WHERE chave = ?')->execute([$r['chave']]);
    }
  }
}

$metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($metodo === 'POST') {
  $nome = trim((string)(corpoJson()['nome'] ?? ''));
  if (!preg_match('/^[A-Za-z0-9 _\-]{1,30}$/', $nome)) responder(['erro' => 'Digite o nome do personagem como aparece no jogo.'], 400);
  limitar('ranking', 6, 3600);
  $p = lerPersonagem($nome);
  if ($p === null) responder(['erro' => 'Não achamos esse personagem na character page oficial. Confira o nome.'], 404);
  if (isset($p['erro'])) responder(['erro' => 'A character page da Artix não respondeu agora. Tente de novo em alguns minutos.'], 502);
  $chave = chaveDe($nome);
  salvar($p, $chave);
  responder(['ok' => true, 'jogador' => posicao($chave)]);
}

if (isset($_GET['nome'])) {
  $r = posicao(chaveDe((string)$_GET['nome']));
  $r ? responder(['jogador' => $r]) : responder(['erro' => 'Personagem ainda não está no ranking.'], 404);
}

$pdo = db();
$total = (int)$pdo->query('SELECT COUNT(*) FROM ranking')->fetchColumn();
$lista = $pdo->query('SELECT nome, nivel, classe, guild, badges, lendarias, atualizado FROM ranking
  ORDER BY badges DESC, nivel DESC, criado ASC LIMIT 200')->fetchAll();
foreach ($lista as $i => &$l) { $l['pos'] = $i + 1; $l['nivel'] = (int)$l['nivel']; $l['badges'] = (int)$l['badges']; $l['lendarias'] = (int)$l['lendarias']; }
unset($l);

header('Cache-Control: public, max-age=60');
echo json_encode(['total' => $total, 'jogadores' => $lista], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

// Depois de entregar a resposta, atualiza os mais antigos sem fazer o visitante esperar.
if (function_exists('litespeed_finish_request')) litespeed_finish_request();
elseif (function_exists('fastcgi_finish_request')) fastcgi_finish_request();
else exit;
ignore_user_abort(true);
set_time_limit(60);
try { atualizarAntigos(2); } catch (Throwable $e) { error_log('aqwbr ranking: ' . $e->getMessage()); }
