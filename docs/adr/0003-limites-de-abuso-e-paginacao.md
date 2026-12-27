# 0003 · Limites de abuso e paginação no servidor

Status: aceita.

## Contexto

O app tem login, um envio de e-mail (o convite) e listas que crescem com o tempo (Agendamentos, Decisões, Avisos, Moradores). Sem limite, qualquer pessoa pode tentar senhas à vontade, encher a caixa de e-mail de alguém ou pedir uma lista inteira de uma vez. Esconder o botão na tela não resolve: o limite precisa estar no servidor.

## Decisão

- **Rate limit em memória** (`src/limitador.ts`), janela deslizante, relógio injetado. Vale por processo, o que basta para um app de um processo só. Recusa com `429` e `Retry-After`.
  - Login: 5 falhas por e-mail e IP em 15 min, 30 por IP, e 30 por e-mail em 1 h somando todos os IPs (contra ataque espalhado; custo: quem erra a senha 30 vezes de IPs variados trava a conta por até 1 h). A checagem vem **antes** de gastar CPU com o hash da senha, e vale igual para e-mail que não existe (o travamento não revela quem tem conta). Entrar certo zera a contagem do e-mail.
  - POSTs: 120 por IP por minuto. O corpo é lido antes de resolver a sessão e o papel, para que a permissão valha no momento da ação.
  - Link de convite: 20 tentativas por IP em 15 min, certas ou erradas.
  - E-mail de convite: 20 por Aprovador por hora, e no máximo 3 reenvios por pessoa por hora, para ninguém ser enchido de e-mail.
- **O IP** é o do socket. Atrás de proxy reverso, `QUADRA_CONFIAR_PROXY=1` passa a usar o último endereço de `X-Forwarded-For`. Sem a variável, o cabeçalho é ignorado, porque qualquer um o forja.
- **O que chega nos POSTs**: só `application/x-www-form-urlencoded` (`415` para JSON, multipart, texto ou sem tipo), até 16 KB, 40 campos e 8 KB por campo (`413`). O app não recebe upload; se um dia receber, precisa de limite de tipo, tamanho e conteúdo próprio, e de rate limit.
- **Timeouts**: cabeçalho em 15 s, pedido inteiro em 30 s, conexão ociosa em 5 s.
- **Paginação na consulta**: 20 itens por página, `LIMIT/OFFSET` no SQL, com `COUNT` separado. Do pedido vem só o número da página (dígitos de 1 a 999999; o resto vira 1; além do fim cai na última). O tamanho nunca vem do pedido. Os selos de contagem (pedidos pendentes, avisos novos) contam o total, não a página.

## Consequências

- Reiniciar o processo zera os contadores. Para vários processos seria preciso um armazenamento compartilhado.
- Atrás de proxy sem `QUADRA_CONFIAR_PROXY=1`, todos os usuários dividem o mesmo IP e os limites por IP pegam todo mundo.
- `OFFSET` fica lento em listas muito grandes. Para o tamanho de um condomínio não é problema; se for, troca-se por paginação por cursor.
