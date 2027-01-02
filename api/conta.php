<?php
// Contas dos players.
//   GET  ?acao=eu                         -> quem está logado
//   GET  ?acao=confirmar&token=...        -> confirma o e-mail (redireciona)
//   POST ?acao=cadastrar|entrar|sair|reenviar|esqueci|redefinir|atualizar|excluir
declare(strict_types=1);
require __DIR__ . '/_base.php';

const JOGOS_VALIDOS = ['aqw', 'aq3d', 'infinity'];
const CORES = ['#E4B94E', '#FF7135', '#39D8FF', '#FFCF57', '#B98CFF', '#5FE3A1', '#FF6B9A', '#7FB2FF'];

$acao = $_GET['acao'] ?? '';

function lerCampos(array $d, bool $novo): array {
  $out = [];
  if ($novo) {
    $out['usuario'] = mb_strtolower(trim((string)($d['usuario'] ?? '')));
    if (!preg_match('/^[a-z0-9_]{3,20}$/', $out['usuario'])) responder(['erro' => 'Usuário: de 3 a 20 caracteres, só letras, números e _.', 'campo' => 'usuario'], 400);
    $out['email'] = mb_strtolower(trim((string)($d['email'] ?? '')));
    if (!filter_var($out['email'], FILTER_VALIDATE_EMAIL) || strlen($out['email']) > 160) responder(['erro' => 'Digite um e-mail válido.', 'campo' => 'email'], 400);
    $senha = (string)($d['senha'] ?? '');
    if (mb_strlen($senha) < 8 || mb_strlen($senha) > 200) responder(['erro' => 'A senha precisa ter pelo menos 8 caracteres.', 'campo' => 'senha'], 400);
    $out['senha'] = $senha;
    if (empty($d['maior13'])) responder(['erro' => 'O cadastro é para quem tem 13 anos ou mais.', 'campo' => 'maior13'], 400);
    if (empty($d['termos'])) responder(['erro' => 'Para criar a conta, aceite os termos de uso e a política de privacidade.', 'campo' => 'termos'], 400);
  }
  $tel = preg_replace('/\D/', '', (string)($d['telefone'] ?? ''));
  if ($tel !== '' && (strlen($tel) < 10 || strlen($tel) > 13)) responder(['erro' => 'Telefone: use DDD + número, por exemplo (17) 99999-9999. Ou deixe em branco.', 'campo' => 'telefone'], 400);
  $out['telefone'] = $tel ?: null;
  $jogos = array_values(array_intersect(JOGOS_VALIDOS, (array)($d['jogos'] ?? [])));
  if (!$jogos) responder(['erro' => 'Marque pelo menos um jogo que você joga.', 'campo' => 'jogos'], 400);
  $out['jogos'] = implode(',', $jogos);
  foreach (JOGOS_VALIDOS as $j) {
    $n = trim((string)($d['nicks'][$j] ?? ''));
    if ($n !== '' && !preg_match('/^[\p{L}0-9 _.\-]{1,30}$/u', $n)) responder(['erro' => 'Nome no jogo com caracteres inválidos.', 'campo' => "nick_$j"], 400);
    $out["nick_$j"] = in_array($j, $jogos, true) && $n !== '' ? $n : null;
  }
  return $out;
}

function mandarConfirmacao(array $u, string $token): bool {
  $link = SITE_URL . '/api/conta.php?acao=confirmar&token=' . $token;
  return enviarEmail($u['email'], 'Confirme sua conta no AQWBRASIL', emailModelo(
    "Bem-vindo à comunidade, {$u['usuario']}!",
    "Falta só um passo: confirme seu e-mail para entrar no bate-papo e participar da comunidade brasileira de AQW, AQ3D e AQWorlds Infinity.",
    'Confirmar meu e-mail', $link));
}

