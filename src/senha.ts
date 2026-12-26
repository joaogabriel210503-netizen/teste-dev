// Senha guardada só como hash scrypt com sal aleatório. Formato: scrypt$<sal>$<hash>, ambos em base64.
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const TAMANHO = 64;

/** Quem foi convidado e ainda não criou a senha. Não é um hash válido, então nenhuma senha confere. */
export const SEM_SENHA = '!';

export function gerarHash(senha: string): string {
  const sal = randomBytes(16);
  const hash = scryptSync(senha, sal, TAMANHO);
  return `scrypt$${sal.toString('base64')}$${hash.toString('base64')}`;
}

export function conferirSenha(senha: string, guardado: string): boolean {
  const [tipo, sal, hash] = guardado.split('$');
  if (tipo !== 'scrypt' || !sal || !hash) return false;
  const esperado = Buffer.from(hash, 'base64');
  const calculado = scryptSync(senha, Buffer.from(sal, 'base64'), esperado.length);
  return timingSafeEqual(calculado, esperado);
}

// Para gastar o mesmo tempo quando o e-mail não existe, sem revelar que ele não existe.
export const HASH_FALSO = gerarHash(randomBytes(12).toString('hex'));
