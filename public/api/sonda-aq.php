<?php
// Sonda temporária: o servidor consegue ler a charpage da Artix?
header('Content-Type: application/json');
$out = [];
foreach (['https://account.aq.com/CharPage?id=Ldonator', 'https://account.aq.com/CharPage/Badges?ccid=26823343', 'https://account.aq.com/CharPage/Inventory?ccid=26823343'] as $u) {
  $ch = curl_init($u);
  curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15, CURLOPT_FOLLOWLOCATION => true, CURLOPT_USERAGENT => 'AQWBRASIL-avaliador/1.0 (+https://aqwbrasil.com.br)']);
  $b = curl_exec($ch);
  $out[] = ['url' => $u, 'status' => curl_getinfo($ch, CURLINFO_HTTP_CODE), 'bytes' => strlen((string)$b), 'erro' => curl_error($ch), 'inicio' => substr((string)$b, 0, 80)];
}
echo json_encode($out);
