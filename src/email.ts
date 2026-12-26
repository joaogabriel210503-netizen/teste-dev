// Envio de e-mail: uma função que o resto do app recebe. Em teste ela só captura a mensagem; em produção fala com o Resend.
export type Email = { para: string; assunto: string; texto: string; chaveDeIdempotencia?: string };
export type EnviarEmail = (email: Email) => Promise<void>;

const TEMPO_LIMITE_MS = 10_000;

/**
 * Resend por REST (`POST https://api.resend.com/emails`), sem dependência nova. A chave de idempotência evita o e-mail
 * duplicado numa retentativa. As falhas não levam o corpo da resposta, o destinatário nem o link: só o que o app precisa saber.
 */
export function emailPorResend(cfg: { chave: string; de: string }, buscar: typeof fetch = fetch): EnviarEmail {
  return async (email) => {
    const headers: Record<string, string> = { authorization: `Bearer ${cfg.chave}`, 'content-type': 'application/json' };
    if (email.chaveDeIdempotencia) headers['idempotency-key'] = email.chaveDeIdempotencia;
    let resposta: Response;
    try {
      resposta = await buscar('https://api.resend.com/emails', {
        method: 'POST', headers, signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
        body: JSON.stringify({ from: cfg.de, to: [email.para], subject: email.assunto, text: email.texto })
      });
    } catch {
      throw new Error('Falha de rede ao falar com o provedor de e-mail.');
    }
    if (!resposta.ok) throw new Error(`O provedor de e-mail respondeu ${resposta.status}.`);
  };
}

/** Sem provedor configurado, o envio falha de forma clara em vez de gravar o link em log ou arquivo. */
export const emailNaoConfigurado: EnviarEmail = async () => {
  throw new Error('O envio de e-mail não está configurado (RESEND_API_KEY e QUADRA_EMAIL_DE).');
};
