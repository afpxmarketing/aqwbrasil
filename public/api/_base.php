<?php
// Base comum das APIs do AQWBRASIL.
// As credenciais ficam fora da pasta pública, em ../aqwbr-privado/config.php,
// e nunca vão para o repositório.
declare(strict_types=1);

if (basename($_SERVER['SCRIPT_FILENAME'] ?? '') === '_base.php') { http_response_code(404); exit; }

if (PHP_SAPI !== 'cli') {
  header('Content-Type: application/json; charset=utf-8');
  header('X-Content-Type-Options: nosniff');
  header('Cache-Control: no-store, private');
  header('Referrer-Policy: same-origin');
}
date_default_timezone_set('America/Sao_Paulo');

const UA_ROBO = 'AQWBRASIL-ranking/1.0 (+https://aqwbrasil.com.br)';
const SITE_URL = 'https://aqwbrasil.com.br';
const SCHEMA_VERSAO = 6;
const COOKIE_SESSAO = 'aqwbr_sessao';

// As bibliotecas (web-push, PHPMailer) pedem PHP 8.2+; sem elas o site segue funcionando, só sem push/SMTP.
if (PHP_VERSION_ID >= 80200 && is_file(__DIR__ . '/vendor/autoload.php')) require_once __DIR__ . '/vendor/autoload.php';

function cfg(?string $chave = null) {
  static $c = null;
  if ($c === null) {
    $arq = dirname(__DIR__, 2) . '/aqwbr-privado/config.php';
    if (!is_file($arq)) responder(['erro' => 'Serviço em manutenção.'], 503);
    $c = require $arq;
  }
  return $chave === null ? $c : ($c[$chave] ?? null);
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
    $pdo->exec("SET time_zone = '-03:00'");
  } catch (Throwable $e) {
    error_log('aqwbr db: ' . $e->getMessage());
    responder(['erro' => 'Serviço em manutenção.'], 503);
  }
  migrar($pdo);
  return $pdo;
}

