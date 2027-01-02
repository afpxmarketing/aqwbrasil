<?php
// Núcleo do Avaliador de conta (usado por avaliar.php e cron.php).
// Lê a character page pública, o inventário e as badges, cruza os itens
// com a base de raridade da AQW Wiki (public/dados/raridade.json) e dá
// três notas de 0 a 10: itens, badges/conquistas e overall.
declare(strict_types=1);

const AVALIADOR_VERSAO = 1;
const AVALIADOR_UA = 'AQWBRASIL-avaliador/1.0 (+https://aqwbrasil.com.br)';

// Tipos que são equipamento de verdade (o resto é material, item de missão, casa...).
const TIPOS_EQUIP = ['class', 'armor', 'helm', 'cape', 'pet', 'misc', 'ground', 'sword', 'axe', 'dagger', 'gun',
  'handgun', 'rifle', 'bow', 'mace', 'polearm', 'staff', 'wand', 'whip', 'necklace', 'weapon'];

function avBaixar(string $url): array {
  $ch = curl_init($url);
  curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => true, CURLOPT_MAXREDIRS => 3,
    CURLOPT_TIMEOUT => 15, CURLOPT_CONNECTTIMEOUT => 6, CURLOPT_USERAGENT => AVALIADOR_UA,
    CURLOPT_HTTPHEADER => ['Accept: text/html,application/json'],
  ]);
  $r = curl_exec($ch);
  $st = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
  curl_close($ch);
  return [$st, $r === false ? null : (string)$r];
}

function wikiSlug(string $s): string {
  $s = strtolower(html_entity_decode($s, ENT_QUOTES | ENT_HTML5, 'UTF-8'));
  $s = preg_replace('/[^a-z0-9]+/', '-', $s);
  return trim($s, '-');
}

function baseRaridade(): array {
  static $base = null;
  if ($base !== null) return $base;
  $base = ['r' => [], 's' => [], 'p' => [], 'l' => []];
  $txt = @file_get_contents(__DIR__ . '/../dados/raridade.json');
  $d = $txt ? json_decode($txt, true) : null;
  if (is_array($d)) foreach (['r', 's', 'p', 'l'] as $k) $base[$k] = array_flip($d[$k] ?? []);
  return $base;
}

// Marca cada item: raro, sazonal, pseudo-raro, legend (membro), AC.
function classificarItem(array $it): array {
  $b = baseRaridade();
  $nome = (string)($it['strName'] ?? '');
  $tipo = strtolower(trim((string)($it['strType'] ?? '')));
  $slug = wikiSlug($nome);
  $cands = [$slug, $slug . '-' . wikiSlug($tipo)];
  foreach (['class', 'armor', 'helm', 'cape', 'pet', 'misc', 'weapon', 'item'] as $suf) $cands[] = $slug . '-' . $suf;
  $tem = function (string $k) use ($b, $cands): bool { foreach ($cands as $c) if (isset($b[$k][$c])) return true; return false; };
  $raro = $tem('r');
  $saz = $tem('s');
  $pseudo = !$raro && $tem('p');
  $legend = !empty($it['bUpgrade']) || $tem('l');
  $ac = !empty($it['bCoins']);
  $equip = in_array($tipo, TIPOS_EQUIP, true);
  $pts = 0.5 + ($ac ? 1 : 0) + ($legend ? 1 : 0) + ($pseudo ? 3 : 0) + ($saz ? 2 : 0) + ($raro ? 8 : 0) + ($tipo === 'class' ? 2 : 0);
  if (!$equip) $pts *= 0.3;
  $tags = [];
  if ($raro) $tags[] = 'Raro';
  if ($saz) $tags[] = 'Sazonal';
  if ($pseudo) $tags[] = 'Pseudo-raro';
  if ($legend) $tags[] = 'Legend';
  if ($ac) $tags[] = 'AC';
  return ['nome' => $nome, 'tipo' => $it['strType'] ?? '', 'slug' => $slug, 'tags' => $tags, 'pts' => round($pts, 2),
    'raro' => $raro, 'saz' => $saz, 'pseudo' => $pseudo, 'legend' => $legend, 'ac' => $ac, 'equip' => $equip, 'classe' => $tipo === 'class'];
}

function pontosBadge(array $b): float {
  $cat = strtolower((string)($b['sCategory'] ?? ''));
  $tit = strtolower((string)($b['sTitle'] ?? ''));
  $pts = ['legendary' => 3, 'exclusive' => 6, 'heromart' => 2, 'support' => 2, 'battle' => 1][$cat] ?? 1.5;
  if (trim($tit) === 'founder') $pts += 20;          // fundador original do AQW (2008)
  elseif (strpos($tit, 'founder') !== false) $pts += 4; // apoiadores de outros jogos (Infinity, Dragons...)
  elseif (preg_match('/\bbeta\b|alpha/', $tit)) $pts += 8;
  elseif (preg_match('/\bstaff\b|moderator|artix entertainment|game designer/', $tit)) $pts += 12;
  elseif (preg_match('/guardian/', $tit)) $pts += 3;
  return $pts;
}

