<?php
// Base comum das APIs do AQWBRASIL (ranking e enquete).
// As credenciais ficam fora da pasta pública, em ../aqwbr-privado/config.php,
// e nunca vão para o repositório.
declare(strict_types=1);

if (basename($_SERVER['SCRIPT_FILENAME'] ?? '') === '_base.php') { http_response_code(404); exit; }

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');
date_default_timezone_set('America/Sao_Paulo');

const UA_ROBO = 'AQWBRASIL-ranking/1.0 (+https://aqwbrasil.com.br)';

function cfg(): array {
  static $c = null;
  if ($c === null) {
    $arq = dirname(__DIR__, 2) . '/aqwbr-privado/config.php';
    if (!is_file($arq)) responder(['erro' => 'Serviço em manutenção.'], 503);
    $c = require $arq;
  }
  return $c;
}

function db(): PDO {
  static $pdo = null;
  if ($pdo) return $pdo;
  $c = cfg();
  try {
    $pdo = new PDO("mysql:host={$c['host']};dbname={$c['name']};charset=utf8mb4", $c['user'], $c['pass'], [
      PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
      PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
      PDO::ATTR_EMULATE_PREPARES => false,
    ]);
  } catch (Throwable $e) {
    error_log('aqwbr db: ' . $e->getMessage());
    responder(['erro' => 'Serviço em manutenção.'], 503);
  }
  $pdo->exec("CREATE TABLE IF NOT EXISTS ranking (
      id INT AUTO_INCREMENT PRIMARY KEY,
      chave VARCHAR(40) NOT NULL UNIQUE,
      nome VARCHAR(40) NOT NULL,
      nivel SMALLINT NOT NULL DEFAULT 0,
      classe VARCHAR(80) NULL,
      guild VARCHAR(80) NULL,
      faccao VARCHAR(40) NULL,
      badges SMALLINT NOT NULL DEFAULT 0,
      lendarias SMALLINT NOT NULL DEFAULT 0,
      criado DATETIME NOT NULL,
      atualizado DATETIME NOT NULL,
      falhas TINYINT NOT NULL DEFAULT 0,
      INDEX (badges), INDEX (atualizado)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
  $pdo->exec("CREATE TABLE IF NOT EXISTS votos (
      dia DATE NOT NULL,
      enquete VARCHAR(40) NOT NULL,
      opcao TINYINT NOT NULL,
      quem CHAR(64) NOT NULL,
      criado DATETIME NOT NULL,
      PRIMARY KEY (dia, quem),
      INDEX (dia, enquete)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
  $pdo->exec("CREATE TABLE IF NOT EXISTS limites (
      chave CHAR(64) NOT NULL,
      janela INT NOT NULL,
      total INT NOT NULL DEFAULT 0,
      PRIMARY KEY (chave, janela)
    ) ENGINE=InnoDB");
  return $pdo;
}

function responder(array $dados, int $status = 200): void {
  http_response_code($status);
  echo json_encode($dados, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
  exit;
}

// Identificador anônimo do visitante: hash do IP com sal secreto (o IP não é guardado).
function quem(): string {
  $ip = $_SERVER['HTTP_CF_CONNECTING_IP'] ?? $_SERVER['REMOTE_ADDR'] ?? '0';
  return hash('sha256', cfg()['sal'] . '|' . $ip);
}

// Limite simples por visitante: no máximo $max ações por janela de $seg segundos.
function limitar(string $acao, int $max, int $seg): void {
  $chave = hash('sha256', $acao . '|' . quem());
  $janela = intdiv(time(), $seg);
  $pdo = db();
  $pdo->prepare('INSERT INTO limites (chave, janela, total) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE total = total + 1')->execute([$chave, $janela]);
  $q = $pdo->prepare('SELECT total FROM limites WHERE chave = ? AND janela = ?');
  $q->execute([$chave, $janela]);
  if ((int)$q->fetchColumn() > $max) responder(['erro' => 'Muitas tentativas. Tente de novo daqui a pouco.'], 429);
  if (random_int(1, 50) === 1) $pdo->prepare('DELETE FROM limites WHERE janela < ?')->execute([$janela - 2]);
}

function corpoJson(): array {
  $txt = file_get_contents('php://input', false, null, 0, 4096) ?: '';
  $d = json_decode($txt, true);
  return is_array($d) ? $d : $_POST;
}

function baixar(string $url, int $timeout = 12): ?string {
  $ch = curl_init($url);
  curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_FOLLOWLOCATION => true,
    CURLOPT_MAXREDIRS => 3,
    CURLOPT_TIMEOUT => $timeout,
    CURLOPT_CONNECTTIMEOUT => 6,
    CURLOPT_USERAGENT => UA_ROBO,
  ]);
  $r = curl_exec($ch);
  $st = curl_getinfo($ch, CURLINFO_HTTP_CODE);
  curl_close($ch);
  return ($r !== false && $st >= 200 && $st < 300) ? $r : null;
}