// Migrações: só rodam quando a versão do banco é menor que SCHEMA_VERSAO.
function migrar(PDO $pdo): void {
  $pdo->exec("CREATE TABLE IF NOT EXISTS meta (chave VARCHAR(40) PRIMARY KEY, valor TEXT) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
  $v = (int)($pdo->query("SELECT valor FROM meta WHERE chave='schema'")->fetchColumn() ?: 0);
  if ($v >= SCHEMA_VERSAO) return;
  $sql = [
    1 => [
      "CREATE TABLE IF NOT EXISTS ranking (id INT AUTO_INCREMENT PRIMARY KEY, chave VARCHAR(40) NOT NULL UNIQUE, nome VARCHAR(40) NOT NULL,
        nivel SMALLINT NOT NULL DEFAULT 0, classe VARCHAR(80) NULL, guild VARCHAR(80) NULL, faccao VARCHAR(40) NULL,
        badges SMALLINT NOT NULL DEFAULT 0, lendarias SMALLINT NOT NULL DEFAULT 0, criado DATETIME NOT NULL, atualizado DATETIME NOT NULL,
        falhas TINYINT NOT NULL DEFAULT 0, INDEX (badges), INDEX (atualizado)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
      "CREATE TABLE IF NOT EXISTS votos (dia DATE NOT NULL, enquete VARCHAR(40) NOT NULL, opcao TINYINT NOT NULL, quem CHAR(64) NOT NULL,
        criado DATETIME NOT NULL, PRIMARY KEY (dia, quem), INDEX (dia, enquete)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
      "CREATE TABLE IF NOT EXISTS limites (chave CHAR(64) NOT NULL, janela INT NOT NULL, total INT NOT NULL DEFAULT 0, PRIMARY KEY (chave, janela)) ENGINE=InnoDB",
    ],
    2 => [
      "CREATE TABLE IF NOT EXISTS usuarios (id INT AUTO_INCREMENT PRIMARY KEY, usuario VARCHAR(20) NOT NULL UNIQUE, email VARCHAR(160) NOT NULL UNIQUE,
        telefone VARCHAR(20) NULL, senha_hash VARCHAR(255) NOT NULL, jogos VARCHAR(40) NOT NULL DEFAULT '',
        nick_aqw VARCHAR(30) NULL, nick_aq3d VARCHAR(30) NULL, nick_infinity VARCHAR(30) NULL,
        maior13 TINYINT NOT NULL DEFAULT 0, aceite_termos DATETIME NULL, confirmado DATETIME NULL,
        token_confirma CHAR(64) NULL, token_senha CHAR(64) NULL, token_senha_expira DATETIME NULL,
        papel VARCHAR(10) NOT NULL DEFAULT 'player', banido_ate DATETIME NULL, ban_motivo VARCHAR(200) NULL,
        cor VARCHAR(7) NOT NULL DEFAULT '#E4B94E', criado DATETIME NOT NULL, ultimo_acesso DATETIME NULL,
        INDEX (criado), INDEX (ultimo_acesso)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
      "CREATE TABLE IF NOT EXISTS sessoes (token_hash CHAR(64) PRIMARY KEY, usuario_id INT NOT NULL, criado DATETIME NOT NULL, expira DATETIME NOT NULL,
        ua VARCHAR(200) NULL, INDEX (usuario_id), INDEX (expira)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
      "CREATE TABLE IF NOT EXISTS chat (id BIGINT AUTO_INCREMENT PRIMARY KEY, sala VARCHAR(16) NOT NULL, usuario_id INT NOT NULL, texto VARCHAR(600) NOT NULL,
        criado DATETIME NOT NULL, oculto TINYINT NOT NULL DEFAULT 0, motivo_oculto VARCHAR(80) NULL, INDEX (sala, id), INDEX (usuario_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
      "CREATE TABLE IF NOT EXISTS denuncias (id INT AUTO_INCREMENT PRIMARY KEY, mensagem_id BIGINT NOT NULL, denunciante_id INT NOT NULL, motivo VARCHAR(120) NULL,
        criado DATETIME NOT NULL, resolvida TINYINT NOT NULL DEFAULT 0, UNIQUE KEY (mensagem_id, denunciante_id), INDEX (resolvida)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
      "CREATE TABLE IF NOT EXISTS push (id INT AUTO_INCREMENT PRIMARY KEY, endpoint TEXT NOT NULL, endpoint_hash CHAR(64) NOT NULL UNIQUE,
        p256dh VARCHAR(200) NOT NULL, auth VARCHAR(100) NOT NULL, prefs VARCHAR(60) NOT NULL DEFAULT 'noticias,guias,videos',
        usuario_id INT NULL, criado DATETIME NOT NULL, ultimo_envio DATETIME NULL, falhas TINYINT NOT NULL DEFAULT 0) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
      "CREATE TABLE IF NOT EXISTS push_envios (id INT AUTO_INCREMENT PRIMARY KEY, chave VARCHAR(200) NOT NULL UNIQUE, tipo VARCHAR(20) NOT NULL,
        titulo VARCHAR(200) NOT NULL, url VARCHAR(300) NOT NULL, enviados INT NOT NULL DEFAULT 0, falhas INT NOT NULL DEFAULT 0, criado DATETIME NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
      "CREATE TABLE IF NOT EXISTS acessos (id BIGINT AUTO_INCREMENT PRIMARY KEY, dia DATE NOT NULL, hora DATETIME NOT NULL, caminho VARCHAR(255) NOT NULL,
        referencia VARCHAR(120) NULL, utm VARCHAR(80) NULL, dispositivo VARCHAR(10) NOT NULL, visitante CHAR(16) NOT NULL,
        INDEX (dia), INDEX (hora), INDEX (dia, caminho)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
      "CREATE TABLE IF NOT EXISTS eventos (id BIGINT AUTO_INCREMENT PRIMARY KEY, tipo VARCHAR(40) NOT NULL, dados VARCHAR(255) NULL, criado DATETIME NOT NULL,
        INDEX (tipo, criado)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
      "CREATE TABLE IF NOT EXISTS config (chave VARCHAR(60) PRIMARY KEY, valor TEXT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
    ],
    3 => [
      "CREATE TABLE IF NOT EXISTS admin_log (id INT AUTO_INCREMENT PRIMARY KEY, usuario_id INT NOT NULL, acao VARCHAR(60) NOT NULL, alvo VARCHAR(200) NULL, criado DATETIME NOT NULL, INDEX (criado)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
    ],
    4 => [
      "CREATE TABLE IF NOT EXISTS avaliacoes (chave VARCHAR(40) PRIMARY KEY, nome VARCHAR(40) NOT NULL, nivel SMALLINT NOT NULL DEFAULT 0,
        classe VARCHAR(60) NULL, nota DECIMAL(3,1) NOT NULL, nota_itens DECIMAL(3,1) NULL, nota_badges DECIMAL(3,1) NOT NULL,
        dados MEDIUMTEXT NOT NULL, no_ranking TINYINT NOT NULL DEFAULT 0, criado DATETIME NOT NULL, atualizado DATETIME NOT NULL,
        INDEX (no_ranking, nota), INDEX (nota), INDEX (atualizado)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
    ],
    5 => [
      "ALTER TABLE avaliacoes ADD COLUMN retrato_em DATETIME NULL, ADD COLUMN retrato_pedido DATETIME NULL, ADD INDEX (retrato_pedido)",
    ],
    6 => [
      // Última vez que um visitante (não o robô) avaliou a conta: base do desafio da semana.
      "ALTER TABLE avaliacoes ADD COLUMN visita DATETIME NULL, ADD INDEX (visita)",
      "UPDATE avaliacoes SET visita = criado",
    ],
  ];
  for ($i = $v + 1; $i <= SCHEMA_VERSAO; $i++) foreach ($sql[$i] ?? [] as $q) $pdo->exec($q);
  $pdo->prepare("REPLACE INTO meta (chave, valor) VALUES ('schema', ?)")->execute([(string)SCHEMA_VERSAO]);
}

function responder(array $dados, int $status = 200): void {
  http_response_code($status);
  echo json_encode($dados, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
  exit;
}

function ip(): string { return $_SERVER['HTTP_CF_CONNECTING_IP'] ?? $_SERVER['REMOTE_ADDR'] ?? '0'; }

// Identificador anônimo do visitante: hash do IP com sal secreto (o IP não é guardado).
function quem(): string { return hash('sha256', cfg('sal') . '|' . ip()); }

// Limite simples por visitante: no máximo $max ações por janela de $seg segundos.
function limitar(string $acao, int $max, int $seg, ?string $id = null): void {
  $chave = hash('sha256', $acao . '|' . ($id ?? quem()));
  $janela = (intdiv(time(), $seg) + 1) * $seg; // fim da janela (timestamp)
  $pdo = db();
  $pdo->prepare('INSERT INTO limites (chave, janela, total) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE total = total + 1')->execute([$chave, $janela]);
  $q = $pdo->prepare('SELECT total FROM limites WHERE chave = ? AND janela = ?');
  $q->execute([$chave, $janela]);
  if ((int)$q->fetchColumn() > $max) responder(['erro' => 'Muitas tentativas. Espere um pouco e tente de novo.'], 429);
  if (random_int(1, 50) === 1) $pdo->prepare('DELETE FROM limites WHERE janela < ?')->execute([time() - 86400]);
}

function corpoJson(): array {
  $txt = file_get_contents('php://input', false, null, 0, 200000) ?: '';
  $d = json_decode($txt, true);
  return is_array($d) ? $d : $_POST;
}

// Ações que mudam dados exigem o cabeçalho X-AQWBR (formulários de outros sites não conseguem enviá-lo).
function exigirPost(): void {
  if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') responder(['erro' => 'Use POST.'], 405);
  if (($_SERVER['HTTP_X_AQWBR'] ?? '') !== '1') responder(['erro' => 'Requisição inválida.'], 400);
}

function baixar(string $url, int $timeout = 12): ?string {
  $ch = curl_init($url);
  curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => true, CURLOPT_MAXREDIRS => 3,
    CURLOPT_TIMEOUT => $timeout, CURLOPT_CONNECTTIMEOUT => 6, CURLOPT_USERAGENT => UA_ROBO,
  ]);
  $r = curl_exec($ch);
  $st = curl_getinfo($ch, CURLINFO_HTTP_CODE);
  curl_close($ch);
  return ($r !== false && $st >= 200 && $st < 300) ? $r : null;
}

