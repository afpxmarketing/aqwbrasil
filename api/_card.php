<?php
// Card de compartilhamento do Avaliador (1200 x 630, JPEG), desenhado com GD.
// É a imagem que aparece na prévia do link no WhatsApp, no X e no Discord.
declare(strict_types=1);

const CARD_W = 1200;
const CARD_H = 630;

function cardCor($im, string $hex, int $alfa = 0) {
  $hex = ltrim($hex, '#');
  return imagecolorallocatealpha($im, hexdec(substr($hex, 0, 2)), hexdec(substr($hex, 2, 2)), hexdec(substr($hex, 4, 2)), $alfa);
}

function cardCorNota(float $n): string {
  return $n >= 9 ? '#ff9a3c' : ($n >= 7.5 ? '#E4B94E' : ($n >= 6 ? '#c18bff' : ($n >= 4 ? '#39D8FF' : ($n >= 2 ? '#7ddc7a' : '#b9b4a6'))));
}

function cardNum(?float $n): string {
  if ($n === null) return '—';
  return $n >= 10 ? '10' : str_replace('.', ',', number_format($n, 1, '.', ''));
}

// Escreve texto encolhendo a fonte até caber na largura.
function cardTexto($im, string $txt, string $fonte, float $tam, int $x, int $y, $cor, int $largMax = 0, string $alinha = 'esq'): void {
  for (; $tam > 10; $tam -= 1) {
    $b = imagettfbbox($tam, 0, $fonte, $txt);
    $w = $b[2] - $b[0];
    if (!$largMax || $w <= $largMax) break;
  }
  if ($alinha === 'dir') $x -= $w;
  elseif ($alinha === 'centro') $x -= (int)($w / 2);
  imagettftext($im, $tam, 0, $x, $y, $cor, $fonte, $txt);
}

function cardRetanguloArredondado($im, int $x1, int $y1, int $x2, int $y2, int $r, $cor): void {
  imagefilledrectangle($im, $x1 + $r, $y1, $x2 - $r, $y2, $cor);
  imagefilledrectangle($im, $x1, $y1 + $r, $x2, $y2 - $r, $cor);
  foreach ([[$x1 + $r, $y1 + $r], [$x2 - $r, $y1 + $r], [$x1 + $r, $y2 - $r], [$x2 - $r, $y2 - $r]] as [$cx, $cy]) imagefilledellipse($im, $cx, $cy, $r * 2, $r * 2, $cor);
}