function nota(float $pts, float $k): float { return round(10 * (1 - exp(-$pts / $k)), 1); }

function titulo(float $n): string {
  if ($n >= 9) return 'Mítica';
  if ($n >= 7.5) return 'Lendária';
  if ($n >= 6) return 'Épica';
  if ($n >= 4) return 'Rara';
  if ($n >= 2) return 'Incomum';
  return 'Comum';
}

// Avalia um personagem. Devolve ['erro'=>..., 'status'=>...] ou o resultado.
function avaliarPersonagem(string $nick): array {
  [$st, $html] = avBaixar('https://account.aq.com/CharPage?id=' . rawurlencode($nick));
  if ($html === null || $st >= 500) return ['erro' => 'A character page oficial não respondeu agora. Tente de novo em alguns minutos.', 'status' => 502];
  $txt = html_entity_decode(strip_tags(preg_replace('#<(script|style)\b[^>]*>.*?</\1>#is', ' ', $html)), ENT_QUOTES | ENT_HTML5, 'UTF-8');
  $txt = preg_replace('/\s+/u', ' ', $txt);
  if (!preg_match('/Level:?\s*(\d{1,3})/i', $txt, $m) || !preg_match('/ccid\s*[=:]\s*[\'"]?(\d+)/i', $html, $cc)) {
    return ['erro' => 'Não encontrei esse personagem. Confira o nome exatamente como aparece no jogo.', 'status' => 404];
  }
  $nivel = (int)$m[1];
  $nome = $nick;
  if (preg_match('#<h1[^>]*>(.*?)</h1>#is', $html, $h)) $nome = trim(html_entity_decode(strip_tags($h[1]), ENT_QUOTES | ENT_HTML5, 'UTF-8')) ?: $nick;
  $classe = preg_match('/Class:?\s*(.+?)\s+(Faction|Guild|Weapon|Armor|Helm|Cape|Pet|Misc)\b/i', $txt, $mc) ? trim($mc[1]) : null;
  $ccid = $cc[1];

  [, $jb] = avBaixar('https://account.aq.com/CharPage/Badges?ccid=' . $ccid);
  $badges = $jb ? json_decode($jb, true) : null;
  $badges = is_array($badges) ? $badges : [];
  [, $ji] = avBaixar('https://account.aq.com/CharPage/Inventory?ccid=' . $ccid);
  $inv = $ji ? json_decode($ji, true) : null;
  return calcularAvaliacao($nome, $nivel, $classe, is_array($inv) ? $inv : null, $badges);
}

// Cálculo das notas, separado da leitura para poder ser testado.
function calcularAvaliacao(string $nome, int $nivel, ?string $classe, ?array $inv, array $badges): array {
  $privado = !is_array($inv) || count($inv) === 0;
  $inv = is_array($inv) ? $inv : [];

  // ---- Itens
  $itens = array_map('classificarItem', $inv);
  usort($itens, fn($a, $b) => $b['pts'] <=> $a['pts']);
  $ptsItens = array_sum(array_column($itens, 'pts'));
  $c = fn(string $k) => count(array_filter($itens, fn($i) => $i[$k]));
  $contItens = ['total' => count($itens), 'raros' => $c('raro'), 'sazonais' => $c('saz'), 'pseudo' => $c('pseudo'),
    'ac' => $c('ac'), 'legend' => $c('legend'), 'classes' => $c('classe')];

  // ---- Badges
  $lista = [];
  foreach ($badges as $b) {
    $lista[] = ['titulo' => (string)($b['sTitle'] ?? ''), 'categoria' => (string)($b['sCategory'] ?? ''),
      'descricao' => mb_substr(trim(strip_tags((string)($b['sDesc'] ?? ''))), 0, 160),
      'imagem' => !empty($b['sFileName']) ? 'https://game.aq.com/game/gamefiles/badges/' . rawurlencode((string)$b['sFileName']) : null,
      'pts' => pontosBadge($b)];
  }
  usort($lista, fn($a, $b) => $b['pts'] <=> $a['pts']);
  $ptsBadges = array_sum(array_column($lista, 'pts'));
  $porCat = [];
  foreach ($lista as $b) $porCat[$b['categoria'] ?: 'Outras'] = ($porCat[$b['categoria'] ?: 'Outras'] ?? 0) + 1;
  arsort($porCat);

  $nItens = $privado ? null : nota($ptsItens, 260);
  $nBadges = nota($ptsBadges, 140);
  $overall = $privado ? $nBadges : round(0.6 * $nItens + 0.4 * $nBadges, 1);

  return [
    'versao' => AVALIADOR_VERSAO,
    'nome' => mb_substr($nome, 0, 40), 'nivel' => $nivel, 'classe' => $classe ? mb_substr($classe, 0, 60) : null,
    'notas' => ['overall' => $overall, 'itens' => $nItens, 'badges' => $nBadges],
    'titulo' => titulo($overall),
    'inventarioPrivado' => $privado,
    'itens' => ['contagem' => $contItens, 'destaques' => array_map(fn($i) => ['nome' => $i['nome'], 'tipo' => $i['tipo'], 'tags' => $i['tags'],
      'wiki' => 'http://aqwwiki.wikidot.com/' . $i['slug']], array_slice(array_values(array_filter($itens, fn($i) => $i['equip'])), 0, 10))],
    'badges' => ['total' => count($lista), 'categorias' => $porCat,
      'destaques' => array_map(fn($b) => array_diff_key($b, ['pts' => 1]), array_slice($lista, 0, 8))],
    'avaliadoEm' => date('c'),
  ];
}