function agora(): string { return date('Y-m-d H:i:s'); }

function configDb(string $chave, ?string $valor = null): ?string {
  if (func_num_args() === 2) {
    db()->prepare('REPLACE INTO config (chave, valor) VALUES (?, ?)')->execute([$chave, $valor]);
    return $valor;
  }
  $q = db()->prepare('SELECT valor FROM config WHERE chave = ?');
  $q->execute([$chave]);
  $v = $q->fetchColumn();
  return $v === false ? null : $v;
}

function evento(string $tipo, ?string $dados = null): void {
  try { db()->prepare('INSERT INTO eventos (tipo, dados, criado) VALUES (?, ?, ?)')->execute([$tipo, $dados ? mb_substr($dados, 0, 255) : null, agora()]); } catch (Throwable $e) {}
}

// ---------- Quem não entra nas estatísticas ----------
// Robô que se identifica no navegador (inclui o do AdSense, Mediapartners-Google).
// "cubot" é marca de celular, não robô.
function ehRobo(): bool {
  $ua = $_SERVER['HTTP_USER_AGENT'] ?? '';
  return $ua === '' || (bool)preg_match('/(?<!cu)bot|crawl|spider|slurp|preview|lighthouse|headless|python|curl|wget|monitor|facebookexternalhit|whatsapp'
    . '|mediapartners|googleother|google-|apis-google|inspectiontool|feedfetcher|pagespeed|gtmetrix|pingdom|uptime|ahrefs|semrush|scrapy|phantomjs|puppeteer|playwright|selenium'
    . '|(chatgpt|claude|perplexity|mistralai)-user|node-fetch|axios|go-http|libwww|httpclient/i', $ua);
}

