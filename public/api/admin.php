<?php
// API do painel admin. Tudo exige uma conta com papel "admin",
// exceto "status" e "setup" (criação do primeiro admin com o token de instalação).
declare(strict_types=1);
require __DIR__ . '/_base.php';
require __DIR__ . '/_push_envio.php';

const REPO = 'afpxmarketing/aqwbrasil';
const PASTAS_CONTEUDO = ['noticias' => 'src/content/noticias', 'guias' => 'src/content/guias'];

$acao = $_GET['acao'] ?? '';
$pdo = db();

function log_admin(array $u, string $acao, ?string $alvo = null): void {
  db()->prepare('INSERT INTO admin_log (usuario_id, acao, alvo, criado) VALUES (?, ?, ?, ?)')->execute([$u['id'], $acao, $alvo ? mb_substr($alvo, 0, 200) : null, agora()]);
}

function github(string $metodo, string $caminho, ?array $corpo = null, ?string $token = null): array {
  $token = $token ?? configDb('github_token');
  if (!$token) responder(['erro' => 'Configure o token do GitHub em Configurações para gerenciar o conteúdo.', 'semToken' => true], 400);
  $ch = curl_init('https://api.github.com' . $caminho);
  curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true, CURLOPT_CUSTOMREQUEST => $metodo, CURLOPT_TIMEOUT => 25,
    CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $token, 'Accept: application/vnd.github+json', 'X-GitHub-Api-Version: 2022-11-28', 'User-Agent: AQWBRASIL-painel'],
  ]);
  if ($corpo !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($corpo, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
  $r = curl_exec($ch);
  $st = curl_getinfo($ch, CURLINFO_HTTP_CODE);
  curl_close($ch);
  return ['status' => $st, 'dados' => json_decode((string)$r, true)];
}

function caminhoValido(string $c): string {
  foreach (PASTAS_CONTEUDO as $pasta) if (preg_match('#^' . preg_quote($pasta, '#') . '/[a-z0-9-]{3,120}\.md$#', $c)) return $c;
  responder(['erro' => 'Caminho de conteúdo inválido.'], 400);
}

function serie(string $sql, int $dias, array $params = []): array {
  $q = db()->prepare($sql);
  $q->execute($params);
  $mapa = [];
  foreach ($q->fetchAll() as $r) $mapa[$r['dia']] = (int)$r['n'];
  $out = [];
  for ($i = $dias - 1; $i >= 0; $i--) { $d = date('Y-m-d', strtotime("-$i day")); $out[] = ['dia' => $d, 'n' => $mapa[$d] ?? 0]; }
  return $out;
}

// ---------- Sem login ----------
if ($acao === 'status') {
  $u = usuarioAtual();
  $existe = (int)$pdo->query("SELECT COUNT(*) FROM usuarios WHERE papel = 'admin'")->fetchColumn() > 0;
  responder(['admin' => $u && $u['papel'] === 'admin', 'logado' => (bool)$u, 'existeAdmin' => $existe, 'usuario' => $u ? $u['usuario'] : null]);
}

if ($acao === 'setup') {
  exigirPost();
  limitar('setup', 5, 3600);
  $d = corpoJson();
  $tk = (string)cfg('setup_token');
  if (!$tk || !hash_equals($tk, (string)($d['token'] ?? ''))) responder(['erro' => 'Link de instalação inválido.'], 403);
  if ((int)$pdo->query("SELECT COUNT(*) FROM usuarios WHERE papel = 'admin'")->fetchColumn() > 0) responder(['erro' => 'O admin já foi criado. Entre com a sua conta.'], 409);
  $usuario = mb_strtolower(trim((string)($d['usuario'] ?? '')));
  $email = mb_strtolower(trim((string)($d['email'] ?? '')));
  $senha = (string)($d['senha'] ?? '');
  if (!preg_match('/^[a-z0-9_]{3,20}$/', $usuario)) responder(['erro' => 'Usuário: 3 a 20 caracteres, letras, números e _.'], 400);
  if (!filter_var($email, FILTER_VALIDATE_EMAIL)) responder(['erro' => 'E-mail inválido.'], 400);
  if (mb_strlen($senha) < 12) responder(['erro' => 'A senha do admin precisa ter pelo menos 12 caracteres.'], 400);
  $q = $pdo->prepare('SELECT id FROM usuarios WHERE usuario = ? OR email = ?');
  $q->execute([$usuario, $email]);
  if ($id = $q->fetchColumn()) {
    $pdo->prepare("UPDATE usuarios SET papel = 'admin', senha_hash = ?, confirmado = COALESCE(confirmado, NOW()) WHERE id = ?")->execute([password_hash($senha, PASSWORD_DEFAULT), $id]);
  } else {
    $pdo->prepare("INSERT INTO usuarios (usuario, email, senha_hash, jogos, maior13, aceite_termos, confirmado, papel, cor, criado) VALUES (?, ?, ?, 'aqw', 1, NOW(), NOW(), 'admin', '#FF7135', NOW())")
      ->execute([$usuario, $email, password_hash($senha, PASSWORD_DEFAULT)]);
    $id = (int)$pdo->lastInsertId();
  }
  iniciarSessao((int)$id);
  responder(['ok' => true]);
}

// ---------- Ajudantes de análise ----------
function um(string $sql, array $p = []): int { $q = db()->prepare($sql); $q->execute($p); return (int)$q->fetchColumn(); }
function todos(string $sql, array $p = []): array { $q = db()->prepare($sql); $q->execute($p); return $q->fetchAll(); }
function diasParam(int $padrao = 30): int { return max(1, min(365, (int)($_GET['dias'] ?? $padrao))); }

// Valor atual e do período anterior de mesmo tamanho (para a variação em %).
function comparar(string $sqlPeriodo, int $dias): array {
  // $sqlPeriodo usa :ini e :fim (datas, fim exclusivo)
  $hoje = new DateTimeImmutable('tomorrow');
  $ini = $hoje->modify("-$dias days");
  $antIni = $ini->modify("-$dias days");
  $atual = um($sqlPeriodo, ['ini' => $ini->format('Y-m-d H:i:s'), 'fim' => $hoje->format('Y-m-d H:i:s')]);
  $antes = um($sqlPeriodo, ['ini' => $antIni->format('Y-m-d H:i:s'), 'fim' => $ini->format('Y-m-d H:i:s')]);
  return ['v' => $atual, 'antes' => $antes];
}

// Canal de origem de um acesso, pelo site de origem e pela utm.
function canal(?string $host, ?string $utm): string {
  $u = mb_strtolower((string)$utm);
  if ($u !== '') {
    if (str_starts_with($u, 'push')) return 'Notificações push';
    if (preg_match('/^(instagram|facebook|fb|ig|x|twitter|tiktok|youtube|yt|discord|whatsapp|wa|reddit|threads)\b/', $u)) return 'Redes sociais';
    return 'Campanhas (utm)';
  }
  $h = mb_strtolower((string)$host);
  if ($h === '') return 'Direto';
  if (preg_match('/(chatgpt|openai|perplexity|gemini\.google|copilot|claude\.ai|bard\.google|you\.com|phind)/', $h)) return 'IAs (ChatGPT, Gemini…)';
  if (preg_match('/(^|\.)((google|bing|yahoo|duckduckgo|ecosia|yandex|baidu|naver)\.|search\.brave|startpage)/', $h)) return 'Busca orgânica';
  if (preg_match('/(youtube|youtu\.be|facebook|fb\.|instagram|t\.co$|^x\.com|twitter|tiktok|reddit|discord|whatsapp|threads|linktr|kwai|pinterest)/', $h)) return 'Redes sociais';
  if (preg_match('/(aq\.com|artix|aq3d|aqw\.wiki|wikidot|heromart)/', $h)) return 'Artix e wikis';
  return 'Outros sites';
}

const SQL_SECAO = "CASE WHEN caminho = '/' THEN 'Home' WHEN caminho LIKE '/noticias%' THEN 'Notícias' WHEN caminho LIKE '/guias%' THEN 'Guias'
  WHEN caminho LIKE '/avaliar-conta%' OR caminho LIKE '/a/%' THEN 'Avaliador' WHEN caminho LIKE '/ranking%' THEN 'Ranking' WHEN caminho LIKE '/aqwdle%' THEN 'AQWdle'
  WHEN caminho LIKE '/comunidade%' THEN 'Comunidade' WHEN caminho LIKE '/videos%' THEN 'Vídeos' WHEN caminho LIKE '/jogo/%' THEN 'Páginas dos jogos'
  WHEN caminho LIKE '/conta%' OR caminho LIKE '/entrar%' OR caminho LIKE '/redefinir%' THEN 'Conta' WHEN caminho LIKE '/autor%' THEN 'Autor' ELSE 'Outras' END";

// Títulos das matérias e guias recentes (do feed que o build gera), para mostrar no lugar do endereço.
function titulosConteudo(): array {
  static $t = null;
  if ($t !== null) return $t;
  $t = [];
  $feed = json_decode((string)@file_get_contents(dirname(__DIR__) . '/feed-push.json'), true);
  foreach ($feed['itens'] ?? [] as $i) { $p = parse_url((string)($i['url'] ?? ''), PHP_URL_PATH); if ($p) $t[rtrim($p, '/') . '/'] = $i['titulo']; }
  return $t;
}

function retratoUrl(array $l): ?string { return !empty($l['retrato_em']) ? '/api/retrato.php?nick=' . rawurlencode($l['nome']) . '&v=' . strtotime($l['retrato_em']) : null; }

function csv(string $nome, array $cab, iterable $linhas): void {
  header('Content-Type: text/csv; charset=utf-8');
  header('Content-Disposition: attachment; filename="' . $nome . '-' . date('Y-m-d') . '.csv"');
  $out = fopen('php://output', 'w');
  fwrite($out, "\xEF\xBB\xBF");
  fputcsv($out, $cab, ';');
  foreach ($linhas as $r) fputcsv($out, array_values($r), ';');
  exit;
}

// ---------- Daqui para baixo, só admin ----------
$adm = exigirAdmin();

switch ($acao) {
  // =====================================================================
  // VISÃO GERAL
  // =====================================================================
  case 'resumo': {
    $c7 = fn(string $sql) => comparar($sql, 7);
    $kpis = [
      'online' => um('SELECT COUNT(DISTINCT visitante) FROM acessos WHERE hora > NOW() - INTERVAL 5 MINUTE'),
      'visitantesHoje' => um('SELECT COUNT(DISTINCT visitante) FROM acessos WHERE dia = CURDATE()'),
      'visitantesOntemAteAgora' => um('SELECT COUNT(DISTINCT visitante) FROM acessos WHERE dia = CURDATE() - INTERVAL 1 DAY AND TIME(hora) <= CURTIME()'),
      'paginasHoje' => um('SELECT COUNT(*) FROM acessos WHERE dia = CURDATE()'),
      'paginasOntemAteAgora' => um('SELECT COUNT(*) FROM acessos WHERE dia = CURDATE() - INTERVAL 1 DAY AND TIME(hora) <= CURTIME()'),
      'visitantes7' => $c7('SELECT COUNT(DISTINCT visitante, dia) FROM acessos WHERE hora >= :ini AND hora < :fim'),
      'paginas7' => $c7('SELECT COUNT(*) FROM acessos WHERE hora >= :ini AND hora < :fim'),
      'cadastros7' => $c7('SELECT COUNT(*) FROM usuarios WHERE criado >= :ini AND criado < :fim'),
      'avaliacoes7' => $c7("SELECT COUNT(*) FROM eventos WHERE tipo = 'avaliacao' AND criado >= :ini AND criado < :fim"),
      'push7' => $c7("SELECT COUNT(*) FROM push WHERE criado >= :ini AND criado < :fim"),
      'chat7' => $c7('SELECT COUNT(*) FROM chat WHERE criado >= :ini AND criado < :fim'),
      'compart7' => $c7("SELECT COUNT(*) FROM eventos WHERE tipo = 'compartilhar' AND criado >= :ini AND criado < :fim"),
      'aqwdle7' => $c7("SELECT COUNT(*) FROM eventos WHERE tipo = 'aqwdle_jogo' AND criado >= :ini AND criado < :fim"),
      'cadastros' => um('SELECT COUNT(*) FROM usuarios'),
      'confirmados' => um('SELECT COUNT(*) FROM usuarios WHERE confirmado IS NOT NULL'),
      'ativos7' => um('SELECT COUNT(*) FROM usuarios WHERE ultimo_acesso > NOW() - INTERVAL 7 DAY'),
      'denunciasAbertas' => um('SELECT COUNT(DISTINCT mensagem_id) FROM denuncias WHERE resolvida = 0'),
      'pushInscritos' => um('SELECT COUNT(*) FROM push'),
      'ranking' => um('SELECT COUNT(*) FROM ranking'),
      'avaliadas' => um('SELECT COUNT(*) FROM avaliacoes'),
      'noRankingAv' => um('SELECT COUNT(*) FROM avaliacoes WHERE no_ranking = 1'),
      'votosHoje' => um('SELECT COUNT(*) FROM votos WHERE dia = CURDATE()'),
    ];
    $serieEv = fn(string $tipo) => serie("SELECT DATE(criado) dia, COUNT(*) n FROM eventos WHERE tipo = ? AND criado >= CURDATE() - INTERVAL 13 DAY GROUP BY DATE(criado)", 14, [$tipo]);
    $spark = [
      'visitantes' => serie('SELECT dia, COUNT(DISTINCT visitante) n FROM acessos WHERE dia > CURDATE() - INTERVAL 14 DAY GROUP BY dia', 14),
      'paginas' => serie('SELECT dia, COUNT(*) n FROM acessos WHERE dia > CURDATE() - INTERVAL 14 DAY GROUP BY dia', 14),
      'cadastros' => serie('SELECT DATE(criado) dia, COUNT(*) n FROM usuarios WHERE criado >= CURDATE() - INTERVAL 13 DAY GROUP BY DATE(criado)', 14),
      'avaliacoes' => $serieEv('avaliacao'),
      'push' => serie('SELECT DATE(criado) dia, COUNT(*) n FROM push WHERE criado >= CURDATE() - INTERVAL 13 DAY GROUP BY DATE(criado)', 14),
      'chat' => serie('SELECT DATE(criado) dia, COUNT(*) n FROM chat WHERE criado >= CURDATE() - INTERVAL 13 DAY GROUP BY DATE(criado)', 14),
      'compart' => $serieEv('compartilhar'),
      'aqwdle' => $serieEv('aqwdle_jogo'),
    ];
    // Hoje, hora a hora, comparado com a média dos últimos 7 dias
    $horasHoje = array_fill(0, 24, 0); $horasMedia = array_fill(0, 24, 0);
    foreach (todos('SELECT HOUR(hora) h, COUNT(*) n FROM acessos WHERE dia = CURDATE() GROUP BY HOUR(hora)') as $r) $horasHoje[(int)$r['h']] = (int)$r['n'];
    foreach (todos('SELECT HOUR(hora) h, COUNT(*) / 7 n FROM acessos WHERE dia < CURDATE() AND dia >= CURDATE() - INTERVAL 7 DAY GROUP BY HOUR(hora)') as $r) $horasMedia[(int)$r['h']] = round((float)$r['n'], 1);
    // Alertas que pedem ação
    $alertas = [];
    if ($kpis['denunciasAbertas']) $alertas[] = ['nivel' => 'alto', 'texto' => $kpis['denunciasAbertas'] . ' denúncia(s) no chat esperando revisão.', 'aba' => 'chat'];
    $cron = configDb('cron_ultimo');
    if (!$cron || strtotime($cron) < time() - 3600) $alertas[] = ['nivel' => 'alto', 'texto' => 'O cron das notificações não roda há mais de 1 hora (último: ' . ($cron ?: 'nunca') . ').', 'aba' => 'robos'];
    if (!configDb('github_token')) $alertas[] = ['nivel' => 'medio', 'texto' => 'Sem token do GitHub: a gestão de conteúdo, enquetes e robôs fica desligada.', 'aba' => 'config'];
    if (!class_exists('Minishlink\\WebPush\\WebPush')) $alertas[] = ['nivel' => 'medio', 'texto' => 'A biblioteca de notificações push não está instalada no servidor.', 'aba' => 'config'];
    $pend = um('SELECT COUNT(*) FROM usuarios WHERE confirmado IS NULL AND criado < NOW() - INTERVAL 2 DAY');
    if ($pend > 0) $alertas[] = ['nivel' => 'baixo', 'texto' => $pend . ' cadastro(s) com e-mail pendente há mais de 2 dias.', 'aba' => 'cadastros'];
    if (configDb('chat_fechado') === '1') $alertas[] = ['nivel' => 'medio', 'texto' => 'O bate-papo está fechado para mensagens novas.', 'aba' => 'chat'];
    $aviso = json_decode((string)configDb('aviso'), true);
    if ($aviso && !empty($aviso['texto']) && (empty($aviso['ate']) || strtotime($aviso['ate']) > time())) $alertas[] = ['nivel' => 'info', 'texto' => 'Aviso no ar no site: "' . mb_substr($aviso['texto'], 0, 80) . '"', 'aba' => 'avisos'];
    responder([
      'kpis' => $kpis, 'spark' => $spark, 'horasHoje' => $horasHoje, 'horasMedia' => $horasMedia, 'alertas' => $alertas,
      'visitantes' => serie('SELECT dia, COUNT(DISTINCT visitante) n FROM acessos WHERE dia > CURDATE() - INTERVAL 30 DAY GROUP BY dia', 30),
      'paginas' => serie('SELECT dia, COUNT(*) n FROM acessos WHERE dia > CURDATE() - INTERVAL 30 DAY GROUP BY dia', 30),
      'topHoje' => todos('SELECT caminho, COUNT(*) n, COUNT(DISTINCT visitante) v FROM acessos WHERE dia = CURDATE() GROUP BY caminho ORDER BY n DESC LIMIT 6'),
      'agora' => todos('SELECT caminho, COUNT(DISTINCT visitante) v FROM acessos WHERE hora > NOW() - INTERVAL 5 MINUTE GROUP BY caminho ORDER BY v DESC LIMIT 6'),
      'atividade' => todos("SELECT tipo, dados, criado FROM eventos WHERE tipo IN ('cadastro','avaliacao','avaliacao_ranking','push_ativado','compartilhar','conta_confirmada','aqwdle_vitoria','desafio_visita','enquete_voto') ORDER BY id DESC LIMIT 14"),
      'ultimosCadastros' => todos('SELECT id, usuario, jogos, criado, confirmado IS NOT NULL AS confirmado FROM usuarios ORDER BY id DESC LIMIT 6'),
      'cronUltimo' => $cron,
      'titulos' => titulosConteudo(),
    ]);
  }

  case 'pulso': {
    // Atualização leve a cada 30 s (pessoas online e páginas abertas agora)
    responder([
      'online' => um('SELECT COUNT(DISTINCT visitante) FROM acessos WHERE hora > NOW() - INTERVAL 5 MINUTE'),
      'paginasHoje' => um('SELECT COUNT(*) FROM acessos WHERE dia = CURDATE()'),
      'visitantesHoje' => um('SELECT COUNT(DISTINCT visitante) FROM acessos WHERE dia = CURDATE()'),
      'denunciasAbertas' => um('SELECT COUNT(DISTINCT mensagem_id) FROM denuncias WHERE resolvida = 0'),
      'agora' => todos('SELECT caminho, COUNT(DISTINCT visitante) v FROM acessos WHERE hora > NOW() - INTERVAL 5 MINUTE GROUP BY caminho ORDER BY v DESC LIMIT 6'),
    ]);
  }

  // =====================================================================
  // TRÁFEGO
  // =====================================================================
  case 'trafego': {
    $dias = diasParam();
    $p = [$dias];
    $per = 'dia > CURDATE() - INTERVAL ? DAY';
    $ant = 'dia > CURDATE() - INTERVAL ? DAY AND dia <= CURDATE() - INTERVAL ? DAY';
    $resumo = function (string $where, array $par) {
      $q = db()->prepare("SELECT COUNT(*) paginas, COUNT(DISTINCT visitante, dia) visitas, COUNT(DISTINCT dia) dias FROM acessos WHERE $where");
      $q->execute($par); return $q->fetch();
    };
    $atual = $resumo($per, $p); $antes = $resumo($ant, [$dias * 2, $dias]);
    $profund = function (string $where, array $par) {
      $q = db()->prepare("SELECT SUM(n = 1) um FROM (SELECT COUNT(*) n FROM acessos WHERE $where GROUP BY visitante, dia) t");
      $q->execute($par); return (int)$q->fetchColumn();
    };
    $top = function (string $col, int $lim = 15) use ($dias) {
      return todos("SELECT $col AS chave, COUNT(*) n, COUNT(DISTINCT visitante, dia) v FROM acessos WHERE dia > CURDATE() - INTERVAL ? DAY AND $col IS NOT NULL GROUP BY $col ORDER BY n DESC LIMIT $lim", [$dias]);
    };
    // Canais (agrupados a partir do site de origem e da utm)
    $canais = [];
    foreach (todos("SELECT referencia, utm, COUNT(*) n, COUNT(DISTINCT visitante, dia) v FROM acessos WHERE $per GROUP BY referencia, utm", $p) as $r) {
      $c = canal($r['referencia'], $r['utm']);
      $canais[$c] ??= ['chave' => $c, 'n' => 0, 'v' => 0];
      $canais[$c]['n'] += (int)$r['n']; $canais[$c]['v'] += (int)$r['v'];
    }
    usort($canais, fn($a, $b) => $b['v'] <=> $a['v']);
    // Canal por dia (para o gráfico empilhado)
    $canalDia = [];
    foreach (todos("SELECT dia, referencia, utm, COUNT(DISTINCT visitante) v FROM acessos WHERE $per GROUP BY dia, referencia, utm", $p) as $r) {
      $c = canal($r['referencia'], $r['utm']);
      $canalDia[$c][$r['dia']] = ($canalDia[$c][$r['dia']] ?? 0) + (int)$r['v'];
    }
    // Página de entrada (primeira página de cada visita)
    $entradas = todos("SELECT a.caminho chave, COUNT(*) n FROM acessos a JOIN (SELECT MIN(id) id FROM acessos WHERE $per GROUP BY visitante, dia) f ON f.id = a.id GROUP BY a.caminho ORDER BY n DESC LIMIT 15", $p);
    // Mapa de calor: dia da semana x hora
    $calor = todos("SELECT DAYOFWEEK(dia) - 1 d, HOUR(hora) h, COUNT(*) n FROM acessos WHERE $per GROUP BY d, h", $p);
    // Profundidade: páginas por visita
    $prof = todos("SELECT CASE WHEN n = 1 THEN '1 página' WHEN n = 2 THEN '2 páginas' WHEN n <= 5 THEN '3 a 5' WHEN n <= 10 THEN '6 a 10' ELSE 'mais de 10' END chave, COUNT(*) n
      FROM (SELECT COUNT(*) n FROM acessos WHERE $per GROUP BY visitante, dia) t GROUP BY chave ORDER BY MIN(n)", $p);
    $secoes = todos("SELECT " . SQL_SECAO . " chave, COUNT(*) n, COUNT(DISTINCT visitante, dia) v FROM acessos WHERE $per GROUP BY chave ORDER BY n DESC", $p);
    $secoesAntes = [];
    foreach (todos("SELECT " . SQL_SECAO . " chave, COUNT(*) n FROM acessos WHERE $ant GROUP BY chave", [$dias * 2, $dias]) as $r) $secoesAntes[$r['chave']] = (int)$r['n'];
    foreach ($secoes as &$s) $s['antes'] = $secoesAntes[$s['chave']] ?? 0;
    unset($s);
    $disp = todos("SELECT dispositivo chave, COUNT(*) n, COUNT(DISTINCT visitante, dia) v FROM acessos WHERE $per GROUP BY dispositivo ORDER BY v DESC", $p);
    responder([
      'dias' => $dias,
      'resumo' => ['atual' => $atual + ['rejeicao' => $profund($per, $p)], 'antes' => $antes + ['rejeicao' => $profund($ant, [$dias * 2, $dias])]],
      'visitantes' => serie("SELECT dia, COUNT(DISTINCT visitante) n FROM acessos WHERE $per GROUP BY dia", $dias, $p),
      'paginas' => serie("SELECT dia, COUNT(*) n FROM acessos WHERE $per GROUP BY dia", $dias, $p),
      'visitantesAntes' => serie("SELECT dia + INTERVAL $dias DAY dia, COUNT(DISTINCT visitante) n FROM acessos WHERE $ant GROUP BY dia", $dias, [$dias * 2, $dias]),
      'canais' => $canais, 'canalDia' => $canalDia, 'entradas' => $entradas, 'calor' => $calor, 'profundidade' => $prof, 'secoes' => $secoes,
      'topPaginas' => $top('caminho', 30), 'topReferencias' => $top('referencia', 20), 'utm' => $top('utm', 20), 'dispositivos' => $disp,
      'buscas' => todos("SELECT dados AS chave, COUNT(*) n FROM eventos WHERE tipo = 'busca' AND criado > NOW() - INTERVAL ? DAY GROUP BY dados ORDER BY n DESC LIMIT 20", $p),
      'agora' => todos('SELECT caminho, COUNT(DISTINCT visitante) v FROM acessos WHERE hora > NOW() - INTERVAL 5 MINUTE GROUP BY caminho ORDER BY v DESC LIMIT 10'),
      'titulos' => titulosConteudo(),
    ]);
  }

  case 'trafego_csv': {
    $dias = diasParam(90);
    log_admin($adm, 'exportar_trafego', (string)$dias);
    csv('aqwbrasil-trafego', ['dia', 'visitantes', 'paginas_vistas', 'celular', 'computador', 'tablet'],
      todos("SELECT dia, COUNT(DISTINCT visitante), COUNT(*), SUM(dispositivo = 'celular'), SUM(dispositivo = 'computador'), SUM(dispositivo = 'tablet') FROM acessos WHERE dia > CURDATE() - INTERVAL ? DAY GROUP BY dia ORDER BY dia", [$dias]));
  }

  // Desempenho de cada notícia e guia (a partir do contador próprio)
  case 'desempenho': {
    $dias = diasParam();
    $re = '^/(noticias|guias|videos)/[^/]+/?$';
    $lista = todos("SELECT caminho, COUNT(*) n, COUNT(DISTINCT visitante, dia) v, MIN(dia) primeiro,
        SUM(dia > CURDATE() - INTERVAL 7 DAY) n7, SUM(dia <= CURDATE() - INTERVAL 7 DAY AND dia > CURDATE() - INTERVAL 14 DAY) n7antes,
        SUM(dia = CURDATE()) hoje
      FROM acessos WHERE dia > CURDATE() - INTERVAL ? DAY AND caminho REGEXP ? GROUP BY caminho ORDER BY n DESC LIMIT 150", [max($dias, 14), $re]);
    $ent = [];
    foreach (todos("SELECT a.caminho, COUNT(*) n, SUM(a.referencia IS NOT NULL) externos FROM acessos a JOIN (SELECT MIN(id) id FROM acessos WHERE dia > CURDATE() - INTERVAL ? DAY GROUP BY visitante, dia) f ON f.id = a.id WHERE a.caminho REGEXP ? GROUP BY a.caminho", [max($dias, 14), $re]) as $r) $ent[$r['caminho']] = $r;
    $t = titulosConteudo();
    foreach ($lista as &$l) {
      $l['entradas'] = (int)($ent[$l['caminho']]['n'] ?? 0);
      $l['externos'] = (int)($ent[$l['caminho']]['externos'] ?? 0);
      $l['titulo'] = $t[rtrim($l['caminho'], '/') . '/'] ?? null;
      $l['tipo'] = explode('/', $l['caminho'])[1];
    }
    unset($l);
    $porTipo = todos("SELECT SUBSTRING_INDEX(SUBSTRING_INDEX(caminho, '/', 2), '/', -1) tipo, DATE(dia) dia, COUNT(*) n FROM acessos WHERE dia > CURDATE() - INTERVAL ? DAY AND caminho REGEXP ? GROUP BY tipo, dia", [$dias, $re]);
    $series = [];
    foreach (['noticias', 'guias', 'videos'] as $tp) {
      $m = []; foreach ($porTipo as $r) if ($r['tipo'] === $tp) $m[$r['dia']] = (int)$r['n'];
      $s = []; for ($i = $dias - 1; $i >= 0; $i--) { $d = date('Y-m-d', strtotime("-$i day")); $s[] = ['dia' => $d, 'n' => $m[$d] ?? 0]; }
      $series[$tp] = $s;
    }
    responder(['dias' => $dias, 'itens' => $lista, 'series' => $series]);
  }

  // =====================================================================
  // ENGAJAMENTO (eventos, funil, avaliador, AQWdle, compartilhamentos)
  // =====================================================================
  case 'engajamento': {
    $dias = diasParam();
    $p = [$dias];
    $evPer = 'criado >= CURDATE() - INTERVAL ? DAY';
    $tipos = todos("SELECT tipo, COUNT(*) n FROM eventos WHERE $evPer GROUP BY tipo ORDER BY n DESC", [$dias - 1]);
    $tiposAntes = [];
    foreach (todos("SELECT tipo, COUNT(*) n FROM eventos WHERE criado >= CURDATE() - INTERVAL ? DAY AND criado < CURDATE() - INTERVAL ? DAY GROUP BY tipo", [$dias * 2 - 1, $dias - 1]) as $r) $tiposAntes[$r['tipo']] = (int)$r['n'];
    foreach ($tipos as &$t) $t['antes'] = $tiposAntes[$t['tipo']] ?? 0;
    unset($t);
    $serieTipo = fn(string $tipo) => serie("SELECT DATE(criado) dia, COUNT(*) n FROM eventos WHERE tipo = ? AND $evPer GROUP BY DATE(criado)", $dias, [$tipo, $dias - 1]);
    $visitas = um('SELECT COUNT(DISTINCT visitante, dia) FROM acessos WHERE dia > CURDATE() - INTERVAL ? DAY', $p);
    $avalVisitas = um("SELECT COUNT(DISTINCT visitante, dia) FROM acessos WHERE dia > CURDATE() - INTERVAL ? DAY AND (caminho LIKE '/avaliar-conta%' OR caminho LIKE '/a/%')", $p);
    $ev = fn(string $tipo) => um("SELECT COUNT(*) FROM eventos WHERE tipo = ? AND $evPer", [$tipo, $dias - 1]);
    $funil = [
      ['etapa' => 'Visitas ao site', 'n' => $visitas],
      ['etapa' => 'Visitas ao Avaliador', 'n' => $avalVisitas],
      ['etapa' => 'Avaliações feitas', 'n' => $ev('avaliacao')],
      ['etapa' => 'Entraram no ranking', 'n' => $ev('avaliacao_ranking')],
      ['etapa' => 'Compartilharam', 'n' => $ev('compartilhar')],
      ['etapa' => 'Criaram conta', 'n' => $ev('cadastro')],
      ['etapa' => 'Ativaram o sino', 'n' => $ev('push_ativado')],
    ];
    $redes = todos("SELECT COALESCE(dados, '(sem detalhe)') chave, COUNT(*) n FROM eventos WHERE tipo = 'compartilhar' AND $evPer GROUP BY dados ORDER BY n DESC", [$dias - 1]);
    $palpites = todos("SELECT dados chave, COUNT(*) n FROM eventos WHERE tipo = 'aqwdle_vitoria' AND $evPer GROUP BY dados ORDER BY CAST(dados AS UNSIGNED)", [$dias - 1]);
    $pushCliques = todos("SELECT dados chave, COUNT(*) n FROM eventos WHERE tipo = 'push_clique' AND $evPer GROUP BY dados ORDER BY n DESC LIMIT 10", [$dias - 1]);
    responder([
      'dias' => $dias, 'tipos' => $tipos, 'funil' => $funil, 'redes' => $redes, 'palpites' => $palpites, 'pushCliques' => $pushCliques,
      'series' => ['avaliacao' => $serieTipo('avaliacao'), 'compartilhar' => $serieTipo('compartilhar'), 'cadastro' => $serieTipo('cadastro'),
        'push_ativado' => $serieTipo('push_ativado'), 'aqwdle_jogo' => $serieTipo('aqwdle_jogo'), 'aqwdle_vitoria' => $serieTipo('aqwdle_vitoria'),
        'busca' => $serieTipo('busca'), 'desafio_visita' => $serieTipo('desafio_visita'), 'enquete_voto' => $serieTipo('enquete_voto'), 'login' => $serieTipo('login')],
      'buscasRecentes' => todos("SELECT dados, criado FROM eventos WHERE tipo = 'busca' ORDER BY id DESC LIMIT 25"),
      'buscasTop' => todos("SELECT dados chave, COUNT(*) n FROM eventos WHERE tipo = 'busca' AND $evPer GROUP BY dados ORDER BY n DESC LIMIT 25", [$dias - 1]),
    ]);
  }

  case 'avaliador_stats': {
    $dias = diasParam();
    $notas = array_fill(0, 11, 0);
    foreach (todos('SELECT FLOOR(nota) f, COUNT(*) n FROM avaliacoes GROUP BY f') as $r) $notas[min(10, max(0, (int)$r['f']))] += (int)$r['n'];
    $niveis = todos("SELECT CASE WHEN nivel < 30 THEN '1–29' WHEN nivel < 60 THEN '30–59' WHEN nivel < 80 THEN '60–79' WHEN nivel < 100 THEN '80–99' ELSE '100' END chave, COUNT(*) n FROM avaliacoes GROUP BY chave ORDER BY MIN(nivel)");
    responder([
      'total' => um('SELECT COUNT(*) FROM avaliacoes'),
      'noRanking' => um('SELECT COUNT(*) FROM avaliacoes WHERE no_ranking = 1'),
      'media' => (float)db()->query('SELECT ROUND(AVG(nota), 2) FROM avaliacoes')->fetchColumn(),
      'mediaItens' => (float)db()->query('SELECT ROUND(AVG(nota_itens), 2) FROM avaliacoes')->fetchColumn(),
      'mediaBadges' => (float)db()->query('SELECT ROUND(AVG(nota_badges), 2) FROM avaliacoes')->fetchColumn(),
      'semana' => um('SELECT COUNT(*) FROM avaliacoes WHERE visita >= CURDATE() - INTERVAL 6 DAY'),
      'novas' => serie('SELECT DATE(criado) dia, COUNT(*) n FROM avaliacoes WHERE criado >= CURDATE() - INTERVAL ? DAY GROUP BY DATE(criado)', $dias, [$dias - 1]),
      'visitas' => serie('SELECT DATE(visita) dia, COUNT(*) n FROM avaliacoes WHERE visita >= CURDATE() - INTERVAL ? DAY GROUP BY DATE(visita)', $dias, [$dias - 1]),
      'notas' => $notas, 'niveis' => $niveis,
      'classes' => todos('SELECT classe chave, COUNT(*) n, ROUND(AVG(nota), 1) media FROM avaliacoes WHERE classe IS NOT NULL GROUP BY classe ORDER BY n DESC LIMIT 15'),
      'retratos' => ['prontos' => um('SELECT COUNT(*) FROM avaliacoes WHERE retrato_em IS NOT NULL'), 'fila' => um('SELECT COUNT(*) FROM avaliacoes WHERE retrato_pedido IS NOT NULL')],
    ]);
  }

  // =====================================================================
  // RANKINGS (todos juntos)
  // =====================================================================
  case 'rankings': {
    $pdo = db();
    // 1) Ranking de badges (página /ranking)
    $badges = $pdo->query('SELECT id, nome, nivel, classe, guild, faccao, badges, lendarias, criado, atualizado, falhas FROM ranking ORDER BY badges DESC, nivel DESC, criado ASC LIMIT 500')->fetchAll();
    // 2) Ranking do Avaliador (contas que pediram para entrar)
    $av = [];
    foreach ($pdo->query('SELECT chave, nome, nivel, classe, nota, nota_itens, nota_badges, dados, criado, atualizado, visita, retrato_em FROM avaliacoes WHERE no_ranking = 1 ORDER BY nota DESC, nota_itens DESC, nota_badges DESC, criado ASC LIMIT 300') as $l) {
      $d = json_decode((string)$l['dados'], true) ?: [];
      $av[] = ['chave' => $l['chave'], 'nome' => $l['nome'], 'nivel' => (int)$l['nivel'], 'classe' => $l['classe'], 'nota' => (float)$l['nota'],
        'itens' => $l['nota_itens'] === null ? null : (float)$l['nota_itens'], 'badges' => (float)$l['nota_badges'], 'titulo' => $d['titulo'] ?? null,
        'raros' => (int)($d['itens']['contagem']['raros'] ?? 0), 'totalBadges' => (int)($d['badges']['total'] ?? 0),
        'atualizado' => $l['atualizado'], 'visita' => $l['visita'], 'retrato' => retratoUrl($l)];
    }
    // 3) Contas com mais itens raros (todas as avaliadas, entre as 400 de maior nota)
    $raras = [];
    foreach ($pdo->query('SELECT chave, nome, nivel, classe, nota, dados, no_ranking, retrato_em FROM avaliacoes ORDER BY nota_itens DESC, nota DESC LIMIT 400') as $l) {
      $d = json_decode((string)$l['dados'], true) ?: [];
      $c = $d['itens']['contagem'] ?? [];
      $raras[] = ['chave' => $l['chave'], 'nome' => $l['nome'], 'nivel' => (int)$l['nivel'], 'classe' => $l['classe'], 'nota' => (float)$l['nota'], 'noRanking' => (bool)$l['no_ranking'],
        'raros' => (int)($c['raros'] ?? 0), 'lendarios' => (int)($c['lendarios'] ?? $c['lendarias'] ?? 0), 'total' => (int)($c['total'] ?? 0), 'retrato' => retratoUrl($l)];
    }
    usort($raras, fn($a, $b) => [$b['raros'], $b['nota']] <=> [$a['raros'], $a['nota']]);
    $raras = array_slice($raras, 0, 100);
    // 4) Desafio da semana: líderes desta semana e campeões anteriores
    $ini = new DateTimeImmutable('monday this week 00:00');
    $q = $pdo->prepare('SELECT nome, nivel, classe, nota, dados, visita, retrato_em FROM avaliacoes WHERE no_ranking = 1 AND visita >= ? AND visita < ? ORDER BY nota DESC, nota_itens DESC, nota_badges DESC, visita ASC LIMIT 20');
    $q->execute([$ini->format('Y-m-d H:i:s'), $ini->modify('+7 days')->format('Y-m-d H:i:s')]);
    $semana = array_map(function ($l) { $d = json_decode((string)$l['dados'], true) ?: []; return ['nome' => $l['nome'], 'nivel' => (int)$l['nivel'], 'classe' => $l['classe'], 'nota' => (float)$l['nota'], 'titulo' => $d['titulo'] ?? null, 'visita' => $l['visita'], 'retrato' => retratoUrl($l)]; }, $q->fetchAll());
    $campeoes = [];
    foreach ($pdo->query("SELECT chave, valor FROM meta WHERE chave LIKE 'desafio:%' ORDER BY chave DESC LIMIT 30") as $m) {
      $v = json_decode((string)$m['valor'], true) ?: [];
      $campeoes[] = ['semana' => substr($m['chave'], 8)] + $v;
    }
    $avaliadasSemana = um('SELECT COUNT(*) FROM avaliacoes WHERE visita >= ?', [$ini->format('Y-m-d H:i:s')]);
    // 5) Guilds e classes (do ranking de badges e do Avaliador)
    $guilds = $pdo->query('SELECT guild chave, COUNT(*) membros, SUM(badges) badges, ROUND(AVG(nivel)) nivel, MAX(badges) melhor FROM ranking WHERE guild IS NOT NULL GROUP BY guild ORDER BY membros DESC, badges DESC LIMIT 50')->fetchAll();
    $classes = $pdo->query('SELECT classe chave, SUM(n) n, ROUND(SUM(soma) / SUM(n), 1) media FROM (
        SELECT classe, COUNT(*) n, SUM(nota) soma FROM avaliacoes WHERE classe IS NOT NULL GROUP BY classe
        UNION ALL SELECT classe, COUNT(*) n, NULL FROM ranking WHERE classe IS NOT NULL GROUP BY classe) t GROUP BY classe ORDER BY n DESC LIMIT 30')->fetchAll();
    // 6) Contas mais procuradas no Avaliador e as que mais atraíram desafiantes (links /a/NICK)
    $procuradas = [];
    foreach ($pdo->query("SELECT dados FROM eventos WHERE tipo = 'avaliacao' AND criado > NOW() - INTERVAL 30 DAY AND dados IS NOT NULL ORDER BY id DESC LIMIT 5000") as $r) {
      $nome = trim(preg_replace('/\s+\d+(\.\d+)?$/', '', (string)$r['dados']));
      if ($nome === '') continue;
      $k = mb_strtolower($nome);
      $procuradas[$k] ??= ['nome' => $nome, 'n' => 0];
      $procuradas[$k]['n']++;
    }
    usort($procuradas, fn($a, $b) => $b['n'] <=> $a['n']);
    $desafiadas = $pdo->query("SELECT dados nome, COUNT(*) n, MAX(criado) ultimo FROM eventos WHERE tipo = 'desafio_visita' AND dados IS NOT NULL GROUP BY dados ORDER BY n DESC LIMIT 50")->fetchAll();
    // 7) Comunidade: quem mais conversa no chat
    $falantes = $pdo->query('SELECT u.id, u.usuario, u.cor, u.papel, COUNT(*) n, SUM(c.criado > NOW() - INTERVAL 7 DAY) n7, MAX(c.criado) ultimo
      FROM chat c JOIN usuarios u ON u.id = c.usuario_id WHERE c.criado > NOW() - INTERVAL 30 DAY GROUP BY u.id ORDER BY n DESC LIMIT 50')->fetchAll();
    // 8) AQWdle: em quantos palpites a galera acerta
    $aqwdle = $pdo->query("SELECT dados chave, COUNT(*) n FROM eventos WHERE tipo = 'aqwdle_vitoria' AND criado > NOW() - INTERVAL 30 DAY GROUP BY dados ORDER BY CAST(dados AS UNSIGNED)")->fetchAll();
    $aqwdleJogos = um("SELECT COUNT(*) FROM eventos WHERE tipo = 'aqwdle_jogo' AND criado > NOW() - INTERVAL 30 DAY");
    responder([
      'badges' => $badges, 'avaliador' => $av, 'raras' => $raras, 'semana' => $semana, 'avaliadasSemana' => $avaliadasSemana, 'inicioSemana' => $ini->format('Y-m-d'),
      'campeoes' => $campeoes, 'guilds' => $guilds, 'classes' => $classes, 'procuradas' => array_slice($procuradas, 0, 50), 'desafiadas' => $desafiadas,
      'falantes' => $falantes, 'aqwdle' => $aqwdle, 'aqwdleJogos' => $aqwdleJogos,
      'totais' => ['badges' => um('SELECT COUNT(*) FROM ranking'), 'avaliador' => um('SELECT COUNT(*) FROM avaliacoes WHERE no_ranking = 1'), 'avaliadas' => um('SELECT COUNT(*) FROM avaliacoes')],
    ]);
  }

  case 'ranking': responder(['jogadores' => db()->query('SELECT id, nome, nivel, classe, guild, badges, lendarias, criado, atualizado, falhas FROM ranking ORDER BY badges DESC, nivel DESC LIMIT 500')->fetchAll()]);

  case 'ranking_remover': {
    exigirPost();
    $id = (int)(corpoJson()['id'] ?? 0);
    $pdo->prepare('DELETE FROM ranking WHERE id = ?')->execute([$id]);
    log_admin($adm, 'ranking_remover', (string)$id);
    responder(['ok' => true]);
  }

  case 'ranking_reconferir': {
    // Força a nova leitura na character page na próxima visita ao ranking
    exigirPost();
    $id = (int)(corpoJson()['id'] ?? 0);
    if ($id) $pdo->prepare("UPDATE ranking SET atualizado = '2000-01-01 00:00:00', falhas = 0 WHERE id = ?")->execute([$id]);
    else $pdo->exec("UPDATE ranking SET atualizado = '2000-01-01 00:00:00'");
    log_admin($adm, 'ranking_reconferir', $id ? (string)$id : 'todos');
    responder(['ok' => true]);
  }

  case 'avaliacao_acao': {
    exigirPost();
    $d = corpoJson();
    $chave = mb_strtolower(trim((string)($d['chave'] ?? '')));
    if ($chave === '') responder(['erro' => 'Conta não informada.'], 400);
    switch ($d['op'] ?? '') {
      case 'tirar_ranking': $pdo->prepare('UPDATE avaliacoes SET no_ranking = 0 WHERE chave = ?')->execute([$chave]); break;
      case 'por_ranking': $pdo->prepare('UPDATE avaliacoes SET no_ranking = 1 WHERE chave = ?')->execute([$chave]); break;
      case 'reavaliar': $pdo->prepare("UPDATE avaliacoes SET atualizado = '2000-01-01 00:00:00' WHERE chave = ?")->execute([$chave]); break;
      case 'tirar_semana': $pdo->prepare('UPDATE avaliacoes SET visita = NULL WHERE chave = ?')->execute([$chave]); break;
      case 'apagar': $pdo->prepare('DELETE FROM avaliacoes WHERE chave = ?')->execute([$chave]); break;
      default: responder(['erro' => 'Operação desconhecida.'], 400);
    }
    log_admin($adm, 'avaliacao_' . $d['op'], $chave);
    responder(['ok' => true]);
  }

  // =====================================================================
  // CADASTROS
  // =====================================================================
  case 'usuarios': {
    $busca = trim((string)($_GET['busca'] ?? ''));
    $pag = max(1, (int)($_GET['pagina'] ?? 1));
    $where = '1'; $par = [];
    if ($busca !== '') { $where = '(usuario LIKE ? OR email LIKE ? OR telefone LIKE ? OR nick_aqw LIKE ? OR nick_aq3d LIKE ? OR nick_infinity LIKE ?)'; $par = array_fill(0, 6, "%$busca%"); }
    $filtros = ['banidos' => 'banido_ate > NOW()', 'pendentes' => 'confirmado IS NULL', 'equipe' => "papel <> 'player'", 'ativos' => 'ultimo_acesso > NOW() - INTERVAL 7 DAY',
      'inativos' => '(ultimo_acesso IS NULL OR ultimo_acesso < NOW() - INTERVAL 30 DAY)', 'aqw' => "FIND_IN_SET('aqw', jogos)", 'aq3d' => "FIND_IN_SET('aq3d', jogos)", 'infinity' => "FIND_IN_SET('infinity', jogos)"];
    if (isset($filtros[$_GET['filtro'] ?? ''])) $where .= ' AND ' . $filtros[$_GET['filtro']];
    $ordens = ['recentes' => 'id DESC', 'antigos' => 'id ASC', 'acesso' => 'ultimo_acesso IS NULL, ultimo_acesso DESC', 'mensagens' => 'mensagens DESC', 'nome' => 'usuario ASC'];
    $ordem = $ordens[$_GET['ordem'] ?? ''] ?? 'id DESC';
    $total = $pdo->prepare("SELECT COUNT(*) FROM usuarios WHERE $where"); $total->execute($par);
    $q = $pdo->prepare("SELECT id, usuario, email, telefone, jogos, nick_aqw, nick_aq3d, nick_infinity, papel, cor, confirmado, banido_ate, ban_motivo, criado, ultimo_acesso,
        (SELECT COUNT(*) FROM chat c WHERE c.usuario_id = usuarios.id) AS mensagens FROM usuarios WHERE $where ORDER BY $ordem LIMIT 50 OFFSET " . (($pag - 1) * 50));
    $q->execute($par);
    responder(['total' => (int)$total->fetchColumn(), 'pagina' => $pag, 'usuarios' => $q->fetchAll()]);
  }

  case 'cadastros_stats': {
    $dias = diasParam();
    $jogos = [];
    foreach (['aqw', 'aq3d', 'infinity'] as $j) $jogos[] = ['chave' => $j, 'n' => um('SELECT COUNT(*) FROM usuarios WHERE FIND_IN_SET(?, jogos)', [$j])];
    responder([
      'total' => um('SELECT COUNT(*) FROM usuarios'), 'confirmados' => um('SELECT COUNT(*) FROM usuarios WHERE confirmado IS NOT NULL'),
      'ativos1' => um('SELECT COUNT(*) FROM usuarios WHERE ultimo_acesso > NOW() - INTERVAL 1 DAY'),
      'ativos7' => um('SELECT COUNT(*) FROM usuarios WHERE ultimo_acesso > NOW() - INTERVAL 7 DAY'),
      'ativos30' => um('SELECT COUNT(*) FROM usuarios WHERE ultimo_acesso > NOW() - INTERVAL 30 DAY'),
      'suspensos' => um('SELECT COUNT(*) FROM usuarios WHERE banido_ate > NOW()'),
      'comNick' => um('SELECT COUNT(*) FROM usuarios WHERE nick_aqw IS NOT NULL OR nick_aq3d IS NOT NULL OR nick_infinity IS NOT NULL'),
      'comTelefone' => um('SELECT COUNT(*) FROM usuarios WHERE telefone IS NOT NULL AND telefone <> \'\''),
      'comPush' => um('SELECT COUNT(DISTINCT usuario_id) FROM push WHERE usuario_id IS NOT NULL'),
      'papeis' => todos('SELECT papel chave, COUNT(*) n FROM usuarios GROUP BY papel ORDER BY n DESC'),
      'jogos' => $jogos,
      'serie' => serie('SELECT DATE(criado) dia, COUNT(*) n FROM usuarios WHERE criado >= CURDATE() - INTERVAL ? DAY GROUP BY DATE(criado)', $dias, [$dias - 1]),
      'serieConfirmados' => serie('SELECT DATE(criado) dia, COUNT(*) n FROM usuarios WHERE confirmado IS NOT NULL AND criado >= CURDATE() - INTERVAL ? DAY GROUP BY DATE(criado)', $dias, [$dias - 1]),
      'logins' => serie("SELECT DATE(criado) dia, COUNT(*) n FROM eventos WHERE tipo = 'login' AND criado >= CURDATE() - INTERVAL ? DAY GROUP BY DATE(criado)", $dias, [$dias - 1]),
      'acumulado' => um('SELECT COUNT(*) FROM usuarios WHERE criado < CURDATE() - INTERVAL ? DAY', [$dias - 1]),
    ]);
  }

  case 'usuario_detalhe': {
    $id = (int)($_GET['id'] ?? 0);
    $q = $pdo->prepare('SELECT id, usuario, email, telefone, jogos, nick_aqw, nick_aq3d, nick_infinity, maior13, aceite_termos, confirmado, papel, banido_ate, ban_motivo, cor, criado, ultimo_acesso FROM usuarios WHERE id = ?');
    $q->execute([$id]);
    $u = $q->fetch();
    if (!$u) responder(['erro' => 'Conta não encontrada.'], 404);
    $nicks = array_values(array_filter([$u['nick_aqw']]));
    $rank = null; $aval = null;
    if ($nicks) {
      $r = $pdo->prepare('SELECT nome, nivel, classe, guild, badges FROM ranking WHERE chave = ?'); $r->execute([mb_strtolower($nicks[0])]); $rank = $r->fetch() ?: null;
      $r = $pdo->prepare('SELECT nome, nota, no_ranking, atualizado FROM avaliacoes WHERE chave = ?'); $r->execute([mb_strtolower($nicks[0])]); $aval = $r->fetch() ?: null;
    }
    responder([
      'usuario' => $u,
      'sessoes' => todos('SELECT criado, expira, ua FROM sessoes WHERE usuario_id = ? AND expira > NOW() ORDER BY criado DESC LIMIT 10', [$id]),
      'mensagens' => todos('SELECT id, sala, texto, criado, oculto, motivo_oculto, (SELECT COUNT(*) FROM denuncias d WHERE d.mensagem_id = chat.id) denuncias FROM chat WHERE usuario_id = ? ORDER BY id DESC LIMIT 30', [$id]),
      'totais' => [
        'mensagens' => um('SELECT COUNT(*) FROM chat WHERE usuario_id = ?', [$id]),
        'ocultas' => um('SELECT COUNT(*) FROM chat WHERE usuario_id = ? AND oculto = 1', [$id]),
        'denunciasRecebidas' => um('SELECT COUNT(*) FROM denuncias d JOIN chat c ON c.id = d.mensagem_id WHERE c.usuario_id = ?', [$id]),
        'denunciasFeitas' => um('SELECT COUNT(*) FROM denuncias WHERE denunciante_id = ?', [$id]),
        'push' => um('SELECT COUNT(*) FROM push WHERE usuario_id = ?', [$id]),
      ],
      'ranking' => $rank, 'avaliacao' => $aval,
      'historico' => todos("SELECT l.acao, l.criado, u.usuario FROM admin_log l LEFT JOIN usuarios u ON u.id = l.usuario_id WHERE l.alvo = ? AND l.acao LIKE 'usuario_%' ORDER BY l.id DESC LIMIT 15", [(string)$id]),
    ]);
  }

  case 'usuario_acao': {
    exigirPost();
    $d = corpoJson();
    $id = (int)($d['id'] ?? 0);
    $op = (string)($d['op'] ?? '');
    if ($id === (int)$adm['id'] && in_array($op, ['banir', 'excluir', 'papel', 'sessoes', 'limpar_chat'], true)) responder(['erro' => 'Você não pode fazer isso com a sua própria conta.'], 400);
    $q = $pdo->prepare('SELECT * FROM usuarios WHERE id = ?'); $q->execute([$id]);
    $alvo = $q->fetch();
    if (!$alvo) responder(['erro' => 'Conta não encontrada.'], 404);
    $extra = [];
    switch ($op) {
      case 'banir':
        $dias = max(1, min(3650, (int)($d['dias'] ?? 7)));
        $pdo->prepare('UPDATE usuarios SET banido_ate = NOW() + INTERVAL ? DAY, ban_motivo = ? WHERE id = ?')->execute([$dias, mb_substr((string)($d['motivo'] ?? ''), 0, 200) ?: null, $id]);
        $pdo->prepare('DELETE FROM sessoes WHERE usuario_id = ?')->execute([$id]);
        if (!empty($d['limparChat'])) $pdo->prepare("UPDATE chat SET oculto = 1, motivo_oculto = 'moderação' WHERE usuario_id = ? AND criado > NOW() - INTERVAL 1 DAY")->execute([$id]);
        break;
      case 'desbanir': $pdo->prepare('UPDATE usuarios SET banido_ate = NULL, ban_motivo = NULL WHERE id = ?')->execute([$id]); break;
      case 'confirmar': $pdo->prepare('UPDATE usuarios SET confirmado = COALESCE(confirmado, NOW()), token_confirma = NULL WHERE id = ?')->execute([$id]); break;
      case 'papel':
        $papel = in_array($d['papel'] ?? '', ['player', 'mod', 'admin'], true) ? $d['papel'] : 'player';
        $pdo->prepare('UPDATE usuarios SET papel = ? WHERE id = ?')->execute([$papel, $id]);
        break;
      case 'sessoes': $pdo->prepare('DELETE FROM sessoes WHERE usuario_id = ?')->execute([$id]); break;
      case 'limpar_chat': $pdo->prepare("UPDATE chat SET oculto = 1, motivo_oculto = 'moderação' WHERE usuario_id = ?")->execute([$id]); break;
      case 'editar': {
        $limpo = fn($v, $max) => ($v = trim((string)$v)) === '' ? null : mb_substr($v, 0, $max);
        $nick = function ($v) { $v = trim((string)$v); if ($v === '') return null; if (!preg_match('/^[A-Za-z0-9 _\-]{1,30}$/', $v)) responder(['erro' => 'Nick inválido: ' . $v], 400); return $v; };
        $jogos = implode(',', array_values(array_intersect(['aqw', 'aq3d', 'infinity'], (array)($d['jogos'] ?? []))));
        $tel = $limpo($d['telefone'] ?? '', 20);
        if ($tel !== null && !preg_match('/^[\d\s()+-]{8,20}$/', $tel)) responder(['erro' => 'Telefone inválido.'], 400);
        $email = mb_strtolower(trim((string)($d['email'] ?? $alvo['email'])));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) responder(['erro' => 'E-mail inválido.'], 400);
        if ($email !== $alvo['email'] && um('SELECT COUNT(*) FROM usuarios WHERE email = ? AND id <> ?', [$email, $id])) responder(['erro' => 'Esse e-mail já está em outra conta.'], 409);
        $pdo->prepare('UPDATE usuarios SET email = ?, telefone = ?, jogos = ?, nick_aqw = ?, nick_aq3d = ?, nick_infinity = ? WHERE id = ?')
          ->execute([$email, $tel, $jogos, $nick($d['nick_aqw'] ?? ''), $nick($d['nick_aq3d'] ?? ''), $nick($d['nick_infinity'] ?? ''), $id]);
        break;
      }
      case 'reenviar': {
        if ($alvo['confirmado']) responder(['erro' => 'Essa conta já confirmou o e-mail.'], 400);
        $token = bin2hex(random_bytes(32));
        $pdo->prepare('UPDATE usuarios SET token_confirma = ? WHERE id = ?')->execute([hash('sha256', $token), $id]);
        $ok = enviarEmail($alvo['email'], 'Confirme sua conta no AQWBRASIL', emailModelo("Falta pouco, {$alvo['usuario']}!",
          'Confirme seu e-mail para entrar no bate-papo e participar da comunidade brasileira de AQW, AQ3D e AQWorlds Infinity.', 'Confirmar meu e-mail', SITE_URL . '/api/conta.php?acao=confirmar&token=' . $token));
        if (!$ok) responder(['erro' => 'O envio do e-mail falhou. Veja a caixa de e-mail em Configurações.'], 502);
        break;
      }
      case 'senha': {
        $token = bin2hex(random_bytes(32));
        $pdo->prepare('UPDATE usuarios SET token_senha = ?, token_senha_expira = ? WHERE id = ?')->execute([hash('sha256', $token), date('Y-m-d H:i:s', time() + 3600), $id]);
        $ok = enviarEmail($alvo['email'], 'Redefinir sua senha no AQWBRASIL', emailModelo('Redefinir sua senha',
          "A equipe do AQWBRASIL enviou um link para você criar uma nova senha na conta {$alvo['usuario']}. O link vale por 1 hora.", 'Criar nova senha', SITE_URL . '/redefinir-senha/?token=' . $token));
        if (!$ok) responder(['erro' => 'O envio do e-mail falhou. Veja a caixa de e-mail em Configurações.'], 502);
        break;
      }
      case 'excluir':
        $pdo->prepare('DELETE FROM sessoes WHERE usuario_id = ?')->execute([$id]);
        $pdo->prepare("UPDATE chat SET texto = '[mensagem apagada]', oculto = 1, motivo_oculto = 'conta excluída' WHERE usuario_id = ?")->execute([$id]);
        $pdo->prepare('UPDATE push SET usuario_id = NULL WHERE usuario_id = ?')->execute([$id]);
        $pdo->prepare('DELETE FROM usuarios WHERE id = ?')->execute([$id]);
        break;
      default: responder(['erro' => 'Operação desconhecida.'], 400);
    }
    log_admin($adm, 'usuario_' . $op, (string)$id);
    responder(['ok' => true] + $extra);
  }

  case 'exportar_usuarios': {
    log_admin($adm, 'exportar_usuarios');
    csv('aqwbrasil-cadastros', ['id', 'usuario', 'email', 'telefone', 'jogos', 'nick_aqw', 'nick_aq3d', 'nick_infinity', 'papel', 'confirmado', 'criado', 'ultimo_acesso'],
      $pdo->query('SELECT id, usuario, email, telefone, jogos, nick_aqw, nick_aq3d, nick_infinity, papel, confirmado, criado, ultimo_acesso FROM usuarios ORDER BY id'));
  }

  // =====================================================================
  // CHAT E MODERAÇÃO
  // =====================================================================
  case 'chat': {
    $sala = (string)($_GET['sala'] ?? '');
    $busca = trim((string)($_GET['busca'] ?? ''));
    $where = '1'; $par = [];
    if (in_array($sala, ['geral', 'aqw', 'aq3d', 'infinity'], true)) { $where .= ' AND c.sala = ?'; $par[] = $sala; }
    if ($busca !== '') { $where .= ' AND (c.texto LIKE ? OR u.usuario LIKE ?)'; $par[] = "%$busca%"; $par[] = "%$busca%"; }
    if (($_GET['filtro'] ?? '') === 'ocultas') $where .= ' AND c.oculto = 1';
    if (($_GET['filtro'] ?? '') === 'denunciadas') $where .= ' AND EXISTS (SELECT 1 FROM denuncias d WHERE d.mensagem_id = c.id)';
    $q = $pdo->prepare("SELECT c.id, c.sala, c.texto, c.criado, c.oculto, c.motivo_oculto, u.id AS usuario_id, u.usuario, u.cor, u.papel,
        (SELECT COUNT(*) FROM denuncias d WHERE d.mensagem_id = c.id AND d.resolvida = 0) AS denuncias
      FROM chat c JOIN usuarios u ON u.id = c.usuario_id WHERE $where ORDER BY c.id DESC LIMIT 200");
    $q->execute($par);
    $den = $pdo->query('SELECT d.mensagem_id, COUNT(*) n, GROUP_CONCAT(DISTINCT d.motivo SEPARATOR " | ") motivos, MAX(d.criado) ultimo, c.texto, c.sala, c.oculto, c.criado, u.usuario, u.id usuario_id
      FROM denuncias d JOIN chat c ON c.id = d.mensagem_id JOIN usuarios u ON u.id = c.usuario_id WHERE d.resolvida = 0 GROUP BY d.mensagem_id ORDER BY ultimo DESC LIMIT 100')->fetchAll();
    $salas = [];
    foreach (['geral', 'aqw', 'aq3d', 'infinity'] as $s) $salas[$s] = serie('SELECT DATE(criado) dia, COUNT(*) n FROM chat WHERE sala = ? AND criado >= CURDATE() - INTERVAL 13 DAY GROUP BY DATE(criado)', 14, [$s]);
    responder([
      'mensagens' => $q->fetchAll(), 'denuncias' => $den, 'salas' => $salas,
      'stats' => [
        'hoje' => um('SELECT COUNT(*) FROM chat WHERE criado >= CURDATE()'), 'semana' => um('SELECT COUNT(*) FROM chat WHERE criado > NOW() - INTERVAL 7 DAY'),
        'autores7' => um('SELECT COUNT(DISTINCT usuario_id) FROM chat WHERE criado > NOW() - INTERVAL 7 DAY'),
        'ocultas7' => um('SELECT COUNT(*) FROM chat WHERE oculto = 1 AND criado > NOW() - INTERVAL 7 DAY'),
        'denuncias7' => um('SELECT COUNT(*) FROM denuncias WHERE criado > NOW() - INTERVAL 7 DAY'),
        'online' => um('SELECT COUNT(*) FROM usuarios WHERE ultimo_acesso > NOW() - INTERVAL 3 MINUTE'),
      ],
      'horas' => todos('SELECT HOUR(criado) h, COUNT(*) n FROM chat WHERE criado > NOW() - INTERVAL 30 DAY GROUP BY HOUR(criado) ORDER BY h'),
      'config' => ['fechado' => configDb('chat_fechado') === '1', 'mensagem' => configDb('chat_fechado_msg') ?: '', 'palavras' => configDb('chat_palavras') ?: ''],
    ]);
  }

  case 'chat_acao': {
    exigirPost();
    $d = corpoJson();
    $id = (int)($d['id'] ?? 0);
    $ids = array_values(array_filter(array_map('intval', (array)($d['ids'] ?? [$id]))));
    if (!$ids) responder(['erro' => 'Nenhuma mensagem escolhida.'], 400);
    $in = implode(',', array_fill(0, count($ids), '?'));
    switch ($d['op'] ?? '') {
      case 'ocultar': $pdo->prepare("UPDATE chat SET oculto = 1, motivo_oculto = 'moderação' WHERE id IN ($in)")->execute($ids); $pdo->prepare("UPDATE denuncias SET resolvida = 1 WHERE mensagem_id IN ($in)")->execute($ids); break;
      case 'restaurar': $pdo->prepare("UPDATE chat SET oculto = 0, motivo_oculto = NULL WHERE id IN ($in)")->execute($ids); break;
      case 'apagar': $pdo->prepare("DELETE FROM chat WHERE id IN ($in)")->execute($ids); $pdo->prepare("DELETE FROM denuncias WHERE mensagem_id IN ($in)")->execute($ids); break;
      case 'resolver': $pdo->prepare("UPDATE denuncias SET resolvida = 1 WHERE mensagem_id IN ($in)")->execute($ids); break;
      default: responder(['erro' => 'Operação desconhecida.'], 400);
    }
    log_admin($adm, 'chat_' . $d['op'], implode(',', array_slice($ids, 0, 20)));
    responder(['ok' => true, 'n' => count($ids)]);
  }

  case 'chat_config': {
    exigirPost();
    $d = corpoJson();
    configDb('chat_fechado', !empty($d['fechado']) ? '1' : '0');
    configDb('chat_fechado_msg', mb_substr(trim((string)($d['mensagem'] ?? '')), 0, 200));
    $palavras = array_values(array_unique(array_filter(array_map(fn($p) => mb_strtolower(trim($p)), preg_split('/[\n,]+/', (string)($d['palavras'] ?? '')) ?: []), fn($p) => $p !== '' && mb_strlen($p) <= 40)));
    configDb('chat_palavras', implode("\n", array_slice($palavras, 0, 300)));
    log_admin($adm, 'chat_config', (!empty($d['fechado']) ? 'fechado' : 'aberto') . ', ' . count($palavras) . ' palavra(s)');
    responder(['ok' => true, 'palavras' => count($palavras)]);
  }

  // =====================================================================
  // AVISO NO TOPO DO SITE
  // =====================================================================
  case 'aviso': responder(['aviso' => json_decode((string)configDb('aviso'), true) ?: null]);

  case 'aviso_salvar': {
    exigirPost();
    $d = corpoJson();
    $texto = trim((string)($d['texto'] ?? ''));
    if ($texto === '') { configDb('aviso', null); log_admin($adm, 'aviso_removido'); responder(['ok' => true]); }
    $link = trim((string)($d['link'] ?? ''));
    if ($link !== '' && !preg_match('#^(/|https://)#', $link)) responder(['erro' => 'O link precisa começar com / (página do site) ou https://.'], 400);
    $ate = trim((string)($d['ate'] ?? ''));
    if ($ate !== '' && strtotime($ate) === false) responder(['erro' => 'Data de fim inválida.'], 400);
    $aviso = ['id' => substr(md5($texto . $link . microtime()), 0, 8), 'texto' => mb_substr($texto, 0, 160), 'link' => mb_substr($link, 0, 300) ?: null,
      'botao' => mb_substr(trim((string)($d['botao'] ?? '')), 0, 30) ?: null, 'tipo' => in_array($d['tipo'] ?? '', ['info', 'evento', 'alerta'], true) ? $d['tipo'] : 'info',
      'ate' => $ate !== '' ? date('Y-m-d H:i:s', strtotime($ate)) : null, 'criado' => agora()];
    configDb('aviso', json_encode($aviso, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    log_admin($adm, 'aviso_salvo', $aviso['texto']);
    responder(['ok' => true, 'aviso' => $aviso]);
  }

  // =====================================================================
  // ENQUETES
  // =====================================================================
  case 'enquetes': {
    $banco = json_decode((string)@file_get_contents(dirname(__DIR__) . '/dados/enquetes.json'), true) ?: [];
    $lista = $banco['enquetes'] ?? [];
    $porId = [];
    foreach ($lista as $e) $porId[$e['id']] = $e;
    $q = $pdo->query('SELECT dia, enquete, opcao, COUNT(*) n FROM votos WHERE dia > CURDATE() - INTERVAL 90 DAY GROUP BY dia, enquete, opcao ORDER BY dia DESC, opcao');
    $dias = [];
    foreach ($q->fetchAll() as $r) {
      $k = $r['dia'];
      $dias[$k] ??= ['dia' => $k, 'id' => $r['enquete'], 'pergunta' => $porId[$r['enquete']]['pergunta'] ?? $r['enquete'], 'opcoes' => $porId[$r['enquete']]['opcoes'] ?? [], 'votos' => [], 'total' => 0];
      $dias[$k]['votos'][(int)$r['opcao']] = (int)$r['n'];
      $dias[$k]['total'] += (int)$r['n'];
    }
    // Agenda: qual enquete sai em cada um dos próximos dias
    $agenda = [];
    $n = count($lista);
    if ($n) {
      $base = new DateTimeImmutable($banco['inicio'] ?? '2026-12-11');
      for ($i = 0; $i < 14; $i++) {
        $dia = (new DateTimeImmutable('today'))->modify("+$i day");
        $idx = (int)floor(($dia->getTimestamp() - $base->getTimestamp()) / 86400);
        $agenda[] = ['dia' => $dia->format('Y-m-d'), 'indice' => (($idx % $n) + $n) % $n];
      }
    }
    responder(['dias' => array_values($dias), 'banco' => $lista, 'inicio' => $banco['inicio'] ?? null, 'agenda' => $agenda,
      'mediaVotos' => (float)$pdo->query('SELECT ROUND(AVG(n), 1) FROM (SELECT COUNT(*) n FROM votos WHERE dia > CURDATE() - INTERVAL 30 DAY GROUP BY dia) t')->fetchColumn()]);
  }

  case 'enquetes_salvar': {
    // Grava o banco de enquetes no GitHub (public/dados/enquetes.json); o site atualiza sozinho.
    exigirPost();
    $d = corpoJson();
    $lista = [];
    $ids = [];
    foreach ((array)($d['enquetes'] ?? []) as $e) {
      $pergunta = trim((string)($e['pergunta'] ?? ''));
      $opcoes = array_values(array_filter(array_map(fn($o) => mb_substr(trim((string)$o), 0, 60), (array)($e['opcoes'] ?? [])), 'strlen'));
      if ($pergunta === '') continue;
      if (count($opcoes) < 2 || count($opcoes) > 6) responder(['erro' => 'Cada enquete precisa de 2 a 6 opções: "' . mb_substr($pergunta, 0, 60) . '"'], 400);
      $id = preg_match('/^e\d{3,}$/', (string)($e['id'] ?? '')) ? $e['id'] : null;
      if (!$id || isset($ids[$id])) { $nmax = 0; foreach (array_keys($ids) as $x) $nmax = max($nmax, (int)substr($x, 1)); foreach ((array)$d['enquetes'] as $x) $nmax = max($nmax, (int)substr((string)($x['id'] ?? 'e0'), 1)); $id = sprintf('e%03d', $nmax + 1); }
      $ids[$id] = true;
      $lista[] = ['id' => $id, 'pergunta' => mb_substr($pergunta, 0, 140), 'opcoes' => $opcoes];
    }
    if (count($lista) < 1) responder(['erro' => 'Deixe pelo menos uma enquete no rodízio.'], 400);
    $caminho = 'public/dados/enquetes.json';
    $atual = github('GET', '/repos/' . REPO . '/contents/' . $caminho . '?ref=main');
    $antigo = $atual['status'] === 200 ? json_decode(base64_decode($atual['dados']['content']), true) : [];
    $inicio = preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)($d['inicio'] ?? '')) ? $d['inicio'] : ($antigo['inicio'] ?? date('Y-m-d'));
    $json = json_encode(['inicio' => $inicio, 'enquetes' => $lista], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $json = preg_replace_callback('/^( +)/m', fn($m) => str_repeat(' ', (int)(strlen($m[1]) / 4)), $json) . "\n";
    $corpo = ['message' => 'Painel: atualiza o banco de enquetes (' . count($lista) . ") (por {$adm['usuario']})", 'content' => base64_encode($json), 'branch' => 'main'];
    if ($atual['status'] === 200) $corpo['sha'] = $atual['dados']['sha'];
    $r = github('PUT', '/repos/' . REPO . '/contents/' . $caminho, $corpo);
    if (!in_array($r['status'], [200, 201], true)) responder(['erro' => 'O GitHub recusou a gravação (' . $r['status'] . ').'], 502);
    log_admin($adm, 'enquetes_salvar', count($lista) . ' enquetes');
    responder(['ok' => true, 'total' => count($lista)]);
  }

  // =====================================================================
  // NOTIFICAÇÕES PUSH
  // =====================================================================
  case 'push_stats': {
    $prefs = [];
    foreach (['noticias', 'guias', 'videos'] as $p) $prefs[$p] = um('SELECT COUNT(*) FROM push WHERE FIND_IN_SET(?, prefs)', [$p]);
    $envios = $pdo->query('SELECT tipo, titulo, url, enviados, falhas, criado FROM push_envios WHERE enviados > 0 OR falhas > 0 ORDER BY id DESC LIMIT 50')->fetchAll();
    // Cliques: visitas com utm_source=push na página do envio, até 3 dias depois
    $cliq = $pdo->prepare("SELECT COUNT(*) FROM eventos WHERE tipo = 'push_clique' AND dados = ? AND criado >= ? AND criado < ? + INTERVAL 3 DAY");
    foreach ($envios as &$e) {
      $path = parse_url((string)$e['url'], PHP_URL_PATH) ?: '/';
      $cliq->execute([$path, $e['criado'], $e['criado']]);
      $e['cliques'] = (int)$cliq->fetchColumn();
    }
    unset($e);
    responder([
      'inscritos' => um('SELECT COUNT(*) FROM push'), 'prefs' => $prefs,
      'ativos' => um('SELECT COUNT(*) FROM push WHERE falhas < 5'), 'logados' => um('SELECT COUNT(*) FROM push WHERE usuario_id IS NOT NULL'),
      'meus' => um('SELECT COUNT(*) FROM push WHERE usuario_id = ?', [$adm['id']]),
      'serie' => serie('SELECT DATE(criado) dia, COUNT(*) n FROM push WHERE criado >= CURDATE() - INTERVAL 29 DAY GROUP BY DATE(criado)', 30),
      'saidas' => serie("SELECT DATE(criado) dia, COUNT(*) n FROM eventos WHERE tipo = 'push_desativado' AND criado >= CURDATE() - INTERVAL 29 DAY GROUP BY DATE(criado)", 30),
      'cliques' => serie("SELECT DATE(criado) dia, COUNT(*) n FROM eventos WHERE tipo = 'push_clique' AND criado >= CURDATE() - INTERVAL 29 DAY GROUP BY DATE(criado)", 30),
      'envios' => $envios,
      'biblioteca' => class_exists('Minishlink\\WebPush\\WebPush'),
    ]);
  }

  case 'push_enviar': {
    exigirPost();
    $d = corpoJson();
    $titulo = trim((string)($d['titulo'] ?? '')); $corpo = trim((string)($d['corpo'] ?? '')); $url = trim((string)($d['url'] ?? '/'));
    if ($titulo === '' || $corpo === '') responder(['erro' => 'Preencha título e texto.'], 400);
    if (!preg_match('#^/#', $url) && !str_starts_with($url, SITE_URL)) responder(['erro' => 'O link precisa ser do próprio site (começando com /).'], 400);
    $publico = in_array($d['publico'] ?? '', ['noticias', 'guias', 'videos', 'teste'], true) ? $d['publico'] : 'todos';
    // Marca a utm para medir cliques no painel
    $alvo = str_starts_with($url, '/') ? SITE_URL . $url : $url;
    $alvo .= (str_contains($alvo, '?') ? '&' : '?') . 'utm_source=push&utm_medium=manual';
    $img = trim((string)($d['imagem'] ?? ''));
    $img = preg_match('#^https://#', $img) ? $img : null;
    if ($publico === 'teste') {
      if (!um('SELECT COUNT(*) FROM push WHERE usuario_id = ?', [$adm['id']])) responder(['erro' => 'Sua conta não tem o sino ativado em nenhum navegador. Entre no site com a sua conta, ative o sino e tente de novo.'], 400);
      try { $r = enviarPush('todos', $titulo, $corpo, $alvo, $img, (int)$adm['id']); } catch (Throwable $e) { responder(['erro' => 'O envio falhou: ' . $e->getMessage()], 502); }
      if (!empty($r['erro'])) responder(['erro' => 'O envio falhou: ' . $r['erro']], 502);
      responder(['ok' => true] + $r);
    }
    try { $r = enviarPush($publico, $titulo, $corpo, $alvo, $img); } catch (Throwable $e) { responder(['erro' => 'O envio falhou: ' . $e->getMessage()], 502); }
    if (!empty($r['erro'])) responder(['erro' => 'O envio falhou: ' . $r['erro']], 502);
    $pdo->prepare('INSERT INTO push_envios (chave, tipo, titulo, url, enviados, falhas, criado) VALUES (?, ?, ?, ?, ?, ?, ?)')
      ->execute(['manual-' . bin2hex(random_bytes(6)), 'manual', mb_substr($titulo, 0, 200), $url, $r['enviados'], $r['falhas'], agora()]);
    log_admin($adm, 'push_enviar', $titulo);
    responder(['ok' => true] + $r);
  }

  // =====================================================================
  // CONTEÚDO (GitHub)
  // =====================================================================
  case 'conteudo_listar': {
    $tipo = isset(PASTAS_CONTEUDO[$_GET['tipo'] ?? '']) ? $_GET['tipo'] : 'noticias';
    $r = github('GET', '/repos/' . REPO . '/contents/' . PASTAS_CONTEUDO[$tipo] . '?ref=main');
    if ($r['status'] !== 200) responder(['erro' => 'O GitHub não respondeu (' . $r['status'] . '). Confira o token.'], 502);
    $lista = array_values(array_filter(array_map(fn($f) => str_ends_with($f['name'], '.md') ? ['nome' => $f['name'], 'caminho' => $f['path'], 'sha' => $f['sha'], 'tamanho' => $f['size']] : null, $r['dados'])));
    usort($lista, fn($a, $b) => strcmp($b['nome'], $a['nome']));
    // Vistas dos últimos 30 dias de cada arquivo, para ordenar e mostrar ao lado
    $vistas = [];
    $pref = $tipo === 'noticias' ? '/noticias/' : '/guias/';
    foreach (todos("SELECT caminho, COUNT(*) n FROM acessos WHERE dia > CURDATE() - INTERVAL 30 DAY AND caminho LIKE ? GROUP BY caminho", [$pref . '%']) as $v) $vistas[trim(substr($v['caminho'], strlen($pref)), '/')] = (int)$v['n'];
    foreach ($lista as &$a) {
      $slug = preg_replace('/\.md$/', '', $a['nome']);
      $a['vistas'] = $vistas[$slug] ?? $vistas[preg_replace('/^\d{4}-\d{2}-\d{2}-/', '', $slug)] ?? 0;
    }
    unset($a);
    responder(['tipo' => $tipo, 'arquivos' => $lista]);
  }

  case 'conteudo_obter': {
    $c = caminhoValido((string)($_GET['caminho'] ?? ''));
    $r = github('GET', '/repos/' . REPO . '/contents/' . $c . '?ref=main');
    if ($r['status'] !== 200) responder(['erro' => 'Arquivo não encontrado no GitHub.'], 404);
    $h = github('GET', '/repos/' . REPO . '/commits?per_page=8&path=' . rawurlencode($c));
    $hist = $h['status'] === 200 ? array_map(fn($x) => ['msg' => strtok((string)$x['commit']['message'], "\n"), 'quando' => $x['commit']['author']['date'] ?? null, 'url' => $x['html_url']], $h['dados']) : [];
    responder(['caminho' => $c, 'sha' => $r['dados']['sha'], 'texto' => base64_decode($r['dados']['content']), 'historico' => $hist]);
  }

  case 'conteudo_salvar': {
    exigirPost();
    $d = corpoJson();
    $c = caminhoValido((string)($d['caminho'] ?? ''));
    $texto = str_replace("\r\n", "\n", (string)($d['texto'] ?? ''));
    if (!preg_match('/^---\n[\s\S]*?\n---\n/', $texto)) responder(['erro' => 'O arquivo precisa começar com o cabeçalho (frontmatter) entre linhas ---.'], 400);
    $corpo = ['message' => 'Painel: ' . mb_substr((string)($d['mensagem'] ?? 'atualiza ' . basename($c)), 0, 120) . " (por {$adm['usuario']})", 'content' => base64_encode($texto), 'branch' => 'main'];
    if (!empty($d['sha'])) $corpo['sha'] = (string)$d['sha'];
    $r = github('PUT', '/repos/' . REPO . '/contents/' . $c, $corpo);
    if (!in_array($r['status'], [200, 201], true)) responder(['erro' => $r['status'] === 409 ? 'O arquivo mudou no GitHub enquanto você editava. Recarregue e tente de novo.' : ($r['status'] === 422 && empty($d['sha']) ? 'Já existe um arquivo com esse endereço. Escolha outro.' : 'O GitHub recusou a gravação (' . $r['status'] . ': ' . ($r['dados']['message'] ?? '') . ').')], 502);
    log_admin($adm, 'conteudo_salvar', $c);
    responder(['ok' => true, 'sha' => $r['dados']['content']['sha'] ?? null]);
  }

  case 'conteudo_apagar': {
    exigirPost();
    $d = corpoJson();
    $c = caminhoValido((string)($d['caminho'] ?? ''));
    $r = github('DELETE', '/repos/' . REPO . '/contents/' . $c, ['message' => "Painel: apaga " . basename($c) . " (por {$adm['usuario']})", 'sha' => (string)($d['sha'] ?? ''), 'branch' => 'main']);
    if ($r['status'] !== 200) responder(['erro' => 'O GitHub recusou (' . $r['status'] . ').'], 502);
    log_admin($adm, 'conteudo_apagar', $c);
    responder(['ok' => true]);
  }

  // =====================================================================
  // ROBÔS (GitHub Actions) E FILA DE GUIAS
  // =====================================================================
  case 'robos': {
    $r = github('GET', '/repos/' . REPO . '/actions/runs?per_page=80');
    if ($r['status'] !== 200) responder(['erro' => 'O GitHub não respondeu (' . $r['status'] . ').'], 502);
    $exec = array_map(fn($x) => ['nome' => $x['name'], 'arquivo' => basename((string)($x['path'] ?? '')), 'evento' => $x['event'], 'status' => $x['status'], 'resultado' => $x['conclusion'],
      'criado' => $x['created_at'], 'inicio' => $x['run_started_at'] ?? $x['created_at'], 'fim' => $x['updated_at'], 'url' => $x['html_url'], 'commit' => strtok((string)($x['head_commit']['message'] ?? ''), "\n")], $r['dados']['workflow_runs'] ?? []);
    $porRobo = [];
    foreach ($exec as $e) {
      $k = $e['nome'];
      $porRobo[$k] ??= ['nome' => $k, 'arquivo' => $e['arquivo'], 'ultima' => $e, 'total' => 0, 'ok' => 0, 'falhas' => 0, 'duracao' => 0];
      $porRobo[$k]['total']++;
      if ($e['resultado'] === 'success') $porRobo[$k]['ok']++;
      if (in_array($e['resultado'], ['failure', 'timed_out', 'startup_failure'], true)) $porRobo[$k]['falhas']++;
      if ($e['status'] === 'completed') $porRobo[$k]['duracao'] += max(0, strtotime($e['fim']) - strtotime($e['inicio']));
    }
    foreach ($porRobo as &$p) $p['duracao'] = $p['total'] ? (int)round($p['duracao'] / $p['total']) : 0;
    unset($p);
    responder(['execucoes' => array_slice($exec, 0, 40), 'robos' => array_values($porRobo)]);
  }

  case 'robos_rodar': {
    exigirPost();
    $wf = (string)(corpoJson()['workflow'] ?? '');
    if (!in_array($wf, ['robo.yml', 'guias.yml', 'capas.yml', 'aqwdle.yml', 'relogio.yml', 'raridade.yml', 'retratos.yml', 'php-deps.yml'], true)) responder(['erro' => 'Robô desconhecido.'], 400);
    $r = github('POST', '/repos/' . REPO . "/actions/workflows/$wf/dispatches", ['ref' => 'main']);
    if ($r['status'] !== 204) responder(['erro' => 'O GitHub recusou (' . $r['status'] . '). O token precisa da permissão Actions: Read and write.'], 502);
    log_admin($adm, 'robos_rodar', $wf);
    responder(['ok' => true]);
  }

  case 'fila_guias': {
    $ler = function (string $c) { $r = github('GET', '/repos/' . REPO . '/contents/' . $c . '?ref=main'); return $r['status'] === 200 ? json_decode(base64_decode($r['dados']['content']), true) : null; };
    $fila = $ler('robo/guias-fila.json') ?: [];
    $sinais = $ler('robo/sinais-busca.json') ?: [];
    responder(['fila' => array_map(fn($x) => array_intersect_key($x, array_flip(['id', 'jogo', 'categoria', 'tema', 'tipo', 'palavraChave', 'prioridade', 'feito'])), is_array($fila) ? $fila : []),
      'sinais' => ['fonte' => $sinais['fonte'] ?? null, 'periodo' => $sinais['periodo'] ?? null, 'consultas' => array_slice($sinais['consultas'] ?? [], 0, 40)]]);
  }

  // =====================================================================
  // CONFIGURAÇÕES, SAÚDE E MANUTENÇÃO
  // =====================================================================
  case 'config': {
    $tk = configDb('github_token');
    $busca = trim((string)($_GET['log'] ?? ''));
    $log = $busca !== ''
      ? todos('SELECT l.acao, l.alvo, l.criado, u.usuario FROM admin_log l LEFT JOIN usuarios u ON u.id = l.usuario_id WHERE l.acao LIKE ? OR l.alvo LIKE ? ORDER BY l.id DESC LIMIT 100', ["%$busca%", "%$busca%"])
      : todos('SELECT l.acao, l.alvo, l.criado, u.usuario FROM admin_log l LEFT JOIN usuarios u ON u.id = l.usuario_id ORDER BY l.id DESC LIMIT 60');
    $tabelas = [];
    try {
      $tabelas = todos('SELECT TABLE_NAME nome, TABLE_ROWS linhas, ROUND((DATA_LENGTH + INDEX_LENGTH) / 1024) kb FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() ORDER BY (DATA_LENGTH + INDEX_LENGTH) DESC');
    } catch (Throwable $e) {}
    responder([
      'githubToken' => $tk ? substr($tk, 0, 7) . '…' . substr($tk, -4) : null,
      'emailConfigurado' => !empty(cfg('smtp_pass')), 'emailRemetente' => cfg('smtp_user'),
      'pushConfigurado' => !empty(cfg('vapid_privada')), 'bibliotecas' => class_exists('Minishlink\\WebPush\\WebPush') && class_exists('PHPMailer\\PHPMailer\\PHPMailer'),
      'php' => PHP_VERSION, 'mysql' => (string)db()->query('SELECT VERSION()')->fetchColumn(), 'schema' => SCHEMA_VERSAO, 'cronUltimo' => configDb('cron_ultimo'),
      'tabelas' => $tabelas, 'log' => $log,
      'retencao' => ['acessosMaisAntigo' => db()->query('SELECT MIN(dia) FROM acessos')->fetchColumn(), 'eventosMaisAntigo' => db()->query('SELECT MIN(criado) FROM eventos')->fetchColumn(),
        'sessoesVencidas' => um('SELECT COUNT(*) FROM sessoes WHERE expira < NOW()'), 'pushComFalha' => um('SELECT COUNT(*) FROM push WHERE falhas >= 5')],
    ]);
  }

  case 'manutencao': {
    exigirPost();
    $d = corpoJson();
    $dias = max(30, min(3650, (int)($d['dias'] ?? 400)));
    switch ($d['op'] ?? '') {
      case 'acessos': $q = $pdo->prepare('DELETE FROM acessos WHERE dia < CURDATE() - INTERVAL ? DAY'); $q->execute([$dias]); break;
      case 'eventos': $q = $pdo->prepare('DELETE FROM eventos WHERE criado < NOW() - INTERVAL ? DAY'); $q->execute([$dias]); break;
      case 'sessoes': $q = $pdo->prepare('DELETE FROM sessoes WHERE expira < NOW()'); $q->execute(); break;
      case 'push': $q = $pdo->prepare('DELETE FROM push WHERE falhas >= 5'); $q->execute(); break;
      case 'limites': $q = $pdo->prepare('DELETE FROM limites WHERE janela < ?'); $q->execute([(int)floor(time() / 60) - 60 * 24 * 2]); break;
      default: responder(['erro' => 'Operação desconhecida.'], 400);
    }
    log_admin($adm, 'manutencao_' . $d['op'], (string)$q->rowCount());
    responder(['ok' => true, 'removidos' => $q->rowCount()]);
  }

  case 'exportar_eventos': {
    $dias = diasParam(90);
    log_admin($adm, 'exportar_eventos', (string)$dias);
    csv('aqwbrasil-eventos', ['tipo', 'detalhe', 'quando'], todos('SELECT tipo, dados, criado FROM eventos WHERE criado > NOW() - INTERVAL ? DAY ORDER BY id', [$dias]));
  }

  case 'config_github': {
    exigirPost();
    $tk = trim((string)(corpoJson()['token'] ?? ''));
    if ($tk === '') { configDb('github_token', null); log_admin($adm, 'github_token_removido'); responder(['ok' => true]); }
    if (!preg_match('/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/', $tk)) responder(['erro' => 'Isso não parece um token do GitHub (começa com github_pat_ ou ghp_).'], 400);
    $r = github('GET', '/repos/' . REPO, null, $tk);
    if ($r['status'] !== 200) responder(['erro' => 'O GitHub não aceitou esse token para o repositório ' . REPO . ' (' . $r['status'] . ').'], 400);
    if (empty($r['dados']['permissions']['push'])) responder(['erro' => 'O token não tem permissão de escrita (Contents: Read and write).'], 400);
    configDb('github_token', $tk);
    log_admin($adm, 'github_token_salvo');
    responder(['ok' => true]);
  }

  case 'testar_email': {
    exigirPost();
    $ok = enviarEmail($adm['email'], 'Teste de e-mail do AQWBRASIL', emailModelo('Tudo certo com o e-mail', 'Se você recebeu isto, os e-mails de confirmação e de senha estão funcionando.', 'Abrir o painel', SITE_URL . '/admin/'));
    responder($ok ? ['ok' => true] : ['erro' => 'O envio falhou. Veja se a caixa noreply@aqwbrasil.com.br existe e a senha no config está certa.'], $ok ? 200 : 502);
  }

  case 'rodar_cron': {
    exigirPost();
    $r = baixar(SITE_URL . '/api/cron.php?token=' . urlencode((string)cfg('cron_token')), 60);
    responder(['ok' => (bool)$r, 'resultado' => $r ? json_decode($r, true) : null]);
  }

  // Busca global da paleta de comandos (Ctrl+K)
  case 'buscar': {
    $t = trim((string)($_GET['q'] ?? ''));
    if (mb_strlen($t) < 2) responder(['usuarios' => [], 'personagens' => []]);
    $like = "%$t%";
    responder([
      'usuarios' => todos('SELECT id, usuario, email, papel FROM usuarios WHERE usuario LIKE ? OR email LIKE ? OR nick_aqw LIKE ? ORDER BY ultimo_acesso DESC LIMIT 6', [$like, $like, $like]),
      'personagens' => todos('SELECT chave, nome, nota, no_ranking FROM avaliacoes WHERE nome LIKE ? ORDER BY nota DESC LIMIT 6', [$like]),
    ]);
  }
}

responder(['erro' => 'Ação desconhecida.'], 404);
