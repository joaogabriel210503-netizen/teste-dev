# 0002 · Convite por e-mail: Resend por REST

Status: aceita (ticket #19).

## Contexto

O Aprovador cadastra um Morador e a pessoa cria a própria senha por um link recebido por e-mail, válido por 7 dias. É o único envio de e-mail do produto: a spec deixa fora Avisos por WhatsApp, e-mail ou push, e os Avisos de agenda ficam só dentro do app. O convite é e-mail transacional de cadastro, não aviso de agenda. **Vale registrar essa exceção na spec; a decisão é do dono do produto.**

O ADR 0001 pede nenhuma dependência de produção, e o Node não traz cliente SMTP.

## Decisão

- **Resend**, por REST: `POST https://api.resend.com/emails` com `fetch`, `Authorization: Bearer`, corpo JSON `{ from, to, subject, text }` e o cabeçalho `Idempotency-Key` (`convite-<id do convite>`), para uma retentativa não duplicar o e-mail. Sem SDK e sem dependência nova.
- O app só conhece a função `EnviarEmail` (`src/email.ts`). Em teste ela captura a mensagem; em produção é `emailPorResend`. Trocar de provedor é trocar essa função.
- Variáveis de ambiente: `RESEND_API_KEY` (a chave), `QUADRA_EMAIL_DE` (o remetente, num domínio verificado no Resend, por exemplo `Jogo Marcado <quadra@seu-dominio.com.br>`), `QUADRA_URL_BASE` (o endereço público do app, usado no link do convite) e `QUADRA_CONDOMINIO` (o nome que vai no e-mail).
- **Sem provedor configurado o envio falha** com uma mensagem clara, e a pessoa fica cadastrada para o Aprovador reenviar. Não há modo que escreva o link em log ou arquivo, porque o token do convite não pode aparecer em lugar nenhum além do e-mail.
- O e-mail é só texto: nome do Condomínio, quem convidou, o link e a validade. Falha do provedor devolve só o status HTTP, sem corpo, destinatário nem link.

## Consequências

- Precisa de uma conta no Resend e de um domínio de envio verificado antes do primeiro convite real.
- Se o Resend ficar fora do ar, cadastrar continua funcionando e o Aprovador usa "Reenviar convite" depois.
- Não há "esqueci a senha" nesta versão: quem perde o acesso pede ao Aprovador um novo convite.