// Acesso da equipe: navegador que já abriu o /admin/ (cookie) ou sessão de admin.
function acessoInterno(): bool {
  if (($_COOKIE['aqwbr_interno'] ?? '') === '1') return true;
  $t = $_COOKIE[COOKIE_SESSAO] ?? '';
  if (!is_string($t) || !preg_match('/^[a-f0-9]{64}$/', $t)) return false;
  $q = db()->prepare("SELECT 1 FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id WHERE s.token_hash = ? AND s.expira > NOW() AND u.papel = 'admin'");
  $q->execute([hash('sha256', $t)]);
  return (bool)$q->fetchColumn();
}

function naoContar(): bool { return ehRobo() || acessoInterno(); }

// ---------- Sessão do jogador ----------
function definirCookie(string $nome, string $valor, int $expira, bool $httpOnly = true): void {
  setcookie($nome, $valor, ['expires' => $expira, 'path' => '/', 'secure' => true, 'httponly' => $httpOnly, 'samesite' => 'Lax']);
}

function iniciarSessao(int $usuarioId): void {
  $token = bin2hex(random_bytes(32));
  $exp = time() + 60 * 86400;
  db()->prepare('INSERT INTO sessoes (token_hash, usuario_id, criado, expira, ua) VALUES (?, ?, ?, ?, ?)')
    ->execute([hash('sha256', $token), $usuarioId, agora(), date('Y-m-d H:i:s', $exp), mb_substr($_SERVER['HTTP_USER_AGENT'] ?? '', 0, 200)]);
  definirCookie(COOKIE_SESSAO, $token, $exp);
  definirCookie('aqwbr_logado', '1', $exp, false); // só um aviso para o front mostrar "minha conta"
}