function salvarAvaliacao(string $chave, array $r): void {
  $agora = date('Y-m-d H:i:s');
  db()->prepare('INSERT INTO avaliacoes (chave, nome, nivel, classe, nota, nota_itens, nota_badges, dados, no_ranking, criado, atualizado)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
      ON DUPLICATE KEY UPDATE nome=VALUES(nome), nivel=VALUES(nivel), classe=VALUES(classe), nota=VALUES(nota),
        nota_itens=VALUES(nota_itens), nota_badges=VALUES(nota_badges), dados=VALUES(dados), atualizado=VALUES(atualizado)')
    ->execute([$chave, $r['nome'], $r['nivel'], $r['classe'], $r['notas']['overall'], $r['notas']['itens'], $r['notas']['badges'],
      json_encode($r, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $agora, $agora]);
}

function chaveNick(string $nick): string { return mb_strtolower(trim($nick)); }

// ---------- Retrato (print da charpage) ----------
// O print é tirado por um robô no GitHub Actions (robo/retrato.mjs), que abre o
// player oficial do personagem com o Ruffle. O site pede o print disparando o
// workflow com um bilhete de uso único (vale 25 minutos e só serve para enviar
// os prints que estão na fila). As imagens ficam fora da pasta pública.
const RETRATO_REPO = 'afpxmarketing/aqwbrasil';

function pastaRetratos(): string {
  $d = dirname(__DIR__, 2) . '/aqwbr-privado/retratos';
  if (!is_dir($d)) @mkdir($d, 0750, true);
  return $d;
}
function arquivoRetrato(string $chave): string { return pastaRetratos() . '/' . hash('sha1', $chave) . '.webp'; }

// Marca o pedido de retrato (se ainda não há um recente) e garante um robô na fila.
function pedirRetrato(string $chave): void {
  $q = db()->prepare('SELECT retrato_em, retrato_pedido FROM avaliacoes WHERE chave = ?');
  $q->execute([$chave]);
  $l = $q->fetch(PDO::FETCH_ASSOC);
  if (!$l) return;
  $temNovo = $l['retrato_em'] && strtotime($l['retrato_em']) > time() - 7 * 86400 && is_file(arquivoRetrato($chave));
  if ($temNovo) return;
  if (!$l['retrato_pedido'] || strtotime($l['retrato_pedido']) < time() - 1800) {
    db()->prepare('UPDATE avaliacoes SET retrato_pedido = ? WHERE chave = ?')->execute([date('Y-m-d H:i:s'), $chave]);
  }
  dispararRetratos();
}

function bilheteRetrato(): ?array {
  $b = json_decode((string)configDb('retrato_bilhete'), true);
  return is_array($b) && ($b['expira'] ?? 0) > time() ? $b : null;
}

// Dispara o workflow "Retratos" se não houver um rodando e houver fila.
function dispararRetratos(): bool {
  if (bilheteRetrato()) return false;
  $n = (int)db()->query('SELECT COUNT(*) FROM avaliacoes WHERE retrato_pedido IS NOT NULL AND retrato_pedido > NOW() - INTERVAL 1 DAY')->fetchColumn();
  if (!$n) return false;
  $token = configDb('github_token');
  if (!$token) return false;
  $bilhete = bin2hex(random_bytes(20));
  configDb('retrato_bilhete', json_encode(['hash' => hash('sha256', $bilhete), 'expira' => time() + 1500]));
  $ch = curl_init('https://api.github.com/repos/' . RETRATO_REPO . '/actions/workflows/retratos.yml/dispatches');
  curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true, CURLOPT_POST => true, CURLOPT_TIMEOUT => 15,
    CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $token, 'Accept: application/vnd.github+json', 'X-GitHub-Api-Version: 2022-11-28', 'User-Agent: AQWBRASIL-avaliador', 'Content-Type: application/json'],
    CURLOPT_POSTFIELDS => json_encode(['ref' => 'main', 'inputs' => ['bilhete' => $bilhete]]),
  ]);
  curl_exec($ch);
  $st = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
  curl_close($ch);
  if ($st !== 204) { configDb('retrato_bilhete', null); return false; }
  return true;
}

function bilheteValido(string $b): bool {
  $atual = bilheteRetrato();
  return $atual && $b !== '' && hash_equals($atual['hash'], hash('sha256', $b));
}
