<?php
// Contador de acessos próprio (sem cookies): cada página vista e alguns eventos do site.
// O visitante vira um código anônimo que muda todo dia (hash de IP + navegador + data + sal).
declare(strict_types=1);
require __DIR__ . '/_base.php';

$ua = $_SERVER['HTTP_USER_AGENT'] ?? '';
if ($ua === '' || preg_match('/bot|crawl|spider|slurp|preview|lighthouse|headless|python|curl|wget|monitor|facebookexternalhit|whatsapp/i', $ua)) { http_response_code(204); exit; }
$d = corpoJson();

if (!empty($d['e'])) {
  $tipos = ['aqwdle_jogo', 'aqwdle_vitoria', 'busca', 'enquete_voto', 'push_clique', 'video_play', 'compartilhar', 'avaliacao', 'desafio_visita'];
  if (in_array($d['e'], $tipos, true)) { limitar('evento', 120, 3600); evento($d['e'], isset($d['d']) ? (string)$d['d'] : null); }
  http_response_code(204); exit;
}

$caminho = mb_substr(parse_url((string)($d['p'] ?? '/'), PHP_URL_PATH) ?: '/', 0, 255);
if (str_starts_with($caminho, '/admin') || str_starts_with($caminho, '/api')) { http_response_code(204); exit; }
limitar('hit', 300, 3600);
$ref = (string)($d['r'] ?? '');
$host = $ref ? (parse_url($ref, PHP_URL_HOST) ?: '') : '';
$host = preg_replace('/^www\./', '', mb_strtolower($host));
if ($host === 'aqwbrasil.com.br') $host = '';
$dispositivo = preg_match('/tablet|ipad/i', $ua) ? 'tablet' : (preg_match('/mobi|android|iphone/i', $ua) ? 'celular' : 'computador');
$visitante = substr(hash('sha256', cfg('sal') . '|' . ip() . '|' . $ua . '|' . date('Y-m-d')), 0, 16);
db()->prepare('INSERT INTO acessos (dia, hora, caminho, referencia, utm, dispositivo, visitante) VALUES (CURDATE(), ?, ?, ?, ?, ?, ?)')
  ->execute([agora(), $caminho, $host ?: null, mb_substr((string)($d['u'] ?? ''), 0, 80) ?: null, $dispositivo, $visitante]);
http_response_code(204);