function encerrarSessao(): void {
  $t = $_COOKIE[COOKIE_SESSAO] ?? '';
  if ($t) db()->prepare('DELETE FROM sessoes WHERE token_hash = ?')->execute([hash('sha256', $t)]);
  definirCookie(COOKIE_SESSAO, '', time() - 3600);
  definirCookie('aqwbr_logado', '', time() - 3600, false);
}

function usuarioAtual(): ?array {
  static $u = false;
  if ($u !== false) return $u;
  $u = null;
  $t = $_COOKIE[COOKIE_SESSAO] ?? '';
  if (!preg_match('/^[a-f0-9]{64}$/', $t)) return null;
  $q = db()->prepare('SELECT u.* FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id WHERE s.token_hash = ? AND s.expira > NOW()');
  $q->execute([hash('sha256', $t)]);
  $u = $q->fetch() ?: null;
  if ($u && (!$u['ultimo_acesso'] || strtotime($u['ultimo_acesso']) < time() - 60)) {
    db()->prepare('UPDATE usuarios SET ultimo_acesso = ? WHERE id = ?')->execute([agora(), $u['id']]);
  }
  return $u;
}

function exigirUsuario(bool $confirmado = true): array {
  $u = usuarioAtual();
  if (!$u) responder(['erro' => 'Entre na sua conta para continuar.', 'login' => true], 401);
  if ($confirmado && !$u['confirmado']) responder(['erro' => 'Confirme seu e-mail para usar esta parte do site.'], 403);
  if ($u['banido_ate'] && strtotime($u['banido_ate']) > time()) responder(['erro' => 'Sua conta está suspensa até ' . date('d/m/Y H:i', strtotime($u['banido_ate'])) . '.' . ($u['ban_motivo'] ? ' Motivo: ' . $u['ban_motivo'] : '')], 403);
  return $u;
}

function exigirAdmin(): array {
  $u = usuarioAtual();
  if (!$u || $u['papel'] !== 'admin') responder(['erro' => 'Acesso restrito.', 'login' => true], 403);
  return $u;
}

function publicoUsuario(array $u): array {
  return [
    'id' => (int)$u['id'], 'usuario' => $u['usuario'], 'email' => $u['email'], 'telefone' => $u['telefone'],
    'jogos' => array_values(array_filter(explode(',', $u['jogos']))),
    'nicks' => ['aqw' => $u['nick_aqw'], 'aq3d' => $u['nick_aq3d'], 'infinity' => $u['nick_infinity']],
    'confirmado' => (bool)$u['confirmado'], 'papel' => $u['papel'], 'cor' => $u['cor'], 'criado' => $u['criado'],
  ];
}

// ---------- E-mail ----------
function enviarEmail(string $para, string $assunto, string $html): bool {
  $c = cfg();
  $de = $c['smtp_user'] ?? 'noreply@aqwbrasil.com.br';
  $texto = trim(html_entity_decode(strip_tags(preg_replace('#<br\s*/?>|</p>#i', "\n", $html)), ENT_QUOTES, 'UTF-8'));
  try {
    if (!empty($c['smtp_pass']) && class_exists('PHPMailer\\PHPMailer\\PHPMailer')) {
      $m = new PHPMailer\PHPMailer\PHPMailer(true);
      $m->isSMTP();
      $m->Host = $c['smtp_host'] ?? 'smtp.hostinger.com';
      $m->SMTPAuth = true;
      $m->Username = $de;
      $m->Password = $c['smtp_pass'];
      $m->SMTPSecure = PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_SMTPS;
      $m->Port = 465;
      $m->CharSet = 'UTF-8';
      $m->setFrom($de, 'AQWBRASIL');
      $m->addAddress($para);
      $m->Subject = $assunto;
      $m->isHTML(true);
      $m->Body = $html;
      $m->AltBody = $texto;
      $m->send();
      return true;
    }
    $cab = "MIME-Version: 1.0\r\nContent-Type: text/html; charset=UTF-8\r\nFrom: AQWBRASIL <{$de}>\r\n";
    return mail($para, '=?UTF-8?B?' . base64_encode($assunto) . '?=', $html, $cab);
  } catch (Throwable $e) {
    error_log('aqwbr email: ' . $e->getMessage());
    return false;
  }
}