switch ($acao) {
  case 'eu':
    $u = usuarioAtual();
    responder(['usuario' => $u ? publicoUsuario($u) : null]);

  case 'confirmar':
    $t = (string)($_GET['token'] ?? '');
    $ok = false;
    if (preg_match('/^[a-f0-9]{64}$/', $t)) {
      $q = db()->prepare('SELECT id FROM usuarios WHERE token_confirma = ?');
      $q->execute([hash('sha256', $t)]);
      if ($id = $q->fetchColumn()) {
        db()->prepare('UPDATE usuarios SET confirmado = ?, token_confirma = NULL WHERE id = ?')->execute([agora(), $id]);
        evento('conta_confirmada');
        $ok = true;
      }
    }
    header('Content-Type: text/html; charset=utf-8');
    header('Location: /entrar/?' . ($ok ? 'confirmado=1' : 'confirmacao=invalida'), true, 302);
    exit;

  case 'cadastrar':
    exigirPost();
    limitar('cadastro', 5, 3600);
    $d = corpoJson();
    if (!empty($d['site'])) responder(['ok' => true]); // armadilha para robôs (campo invisível)
    $c = lerCampos($d, true);
    $q = db()->prepare('SELECT usuario, email FROM usuarios WHERE usuario = ? OR email = ?');
    $q->execute([$c['usuario'], $c['email']]);
    foreach ($q->fetchAll() as $x) {
      if ($x['usuario'] === $c['usuario']) responder(['erro' => 'Esse nome de usuário já está em uso.', 'campo' => 'usuario'], 409);
      responder(['erro' => 'Já existe uma conta com esse e-mail. Use "Esqueci a senha" se precisar.', 'campo' => 'email'], 409);
    }
    $token = bin2hex(random_bytes(32));
    db()->prepare('INSERT INTO usuarios (usuario, email, telefone, senha_hash, jogos, nick_aqw, nick_aq3d, nick_infinity, maior13, aceite_termos, token_confirma, cor, criado)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)')
      ->execute([$c['usuario'], $c['email'], $c['telefone'], password_hash($c['senha'], PASSWORD_DEFAULT), $c['jogos'], $c['nick_aqw'], $c['nick_aq3d'], $c['nick_infinity'],
        agora(), hash('sha256', $token), CORES[random_int(0, count(CORES) - 1)], agora()]);
    $id = (int)db()->lastInsertId();
    $enviado = mandarConfirmacao(['email' => $c['email'], 'usuario' => $c['usuario']], $token);
    iniciarSessao($id);
    evento('cadastro', $c['jogos']);
    responder(['ok' => true, 'emailEnviado' => $enviado]);

  case 'entrar':
    exigirPost();
    $d = corpoJson();
    $login = mb_strtolower(trim((string)($d['login'] ?? '')));
    limitar('login', 10, 900);
    limitar('login-conta', 8, 900, $login);
    $q = db()->prepare('SELECT * FROM usuarios WHERE usuario = ? OR email = ?');
    $q->execute([$login, $login]);
    $u = $q->fetch();
    if (!$u || !password_verify((string)($d['senha'] ?? ''), $u['senha_hash'])) responder(['erro' => 'Usuário/e-mail ou senha incorretos.'], 401);
    if (password_needs_rehash($u['senha_hash'], PASSWORD_DEFAULT)) db()->prepare('UPDATE usuarios SET senha_hash = ? WHERE id = ?')->execute([password_hash((string)$d['senha'], PASSWORD_DEFAULT), $u['id']]);
    iniciarSessao((int)$u['id']);
    evento('login');
    responder(['ok' => true, 'usuario' => publicoUsuario($u)]);

  case 'sair':
    exigirPost();
    encerrarSessao();
    responder(['ok' => true]);

  case 'reenviar':
    exigirPost();
    $u = exigirUsuario(false);
    if ($u['confirmado']) responder(['ok' => true, 'jaConfirmado' => true]);
    limitar('reenviar', 3, 3600, (string)$u['id']);
    $token = bin2hex(random_bytes(32));
    db()->prepare('UPDATE usuarios SET token_confirma = ? WHERE id = ?')->execute([hash('sha256', $token), $u['id']]);
    responder(['ok' => mandarConfirmacao($u, $token)]);

  case 'esqueci':
    exigirPost();
    limitar('esqueci', 5, 3600);
    $email = mb_strtolower(trim((string)(corpoJson()['email'] ?? '')));
    $q = db()->prepare('SELECT * FROM usuarios WHERE email = ?');
    $q->execute([$email]);
    if ($u = $q->fetch()) {
      $token = bin2hex(random_bytes(32));
      db()->prepare('UPDATE usuarios SET token_senha = ?, token_senha_expira = ? WHERE id = ?')->execute([hash('sha256', $token), date('Y-m-d H:i:s', time() + 3600), $u['id']]);
      enviarEmail($u['email'], 'Redefinir sua senha no AQWBRASIL', emailModelo('Redefinir sua senha',
        "Recebemos um pedido para trocar a senha da conta {$u['usuario']}. O link vale por 1 hora.", 'Criar nova senha', SITE_URL . '/redefinir-senha/?token=' . $token));
    }
    // Mesma resposta sempre, para não revelar quais e-mails têm conta.
    responder(['ok' => true]);

  case 'redefinir':
    exigirPost();
    limitar('redefinir', 10, 3600);
    $d = corpoJson();
    $t = (string)($d['token'] ?? '');
    $senha = (string)($d['senha'] ?? '');
    if (mb_strlen($senha) < 8) responder(['erro' => 'A senha precisa ter pelo menos 8 caracteres.'], 400);
    $q = db()->prepare('SELECT id FROM usuarios WHERE token_senha = ? AND token_senha_expira > NOW()');
    $q->execute([hash('sha256', $t)]);
    $id = $q->fetchColumn();
    if (!$id) responder(['erro' => 'Esse link expirou ou já foi usado. Peça um novo em "Esqueci a senha".'], 400);
    db()->prepare('UPDATE usuarios SET senha_hash = ?, token_senha = NULL, token_senha_expira = NULL, confirmado = COALESCE(confirmado, NOW()) WHERE id = ?')->execute([password_hash($senha, PASSWORD_DEFAULT), $id]);
    db()->prepare('DELETE FROM sessoes WHERE usuario_id = ?')->execute([$id]);
    iniciarSessao((int)$id);
    responder(['ok' => true]);

  case 'atualizar':
    exigirPost();
    $u = exigirUsuario(false);
    $d = corpoJson();
    $c = lerCampos($d, false);
    db()->prepare('UPDATE usuarios SET telefone = ?, jogos = ?, nick_aqw = ?, nick_aq3d = ?, nick_infinity = ? WHERE id = ?')
      ->execute([$c['telefone'], $c['jogos'], $c['nick_aqw'], $c['nick_aq3d'], $c['nick_infinity'], $u['id']]);
    if (!empty($d['novaSenha'])) {
      if (!password_verify((string)($d['senhaAtual'] ?? ''), $u['senha_hash'])) responder(['erro' => 'Senha atual incorreta.', 'campo' => 'senhaAtual'], 400);
      if (mb_strlen((string)$d['novaSenha']) < 8) responder(['erro' => 'A nova senha precisa ter pelo menos 8 caracteres.', 'campo' => 'novaSenha'], 400);
      db()->prepare('UPDATE usuarios SET senha_hash = ? WHERE id = ?')->execute([password_hash((string)$d['novaSenha'], PASSWORD_DEFAULT), $u['id']]);
    }
    $q = db()->prepare('SELECT * FROM usuarios WHERE id = ?');
    $q->execute([$u['id']]);
    responder(['ok' => true, 'usuario' => publicoUsuario($q->fetch())]);

  case 'excluir':
    exigirPost();
    $u = exigirUsuario(false);
    if (!password_verify((string)(corpoJson()['senha'] ?? ''), $u['senha_hash'])) responder(['erro' => 'Senha incorreta.'], 400);
    $pdo = db();
    $pdo->prepare('DELETE FROM sessoes WHERE usuario_id = ?')->execute([$u['id']]);
    $pdo->prepare("UPDATE chat SET texto = '[mensagem apagada]', oculto = 1, motivo_oculto = 'conta excluída' WHERE usuario_id = ?")->execute([$u['id']]);
    $pdo->prepare('UPDATE push SET usuario_id = NULL WHERE usuario_id = ?')->execute([$u['id']]);
    $pdo->prepare('DELETE FROM usuarios WHERE id = ?')->execute([$u['id']]);
    encerrarSessao();
    evento('conta_excluida');
    responder(['ok' => true]);
}

responder(['erro' => 'Ação desconhecida.'], 404);