function gerarCardOg(array $d, ?string $retrato): string {
  $F = __DIR__ . '/fontes/';
  $titulo = $F . 'EagleLake.ttf'; $reg = $F . 'Inter-Regular.ttf'; $neg = $F . 'Inter-Bold.ttf';
  $im = imagecreatetruecolor(CARD_W, CARD_H);
  imagealphablending($im, true);
  imageantialias($im, true);

  // Fundo: degradê escuro com brilho na cor da nota.
  for ($y = 0; $y < CARD_H; $y++) {
    $t = $y / CARD_H;
    imageline($im, 0, $y, CARD_W, $y, imagecolorallocate($im, (int)(27 - 20 * $t), (int)(20 - 14 * $t), (int)(32 - 21 * $t)));
  }
  $n = (float)($d['notas']['overall'] ?? 0);
  $corNota = cardCorNota($n);
  for ($r = 420; $r > 0; $r -= 8) imagefilledellipse($im, 960, 300, $r * 2, (int)($r * 1.6), cardCor($im, $corNota, 126 - (int)(5 * (1 - $r / 420))));

  // Retrato (ou cenário do portal, se o print ainda não existe).
  $foto = null;
  if ($retrato && is_file($retrato)) $foto = @imagecreatefromwebp($retrato);
  $cenario = false;
  if (!$foto) { $foto = @imagecreatefromwebp(dirname(__DIR__) . '/assets/cenarios/capa-960.webp'); $cenario = true; }
  $bx = 36; $bw = 690;
  $bh = $foto && !$cenario ? min(CARD_H - 72, (int)round($bw * imagesy($foto) / imagesx($foto))) : 440;
  $by = (int)((CARD_H - $bh) / 2);
  if ($foto) {
    $iw = imagesx($foto); $ih = imagesy($foto);
    $esc = $cenario ? max($bw / $iw, $bh / $ih) : min($bw / $iw, $bh / $ih);
    $dw = (int)($iw * $esc); $dh = (int)($ih * $esc);
    $dx = $bx + (int)(($bw - $dw) / 2); $dy = $by + (int)(($bh - $dh) / 2);
    $quadro = imagecreatetruecolor($bw, $bh);
    imagefill($quadro, 0, 0, imagecolorallocate($quadro, 12, 10, 16));
    imagecopyresampled($quadro, $foto, $dx - $bx, $dy - $by, 0, 0, $dw, $dh, $iw, $ih);
    if ($cenario) {
      imagefilledrectangle($quadro, 0, 0, $bw, $bh, imagecolorallocatealpha($quadro, 8, 6, 12, 50));
      cardTexto($quadro, 'AdventureQuest Worlds', $titulo, 40, (int)($bw / 2), (int)($bh / 2), imagecolorallocate($quadro, 255, 247, 230), $bw - 60, 'centro');
    }
    imagecopy($im, $quadro, $bx, $by, 0, 0, $bw, $bh);
    imagedestroy($quadro); imagedestroy($foto);
    imagesetthickness($im, 3);
    imagerectangle($im, $bx, $by, $bx + $bw, $by + $bh, cardCor($im, '#E4B94E', 40));
    imagesetthickness($im, 1);
  }

  // Coluna da direita.
  $x = 762; $larg = CARD_W - $x - 40;
  $ouro = cardCor($im, '#E4B94E'); $branco = cardCor($im, '#fff7e6'); $cinza = cardCor($im, '#cfc6b3'); $cn = cardCor($im, $corNota);
  cardTexto($im, 'AVALIAÇÃO DE CONTA', $neg, 15, $x, 74, $ouro, $larg);
  cardTexto($im, (string)($d['nome'] ?? ''), $titulo, 44, $x, 136, $branco, $larg);
  cardTexto($im, implode(' · ', array_filter(['Nível ' . ($d['nivel'] ?? '?'), $d['classe'] ?? null])), $reg, 17, $x, 172, $cinza, $larg);

  // Anel da nota, desenhado em 3x e reduzido (bordas suaves).
  $cx = $x + 92; $cy = 290; $diam = 176; $S = 3; $tam = $diam + 24;
  $anel = imagecreatetruecolor($tam * $S, $tam * $S);
  imagealphablending($anel, false); imagesavealpha($anel, true);
  imagefill($anel, 0, 0, imagecolorallocatealpha($anel, 0, 0, 0, 127));
  imagealphablending($anel, true);
  $pinta = function ($cor, float $de, float $ate) use ($anel, $S, $tam, $diam) {
    $c = $tam * $S / 2; $raio = $diam * $S / 2; $esp = 16 * $S;
    for ($a = $de; $a <= $ate; $a += 0.4) {
      $rad = deg2rad($a);
      imagefilledellipse($anel, (int)round($c + $raio * cos($rad)), (int)round($c + $raio * sin($rad)), $esp, $esp, $cor);
    }
  };
  $pinta(imagecolorallocate($anel, 62, 54, 70), 0, 360);
  if ($n > 0) { $h = ltrim($corNota, '#'); $pinta(imagecolorallocate($anel, hexdec(substr($h, 0, 2)), hexdec(substr($h, 2, 2)), hexdec(substr($h, 4, 2))), -90, -90 + 360 * $n / 10); }
  imagecopyresampled($im, $anel, $cx - (int)($tam / 2), $cy - (int)($tam / 2), 0, 0, $tam, $tam, $tam * $S, $tam * $S);
  imagedestroy($anel);
  cardTexto($im, cardNum($n), $titulo, 54, $cx, $cy + 20, $branco, 130, 'centro');
  cardTexto($im, 'CONTA', $neg, 14, $x + 206, 268, $cinza, $larg - 206);
  cardTexto($im, mb_strtoupper((string)($d['titulo'] ?? '')), $neg, 30, $x + 206, 308, $cn, $larg - 206);

  // Barras.
  $yb = 420;
  foreach ([['Itens', $d['notas']['itens'] ?? null], ['Badges e conquistas', $d['notas']['badges'] ?? null]] as [$rot, $v]) {
    cardTexto($im, $rot, $reg, 17, $x, $yb, cardCor($im, '#e8dfcc'), $larg - 60);
    cardTexto($im, cardNum($v === null ? null : (float)$v), $neg, 19, CARD_W - 40, $yb, $branco, 60, 'dir');
    cardRetanguloArredondado($im, $x, $yb + 12, CARD_W - 40, $yb + 22, 5, cardCor($im, '#ffffff', 108));
    if ($v) cardRetanguloArredondado($im, $x, $yb + 12, $x + max(12, (int)(($larg) * (float)$v / 10)), $yb + 22, 5, $ouro);
    $yb += 62;
  }
  $raros = $d['itens']['contagem']['raros'] ?? 0; $bdg = $d['badges']['total'] ?? 0;
  cardTexto($im, $raros . ' itens raros · ' . $bdg . ' badges', $reg, 16, $x, 548, $cinza, $larg);
  cardTexto($im, 'Avalie a sua: aqwbrasil.com.br/avaliar-conta', $neg, 15, $x, 590, $ouro, $larg);

  ob_start();
  imagejpeg($im, null, 86);
  imagedestroy($im);
  return (string)ob_get_clean();
}