function emailModelo(string $titulo, string $texto, string $botao, string $link): string {
  $t = htmlspecialchars($titulo); $x = nl2br(htmlspecialchars($texto)); $b = htmlspecialchars($botao); $l = htmlspecialchars($link);
  return "<div style=\"background:#0f0d14;padding:32px 16px;font-family:Arial,sans-serif\"><div style=\"max-width:520px;margin:0 auto;background:#1a1622;border:1px solid #3a3045;border-radius:16px;padding:28px;color:#f3ead6\">
    <p style=\"margin:0 0 18px;font-size:22px;color:#E4B94E;font-weight:bold\">AQWBRASIL</p>
    <h1 style=\"font-size:20px;margin:0 0 12px;color:#fff\">{$t}</h1><p style=\"line-height:1.6;margin:0 0 22px\">{$x}</p>
    <p style=\"margin:0 0 22px\"><a href=\"{$l}\" style=\"background:#E4B94E;color:#1a1208;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:bold\">{$b}</a></p>
    <p style=\"font-size:12px;color:#a59bb0;margin:0\">Se o botão não funcionar, copie este endereço: {$l}<br>Se não foi você, ignore este e-mail.</p></div></div>";
}

// ---------- Moderação de texto ----------
function filtrarTexto(string $t): string {
  $t = trim(preg_replace('/\s+/u', ' ', $t));
  // contato pessoal (proteção para menores): telefone, e-mail, WhatsApp, Discord tag
  $t = preg_replace('/(\+?\d[\d\s().-]{7,}\d)/u', '[contato removido]', $t);
  $t = preg_replace('/[\w.+-]+@[\w-]+\.[\w.]+/u', '[contato removido]', $t);
  // links externos (aqwbrasil e aq.com liberados)
  $t = preg_replace_callback('#\b((https?://)?(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|net|org|br|gg|io|me|ly|xyz|app|tv|co)(/[^\s]*)?)#i', function ($m) {
    return preg_match('#(aqwbrasil\.com\.br|aq\.com|aq3d\.com|aq2d\.com|artix\.com)#i', $m[1]) ? $m[1] : '[link removido]';
  }, $t);
  $palavroes = ['porra', 'caralho', 'buceta', 'piroca', 'cacete', 'puta', 'puto', 'putinha', 'arrombad[oa]', 'viad[oa]', 'bicha', 'fdp', 'filh[oa] da puta', 'vagabund[oa]', 'desgraçad[oa]', 'merda', 'cuzão', 'cuzao', 'otári[oa]', 'retardad[oa]', 'macac[oa]', 'piranha', 'vadia', 'corno', 'krl', 'pqp', 'vsf', 'tnc', 'fuck', 'shit', 'bitch', 'nigga', 'nigger'];
  foreach ($palavroes as $p) $t = preg_replace('/(?<![\p{L}])(' . $p . ')(?![\p{L}])/iu', '***', $t);
  // Palavras extras bloqueadas pelo painel admin (Chat e denúncias → Regras do chat)
  try {
    foreach (array_filter(explode("\n", (string)configDb('chat_palavras'))) as $p) $t = preg_replace('/(?<![\p{L}])(' . preg_quote(trim($p), '/') . ')(?![\p{L}])/iu', '***', $t);
  } catch (Throwable $e) {}
  return mb_substr($t, 0, 500);
}
