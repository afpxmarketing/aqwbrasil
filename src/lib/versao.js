import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// Arquivos de public/assets ficam 1 ano no cache do navegador. A versão (hash do
// conteúdo) na URL faz todo mundo baixar o arquivo novo assim que ele muda.
export function comVersao(url) {
  const conteudo = fs.readFileSync(path.join(process.cwd(), 'public', url));
  return `${url}?v=${crypto.createHash('sha256').update(conteudo).digest('hex').slice(0, 10)}`;
}
