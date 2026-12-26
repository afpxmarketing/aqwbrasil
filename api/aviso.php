<?php
// Aviso do topo do site (definido em Painel admin → Aviso no site).
//   GET /api/aviso.php -> {aviso: {id, texto, link, botao, tipo}} ou {aviso: null}
declare(strict_types=1);
require __DIR__ . '/_base.php';

$a = json_decode((string)configDb('aviso'), true);
if (!$a || empty($a['texto']) || (!empty($a['ate']) && strtotime($a['ate']) < time())) $a = null;
header_remove('Cache-Control');
header('Cache-Control: public, max-age=120');
responder(['aviso' => $a ? array_intersect_key($a, array_flip(['id', 'texto', 'link', 'botao', 'tipo'])) : null]);
