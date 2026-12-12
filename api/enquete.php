<?php
// Enquete do dia.
//   GET  /api/enquete.php                 -> enquete de hoje, votos e se você já votou
//   POST /api/enquete.php {id, opcao}     -> registra seu voto (um por dia)
// A enquete do dia sai de /dados/enquetes.json, em rodízio pela data.
declare(strict_types=1);
require __DIR__ . '/_base.php';

function enqueteDeHoje(): array {
  $banco = json_decode((string)file_get_contents(dirname(__DIR__) . '/dados/enquetes.json'), true);
  $lista = $banco['enquetes'] ?? [];
  if (!$lista) responder(['erro' => 'Sem enquetes.'], 503);
  $hoje = new DateTimeImmutable('today');
  $dias = (int)floor(($hoje->getTimestamp() - (new DateTimeImmutable($banco['inicio'] ?? '2026-12-11'))->getTimestamp()) / 86400);
  $n = count($lista);
  $e = $lista[(($dias % $n) + $n) % $n];
  $e['dia'] = $hoje->format('Y-m-d');
  return $e;
}

function resultado(array $e): array {
  $q = db()->prepare('SELECT opcao, COUNT(*) AS n FROM votos WHERE dia = ? AND enquete = ? GROUP BY opcao');
  $q->execute([$e['dia'], $e['id']]);
  $votos = array_fill(0, count($e['opcoes']), 0);
  foreach ($q->fetchAll() as $r) if (isset($votos[(int)$r['opcao']])) $votos[(int)$r['opcao']] = (int)$r['n'];
  $m = db()->prepare('SELECT opcao FROM votos WHERE dia = ? AND quem = ?');
  $m->execute([$e['dia'], quem()]);
  $meu = $m->fetchColumn();
  return $e + ['votos' => $votos, 'total' => array_sum($votos), 'votou' => $meu === false ? null : (int)$meu];
}

$e = enqueteDeHoje();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
  $d = corpoJson();
  $opcao = filter_var($d['opcao'] ?? null, FILTER_VALIDATE_INT);
  if (($d['id'] ?? '') !== $e['id']) responder(['erro' => 'Essa enquete já encerrou. Recarregue a página para ver a de hoje.'], 409);
  if ($opcao === false || $opcao < 0 || $opcao >= count($e['opcoes'])) responder(['erro' => 'Opção inválida.'], 400);
  limitar('voto', 20, 3600);
  db()->prepare('INSERT IGNORE INTO votos (dia, enquete, opcao, quem, criado) VALUES (?, ?, ?, ?, ?)')
    ->execute([$e['dia'], $e['id'], $opcao, quem(), date('Y-m-d H:i:s')]);
}

responder(resultado($e));
