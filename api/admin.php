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

// ---------- Daqui para baixo, só admin ----------
$adm = exigirAdmin();

switch ($acao) {
  case 'resumo': {
    $um = fn(string $sql, array $p = []) => (function () use ($sql, $p) { $q = db()->prepare($sql); $q->execute($p); return (int)$q->fetchColumn(); })();
    responder([
      'kpis' => [
        'visitantesHoje' => $um('SELECT COUNT(DISTINCT visitante) FROM acessos WHERE dia = CURDATE()'),
        'paginasHoje' => $um('SELECT COUNT(*) FROM acessos WHERE dia = CURDATE()'),
        'visitantes7' => $um('SELECT COUNT(DISTINCT visitante, dia) FROM acessos WHERE dia > CURDATE() - INTERVAL 7 DAY'),
        'paginas30' => $um('SELECT COUNT(*) FROM acessos WHERE dia > CURDATE() - INTERVAL 30 DAY'),
        'online' => $um('SELECT COUNT(DISTINCT visitante) FROM acessos WHERE hora > NOW() - INTERVAL 5 MINUTE'),
        'cadastros' => $um('SELECT COUNT(*) FROM usuarios'),
        'cadastros7' => $um('SELECT COUNT(*) FROM usuarios WHERE criado > NOW() - INTERVAL 7 DAY'),
        'confirmados' => $um('SELECT COUNT(*) FROM usuarios WHERE confirmado IS NOT NULL'),
        'mensagensHoje' => $um('SELECT COUNT(*) FROM chat WHERE criado >= CURDATE()'),
        'denunciasAbertas' => $um('SELECT COUNT(DISTINCT mensagem_id) FROM denuncias WHERE resolvida = 0'),
        'pushInscritos' => $um('SELECT COUNT(*) FROM push'),
        'ranking' => $um('SELECT COUNT(*) FROM ranking'),
        'votosHoje' => $um('SELECT COUNT(*) FROM votos WHERE dia = CURDATE()'),
        'aqwdleHoje' => $um("SELECT COUNT(*) FROM eventos WHERE tipo = 'aqwdle_jogo' AND criado >= CURDATE()"),
      ],
      'visitantes' => serie('SELECT dia, COUNT(DISTINCT visitante) n FROM acessos WHERE dia > CURDATE() - INTERVAL 30 DAY GROUP BY dia', 30),
      'paginas' => serie('SELECT dia, COUNT(*) n FROM acessos WHERE dia > CURDATE() - INTERVAL 30 DAY GROUP BY dia', 30),
      'cadastrosSerie' => serie('SELECT DATE(criado) dia, COUNT(*) n FROM usuarios WHERE criado > CURDATE() - INTERVAL 30 DAY GROUP BY DATE(criado)', 30),
      'ultimosCadastros' => $pdo->query('SELECT usuario, jogos, criado, confirmado IS NOT NULL AS confirmado FROM usuarios ORDER BY id DESC LIMIT 6')->fetchAll(),
      'cronUltimo' => configDb('cron_ultimo'),
    ]);
  }

  case 'trafego': {
    $dias = max(1, min(365, (int)($_GET['dias'] ?? 30)));
    $p = [$dias];
    $top = function (string $col, int $lim = 15) use ($dias) {
      $q = db()->prepare("SELECT $col AS chave, COUNT(*) n, COUNT(DISTINCT visitante, dia) v FROM acessos WHERE dia > CURDATE() - INTERVAL ? DAY AND $col IS NOT NULL GROUP BY $col ORDER BY n DESC LIMIT $lim");
      $q->execute([$dias]);
      return $q->fetchAll();
    };
    $horas = $pdo->prepare('SELECT HOUR(hora) h, COUNT(*) n FROM acessos WHERE dia > CURDATE() - INTERVAL ? DAY GROUP BY HOUR(hora) ORDER BY h');
    $horas->execute($p);
    $eventos = $pdo->prepare('SELECT tipo, COUNT(*) n FROM eventos WHERE criado > NOW() - INTERVAL ? DAY GROUP BY tipo ORDER BY n DESC');
    $eventos->execute($p);
    $buscas = $pdo->prepare("SELECT dados AS chave, COUNT(*) n FROM eventos WHERE tipo = 'busca' AND criado > NOW() - INTERVAL ? DAY GROUP BY dados ORDER BY n DESC LIMIT 15");
    $buscas->execute($p);
    $agora = $pdo->query('SELECT caminho, COUNT(DISTINCT visitante) v FROM acessos WHERE hora > NOW() - INTERVAL 5 MINUTE GROUP BY caminho ORDER BY v DESC LIMIT 10')->fetchAll();
    responder([
      'visitantes' => serie('SELECT dia, COUNT(DISTINCT visitante) n FROM acessos WHERE dia > CURDATE() - INTERVAL ? DAY GROUP BY dia', $dias, $p),
      'paginas' => serie('SELECT dia, COUNT(*) n FROM acessos WHERE dia > CURDATE() - INTERVAL ? DAY GROUP BY dia', $dias, $p),
      'topPaginas' => $top('caminho', 25), 'topReferencias' => $top('referencia'), 'utm' => $top('utm'), 'dispositivos' => $top('dispositivo', 5),
      'horas' => $horas->fetchAll(), 'eventos' => $eventos->fetchAll(), 'buscas' => $buscas->fetchAll(), 'agora' => $agora,
    ]);
  }

  case 'usuarios': {
    $busca = trim((string)($_GET['busca'] ?? ''));
    $pag = max(1, (int)($_GET['pagina'] ?? 1));
    $where = '1'; $par = [];
    if ($busca !== '') { $where = '(usuario LIKE ? OR email LIKE ? OR telefone LIKE ? OR nick_aqw LIKE ? OR nick_aq3d LIKE ? OR nick_infinity LIKE ?)'; $par = array_fill(0, 6, "%$busca%"); }
    if (($_GET['filtro'] ?? '') === 'banidos') $where .= ' AND banido_ate > NOW()';
    if (($_GET['filtro'] ?? '') === 'pendentes') $where .= ' AND confirmado IS NULL';
    $total = $pdo->prepare("SELECT COUNT(*) FROM usuarios WHERE $where"); $total->execute($par);
    $q = $pdo->prepare("SELECT id, usuario, email, telefone, jogos, nick_aqw, nick_aq3d, nick_infinity, papel, confirmado, banido_ate, ban_motivo, criado, ultimo_acesso,
        (SELECT COUNT(*) FROM chat c WHERE c.usuario_id = usuarios.id) AS mensagens FROM usuarios WHERE $where ORDER BY id DESC LIMIT 50 OFFSET " . (($pag - 1) * 50));
    $q->execute($par);
    responder(['total' => (int)$total->fetchColumn(), 'pagina' => $pag, 'usuarios' => $q->fetchAll()]);
  }

  case 'usuario_acao': {
    exigirPost();
    $d = corpoJson();
    $id = (int)($d['id'] ?? 0);
    if ($id === (int)$adm['id'] && in_array($d['op'] ?? '', ['banir', 'excluir', 'papel'], true)) responder(['erro' => 'Você não pode fazer isso com a sua própria conta.'], 400);
    switch ($d['op'] ?? '') {
      case 'banir':
        $dias = max(1, min(3650, (int)($d['dias'] ?? 7)));
        $pdo->prepare('UPDATE usuarios SET banido_ate = NOW() + INTERVAL ? DAY, ban_motivo = ? WHERE id = ?')->execute([$dias, mb_substr((string)($d['motivo'] ?? ''), 0, 200) ?: null, $id]);
        $pdo->prepare('DELETE FROM sessoes WHERE usuario_id = ?')->execute([$id]);
        break;
      case 'desbanir': $pdo->prepare('UPDATE usuarios SET banido_ate = NULL, ban_motivo = NULL WHERE id = ?')->execute([$id]); break;
      case 'confirmar': $pdo->prepare('UPDATE usuarios SET confirmado = COALESCE(confirmado, NOW()), token_confirma = NULL WHERE id = ?')->execute([$id]); break;
      case 'papel':
        $papel = in_array($d['papel'] ?? '', ['player', 'mod', 'admin'], true) ? $d['papel'] : 'player';
        $pdo->prepare('UPDATE usuarios SET papel = ? WHERE id = ?')->execute([$papel, $id]);
        break;
      case 'excluir':
        $pdo->prepare('DELETE FROM sessoes WHERE usuario_id = ?')->execute([$id]);
        $pdo->prepare("UPDATE chat SET texto = '[mensagem apagada]', oculto = 1, motivo_oculto = 'conta excluída' WHERE usuario_id = ?")->execute([$id]);
        $pdo->prepare('DELETE FROM usuarios WHERE id = ?')->execute([$id]);
        break;
      default: responder(['erro' => 'Operação desconhecida.'], 400);
    }
    log_admin($adm, 'usuario_' . $d['op'], (string)$id);
    responder(['ok' => true]);
  }

  case 'exportar_usuarios': {
    log_admin($adm, 'exportar_usuarios');
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="aqwbrasil-cadastros-' . date('Y-m-d') . '.csv"');
    $out = fopen('php://output', 'w');
    fwrite($out, "\xEF\xBB\xBF");
    fputcsv($out, ['id', 'usuario', 'email', 'telefone', 'jogos', 'nick_aqw', 'nick_aq3d', 'nick_infinity', 'papel', 'confirmado', 'criado', 'ultimo_acesso'], ';');
    foreach ($pdo->query('SELECT id, usuario, email, telefone, jogos, nick_aqw, nick_aq3d, nick_infinity, papel, confirmado, criado, ultimo_acesso FROM usuarios ORDER BY id') as $r) fputcsv($out, $r, ';');
    exit;
  }

  case 'chat': {
    $sala = (string)($_GET['sala'] ?? '');
    $busca = trim((string)($_GET['busca'] ?? ''));
    $where = '1'; $par = [];
    if (in_array($sala, ['geral', 'aqw', 'aq3d', 'infinity'], true)) { $where .= ' AND c.sala = ?'; $par[] = $sala; }
    if ($busca !== '') { $where .= ' AND (c.texto LIKE ? OR u.usuario LIKE ?)'; $par[] = "%$busca%"; $par[] = "%$busca%"; }
    $q = $pdo->prepare("SELECT c.id, c.sala, c.texto, c.criado, c.oculto, c.motivo_oculto, u.id AS usuario_id, u.usuario,
        (SELECT COUNT(*) FROM denuncias d WHERE d.mensagem_id = c.id AND d.resolvida = 0) AS denuncias
      FROM chat c JOIN usuarios u ON u.id = c.usuario_id WHERE $where ORDER BY c.id DESC LIMIT 150");
    $q->execute($par);
    $den = $pdo->query('SELECT d.mensagem_id, COUNT(*) n, GROUP_CONCAT(DISTINCT d.motivo SEPARATOR " | ") motivos, MAX(d.criado) ultimo, c.texto, c.sala, c.oculto, u.usuario, u.id usuario_id
      FROM denuncias d JOIN chat c ON c.id = d.mensagem_id JOIN usuarios u ON u.id = c.usuario_id WHERE d.resolvida = 0 GROUP BY d.mensagem_id ORDER BY ultimo DESC LIMIT 100')->fetchAll();
    responder(['mensagens' => $q->fetchAll(), 'denuncias' => $den]);
  }

  case 'chat_acao': {
    exigirPost();
    $d = corpoJson();
    $id = (int)($d['id'] ?? 0);
    switch ($d['op'] ?? '') {
      case 'ocultar': $pdo->prepare("UPDATE chat SET oculto = 1, motivo_oculto = 'moderação' WHERE id = ?")->execute([$id]); break;
      case 'restaurar': $pdo->prepare('UPDATE chat SET oculto = 0, motivo_oculto = NULL WHERE id = ?')->execute([$id]); break;
      case 'apagar': $pdo->prepare('DELETE FROM chat WHERE id = ?')->execute([$id]); $pdo->prepare('DELETE FROM denuncias WHERE mensagem_id = ?')->execute([$id]); break;
      case 'resolver': $pdo->prepare('UPDATE denuncias SET resolvida = 1 WHERE mensagem_id = ?')->execute([$id]); break;
      default: responder(['erro' => 'Operação desconhecida.'], 400);
    }
    log_admin($adm, 'chat_' . $d['op'], (string)$id);
    responder(['ok' => true]);
  }

  case 'ranking': responder(['jogadores' => $pdo->query('SELECT id, nome, nivel, classe, guild, badges, lendarias, criado, atualizado, falhas FROM ranking ORDER BY badges DESC, nivel DESC LIMIT 500')->fetchAll()]);

  case 'ranking_remover': {
    exigirPost();
    $id = (int)(corpoJson()['id'] ?? 0);
    $pdo->prepare('DELETE FROM ranking WHERE id = ?')->execute([$id]);
    log_admin($adm, 'ranking_remover', (string)$id);
    responder(['ok' => true]);
  }

  case 'enquetes': {
    $banco = json_decode((string)@file_get_contents(dirname(__DIR__) . '/dados/enquetes.json'), true);
    $porId = [];
    foreach ($banco['enquetes'] ?? [] as $e) $porId[$e['id']] = $e;
    $q = $pdo->query('SELECT dia, enquete, opcao, COUNT(*) n FROM votos WHERE dia > CURDATE() - INTERVAL 60 DAY GROUP BY dia, enquete, opcao ORDER BY dia DESC, opcao');
    $dias = [];
    foreach ($q->fetchAll() as $r) {
      $k = $r['dia'];
      $dias[$k] ??= ['dia' => $k, 'id' => $r['enquete'], 'pergunta' => $porId[$r['enquete']]['pergunta'] ?? $r['enquete'], 'opcoes' => $porId[$r['enquete']]['opcoes'] ?? [], 'votos' => [], 'total' => 0];
      $dias[$k]['votos'][(int)$r['opcao']] = (int)$r['n'];
      $dias[$k]['total'] += (int)$r['n'];
    }
    responder(['dias' => array_values($dias), 'banco' => count($porId)]);
  }

  case 'push_stats': {
    $prefs = [];
    foreach (['noticias', 'guias', 'videos'] as $p) { $q = $pdo->prepare('SELECT COUNT(*) FROM push WHERE FIND_IN_SET(?, prefs)'); $q->execute([$p]); $prefs[$p] = (int)$q->fetchColumn(); }
    responder([
      'inscritos' => (int)$pdo->query('SELECT COUNT(*) FROM push')->fetchColumn(), 'prefs' => $prefs,
      'serie' => serie('SELECT DATE(criado) dia, COUNT(*) n FROM push WHERE criado > CURDATE() - INTERVAL 30 DAY GROUP BY DATE(criado)', 30),
      'envios' => $pdo->query('SELECT tipo, titulo, url, enviados, falhas, criado FROM push_envios WHERE enviados > 0 OR falhas > 0 ORDER BY id DESC LIMIT 40')->fetchAll(),
      'biblioteca' => class_exists('Minishlink\\WebPush\\WebPush'),
    ]);
  }

  case 'push_enviar': {
    exigirPost();
    $d = corpoJson();
    $titulo = trim((string)($d['titulo'] ?? '')); $corpo = trim((string)($d['corpo'] ?? '')); $url = trim((string)($d['url'] ?? '/'));
    if ($titulo === '' || $corpo === '') responder(['erro' => 'Preencha título e texto.'], 400);
    if (!preg_match('#^/#', $url) && !str_starts_with($url, SITE_URL)) responder(['erro' => 'O link precisa ser do próprio site (começando com /).'], 400);
    $publico = in_array($d['publico'] ?? '', ['noticias', 'guias', 'videos'], true) ? $d['publico'] : 'todos';
    $r = enviarPush($publico, $titulo, $corpo, str_starts_with($url, '/') ? SITE_URL . $url : $url);
    $pdo->prepare('INSERT INTO push_envios (chave, tipo, titulo, url, enviados, falhas, criado) VALUES (?, ?, ?, ?, ?, ?, ?)')
      ->execute(['manual-' . bin2hex(random_bytes(6)), 'manual', mb_substr($titulo, 0, 200), $url, $r['enviados'], $r['falhas'], agora()]);
    log_admin($adm, 'push_enviar', $titulo);
    responder(['ok' => true] + $r);
  }

  case 'conteudo_listar': {
    $tipo = isset(PASTAS_CONTEUDO[$_GET['tipo'] ?? '']) ? $_GET['tipo'] : 'noticias';
    $r = github('GET', '/repos/' . REPO . '/contents/' . PASTAS_CONTEUDO[$tipo] . '?ref=main');
    if ($r['status'] !== 200) responder(['erro' => 'O GitHub não respondeu (' . $r['status'] . '). Confira o token.'], 502);
    $lista = array_values(array_filter(array_map(fn($f) => str_ends_with($f['name'], '.md') ? ['nome' => $f['name'], 'caminho' => $f['path'], 'sha' => $f['sha'], 'tamanho' => $f['size']] : null, $r['dados'])));
    usort($lista, fn($a, $b) => strcmp($b['nome'], $a['nome']));
    responder(['tipo' => $tipo, 'arquivos' => $lista]);
  }

  case 'conteudo_obter': {
    $c = caminhoValido((string)($_GET['caminho'] ?? ''));
    $r = github('GET', '/repos/' . REPO . '/contents/' . $c . '?ref=main');
    if ($r['status'] !== 200) responder(['erro' => 'Arquivo não encontrado no GitHub.'], 404);
    responder(['caminho' => $c, 'sha' => $r['dados']['sha'], 'texto' => base64_decode($r['dados']['content'])]);
  }

  case 'conteudo_salvar': {
    exigirPost();
    $d = corpoJson();
    $c = caminhoValido((string)($d['caminho'] ?? ''));
    $texto = (string)($d['texto'] ?? '');
    if (!preg_match('/^---\n[\s\S]*?\n---\n/', $texto)) responder(['erro' => 'O arquivo precisa começar com o cabeçalho (frontmatter) entre linhas ---.'], 400);
    $corpo = ['message' => 'Painel: ' . mb_substr((string)($d['mensagem'] ?? 'atualiza ' . basename($c)), 0, 120) . " (por {$adm['usuario']})", 'content' => base64_encode($texto), 'branch' => 'main'];
    if (!empty($d['sha'])) $corpo['sha'] = (string)$d['sha'];
    $r = github('PUT', '/repos/' . REPO . '/contents/' . $c, $corpo);
    if (!in_array($r['status'], [200, 201], true)) responder(['erro' => $r['status'] === 409 ? 'O arquivo mudou no GitHub enquanto você editava. Recarregue e tente de novo.' : 'O GitHub recusou a gravação (' . $r['status'] . ': ' . ($r['dados']['message'] ?? '') . ').'], 502);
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

  case 'robos': {
    $r = github('GET', '/repos/' . REPO . '/actions/runs?per_page=25');
    if ($r['status'] !== 200) responder(['erro' => 'O GitHub não respondeu (' . $r['status'] . ').'], 502);
    responder(['execucoes' => array_map(fn($x) => ['nome' => $x['name'], 'evento' => $x['event'], 'status' => $x['status'], 'resultado' => $x['conclusion'], 'criado' => $x['created_at'], 'url' => $x['html_url']], $r['dados']['workflow_runs'] ?? [])]);
  }

  case 'robos_rodar': {
    exigirPost();
    $wf = (string)(corpoJson()['workflow'] ?? '');
    if (!in_array($wf, ['robo.yml', 'guias.yml', 'capas.yml', 'aqwdle.yml', 'relogio.yml'], true)) responder(['erro' => 'Robô desconhecido.'], 400);
    $r = github('POST', '/repos/' . REPO . "/actions/workflows/$wf/dispatches", ['ref' => 'main']);
    if ($r['status'] !== 204) responder(['erro' => 'O GitHub recusou (' . $r['status'] . '). O token precisa da permissão Actions: Read and write.'], 502);
    log_admin($adm, 'robos_rodar', $wf);
    responder(['ok' => true]);
  }

  case 'config': {
    $tk = configDb('github_token');
    responder([
      'githubToken' => $tk ? substr($tk, 0, 7) . '…' . substr($tk, -4) : null,
      'emailConfigurado' => !empty(cfg('smtp_pass')), 'emailRemetente' => cfg('smtp_user'),
      'pushConfigurado' => !empty(cfg('vapid_privada')), 'bibliotecas' => class_exists('Minishlink\\WebPush\\WebPush') && class_exists('PHPMailer\\PHPMailer\\PHPMailer'),
      'php' => PHP_VERSION, 'cronUltimo' => configDb('cron_ultimo'),
      'log' => $pdo->query('SELECT l.acao, l.alvo, l.criado, u.usuario FROM admin_log l LEFT JOIN usuarios u ON u.id = l.usuario_id ORDER BY l.id DESC LIMIT 40')->fetchAll(),
    ]);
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
}

responder(['erro' => 'Ação desconhecida.'], 404);
