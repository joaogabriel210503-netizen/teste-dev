# Threat model: Jogo Marcado (Agendamento da Quadra do condomínio)
<!-- threat-model-format: 1 -->

> Rascunho escrito por um agente a partir do código. Vale como texto para o time corrigir, não como decisão dos donos. Os itens marcados `(assumed)` são suposições.

## System
App web de um condomínio só, em Node 24 com TypeScript sem build, SQLite (`node:sqlite`) e HTML renderizado no servidor, sem JavaScript no navegador (`docs/adr/0001`).
Roda como um processo só, atrás de HTTPS e de um proxy reverso (assumed), operado pela administração do condomínio. Moradores e Aprovadores usam pelo celular.
O convite sai por e-mail pelo Resend (`docs/adr/0002`). Não faz parte do que roda: `test/`, `docs/` e `src/semente.ts`, que é uma carga inicial rodada à mão.

## Principals
- P1 Visitante: qualquer pessoa na internet, sem login. Controls: o corpo e os cabeçalhos de qualquer pedido, o caminho da URL, o e-mail e a senha digitados em `/entrar`, o token de um link de convite. Trusted for: nada.
- P2 Morador: pessoa com Apartamento, logada. Controls: os campos dos formulários de agendar, cancelar e avisos, os identificadores na URL, a Justificativa (texto livre, lido por Aprovadores). Trusted for: agendar e cancelar os próprios Agendamentos e ver os do próprio Apartamento.
- P3 Aprovador: pessoa com o papel de Aprovador, que pode ser também Morador. Controls: nome, e-mail e Apartamento de quem cadastra, a observação de recusa, os identificadores na URL. Trusted for: decidir pedidos, cadastrar Moradores, reenviar convites e dar ou tirar o papel de Aprovador de outras pessoas. Todo Aprovador tem o mesmo poder.
- P4 Convidado: quem recebeu um link de convite e ainda não tem senha. Controls: a senha nova e a confirmação. Trusted for: criar a própria senha, uma vez.
- P5 Operador: quem sobe o app e define as variáveis de ambiente. Trusted for: tudo que é configuração (`RESEND_API_KEY`, `QUADRA_URL_BASE`, `QUADRA_CONFIAR_PROXY`, `QUADRA_PORTARIA` e as regras da Quadra).
- P6 Provedor de e-mail (Resend): serviço externo. Controls: a resposta HTTP ao envio. Trusted for: entregar o e-mail; a resposta nunca é usada para decidir acesso.

## Assets
- A1 Contas e sessões: quem assume a sessão de um Morador ou de um Aprovador age em nome dele.
- A2 Poder de Aprovador: decidir pedidos acima do Limite, cadastrar pessoas e dar o papel a outras.
- A3 Privacidade entre Apartamentos: nome, Apartamento e Justificativa de um Apartamento não saem para outro.
- A4 Integridade da agenda: nenhum Bloco duplicado, Limite diário respeitado, decisão e cancelamento só por quem pode.
- A5 Token do convite: quem o tem cria a senha de uma conta nova.
- A6 Rastro de auditoria: quem decidiu, cancelou ou mudou papéis.

## Wanted
- W1 Um Morador lê ou muda dado de outro Apartamento (Agendamento, aviso, pedido). Where: S2, S3. Why: a privacidade entre Apartamentos é a regra central do produto.
- W2 Alguém sem papel de Aprovador decide um pedido, cadastra uma pessoa, dá o papel ou manda e-mail de convite, inclusive com papel trocado ou revogado no meio da requisição. Where: S3, S4. Why: o Aprovador é o único papel de poder.
- W3 Alguém sem login, ou com a sessão de outro, entra numa conta: adivinha ou reaproveita token de convite ou de sessão, escapa do travamento de login, ou faz um POST de outra origem. Where: S1, S4. Why: é a porta de entrada de A1 e A5.
- W4 O estado de um Agendamento sai do que as regras permitem: aprovar ou cancelar duas vezes, estourar o Limite diário, ocupar um Bloco já ocupado, decidir depois do prazo. Where: S2, S3. Why: A4 depende disso.
- W5 Texto vindo de fora chega ao HTML, ao e-mail ou a um cabeçalho sem escape (XSS guardado na Justificativa, no nome ou na observação; quebra de linha no e-mail). Where: S2, S3, S5. Why: a Justificativa e o nome são lidos por Aprovadores.
- W6 O link do convite, a chave do Resend ou um hash de senha aparece em log, resposta, erro ou tela. Where: S4, S5. Why: A5 e A1.

## Not wanted
- N1 Qualquer pessoa sem login que mande 30 senhas erradas de um e-mail trava essa conta por até 1 h, e repete a cada hora.
  Reason: custo aceito da regra `loginFalhasPorEmail`, que existe para barrar adivinhação de senha espalhada por muitos IPs. Source: `docs/adr/0003-limites-de-abuso-e-paginacao.md` e a decisão do dono na revisão de segurança.

## Validation
- V1 Um achado nomeia o pedido (método, caminho, cookie ou não), o principal que o envia e o caminho em `src/web/app.ts` até a operação.
- V2 Achado de autorização mostra a conta, o papel e o recurso, e o controle que falta ou que confere o dado errado. Não basta o botão estar escondido: quem decide é o servidor.
- V3 Achado que depende de proxy, de variável de ambiente ou do Resend aponta o fato que falta como `needs_validation`, sem afirmar o que a infraestrutura faz.
- V4 Para reproduzir: `npm test` e `npm run typecheck`. Os testes sobem o servidor real em memória (`test/web/ajuda.ts`), com relógio fixo e e-mail capturado. Um achado de rota pode virar um teste novo ali. Nunca envie e-mail real nem use a chave do Resend.

## Surfaces
### S1 Entrada, sessão e travamento de login
- paths: `src/web/app.ts`, `src/sessoes.ts`, `src/senha.ts`, `src/limitador.ts`, `src/servidor.ts`
- reached by: P1, P2, P3
- input: cabeçalhos, cookie `sid`, e-mail e senha de `/entrar`, `Origin`, `Content-Type`, `X-Forwarded-For` (se `QUADRA_CONFIAR_PROXY=1`)
- invariants:
  - I1 Todo POST passa, nesta ordem, por rate limit por IP, checagem de `Origin` igual ao `Host`, tipo `application/x-www-form-urlencoded`, `Content-Length` até 16 KB e leitura do corpo, antes de resolver a sessão. Enforced: `src/web/app.ts` `tratar`, `origemConfere`, `lerCorpo`.
  - I2 O papel vem da sessão e da pessoa no banco, relido a cada requisição, e nunca de um campo do formulário. Enforced: `src/sessoes.ts` `papelDaSessao`, `src/pessoas.ts` `papeisDe`.
  - I3 O banco guarda só o sha256 do token de sessão, e o token vem de `randomBytes(32)`. Enforced: `src/sessoes.ts` `criarSessao`.
  - I4 O login confere o travamento antes de gastar CPU com a senha, e gasta o mesmo tempo para e-mail que não existe ou conta sem senha. Enforced: `src/web/app.ts` rota `/entrar`, `src/senha.ts` `HASH_FALSO`, `SEM_SENHA`.
  - I5 Sem `QUADRA_CONFIAR_PROXY=1`, `X-Forwarded-For` é ignorado; com ele, vale o último endereço. Enforced: `src/web/app.ts` `ipDe`.
  - I6 O cookie é `HttpOnly`, `SameSite=Lax` e `Secure` por padrão. Enforced: `src/web/app.ts` `cookieDeSessao`.
- sinks: criação de sessão, `scryptSync`, o mapa em memória do limitador

### S2 Agenda e Agendamentos do Morador
- paths: `src/agendamentos.ts`, `src/dominio/agenda.ts`, `src/dominio/tempo.ts`, `src/avisos.ts`, `src/dominio/avisos.ts`, `src/expiracao.ts`, `src/rotinas.ts`
- reached by: P2 (P3 só quando também é Morador)
- input: `dia`, `ini`, `fim`, `justificativa`, identificadores de Agendamento e de aviso na URL
- invariants:
  - I1 Quem agenda e o Apartamento vêm da sessão, e o estado vem da regra, nunca do formulário. Enforced: `src/agendamentos.ts` `agendar`.
  - I2 Um Agendamento só abre para quem mora no mesmo Apartamento, e Agendamento de outro Apartamento e identificador inexistente recebem a mesma resposta (403). Enforced: `src/agendamentos.ts` `agendamentoDoApartamento`, `src/web/app.ts` rota de detalhe.
  - I3 De outro Apartamento a agenda mostra só horário e se está pendente, sem nome, Apartamento nem identificador. Enforced: `src/agendamentos.ts` `ocupacoesVisiveis`.
  - I4 Só o Morador responsável cancela, e o estado é conferido de novo no `UPDATE` dentro da transação. Enforced: `src/agendamentos.ts` `cancelar`.
  - I5 O aviso só abre e só marca como lido para a pessoa dona dele, e o link da Portaria só abre para o responsável por um pedido pendente. Enforced: `src/avisos.ts` `abrirAviso`, `pedidoParaPortaria`.
  - I6 As listas saem 20 por página, com `LIMIT/OFFSET` na consulta, e o pedido só informa o número da página. Enforced: `src/paginacao.ts` `paginar`, `src/dominio/paginacao.ts` `paginaPedida`.
- sinks: `INSERT` e `UPDATE` em `agendamentos`, SQL das listas, HTML da agenda

### S3 Fila e decisão do Aprovador, papéis
- paths: `src/aprovacao.ts`, `src/papeis.ts`
- reached by: P3
- input: identificador do pedido, observação de recusa, identificador da pessoa alvo
- invariants:
  - I1 Aprovar, recusar e mudar papel só passam com o papel ativo `aprovador`, resolvido depois de ler o corpo. Enforced: `src/aprovacao.ts` `decidir`, `src/papeis.ts` `definirAprovador`, `src/web/app.ts` `tratar`.
  - I2 Estado, prazo e a conferência de que o pedido ainda está pendente são lidos dentro de `BEGIN IMMEDIATE`, então decidir duas vezes não duplica auditoria nem aviso. Enforced: `src/aprovacao.ts` `decidir`.
  - I3 A autoaprovação é permitida e fica marcada na auditoria. Enforced: `src/aprovacao.ts` `decidir`.
  - I4 Ninguém tira o próprio papel de Aprovador, e quem fica sem papel e sem Apartamento perde as sessões. Enforced: `src/dominio/cadastro.ts` `validarMudancaDePapel`, `src/papeis.ts` `definirAprovador`.
  - I5 Toda mudança de papel grava `auditoria_papeis`. Enforced: `src/papeis.ts` `definirAprovador`.
- sinks: `UPDATE agendamentos`, `UPDATE pessoas SET aprovador`, `DELETE FROM sessoes`

### S4 Cadastro e convite
- paths: `src/convites.ts`, `src/dominio/cadastro.ts`, `src/pessoas.ts`
- reached by: P3 (cadastro e reenvio), P1 e P4 (link público `/convite/:token`)
- input: nome, e-mail e Apartamento de quem é cadastrado, o token do link, a senha nova
- invariants:
  - I1 O token vem de `randomBytes(32)`, o banco guarda só o sha256, o link vale 7 dias e uma vez só, e um convite novo apaga o anterior da pessoa. Enforced: `src/convites.ts` `emitirConvite`, `conviteValido`, `aceitarConvite`.
  - I2 Aceitar o convite grava o uso e a senha numa transação e confere `changes`. Enforced: `src/convites.ts` `aceitarConvite`.
  - I3 Link inventado, usado e vencido recebem a mesma resposta (410). Enforced: `src/convites.ts` `pessoaDoConvite`, `src/web/app.ts` rota `/convite/`.
  - I4 Quem foi convidado fica com `senha_hash = '!'`, que nenhuma senha confere. Enforced: `src/senha.ts` `SEM_SENHA`, `conferirSenha`.
  - I5 O e-mail guardado é um endereço só, sem vírgula, ponto e vírgula, aspas nem `<>`, e nome e Apartamento têm quebras de linha compactadas. Enforced: `src/dominio/cadastro.ts` `validarCadastro`.
  - I6 Cadastro e reenvio têm limite por Aprovador (20 por hora) e por pessoa (3 por hora), e o link tem limite por IP. Enforced: `src/web/app.ts`, `src/limitador.ts` `LIMITES_PADRAO`.
- sinks: `INSERT` em `pessoas` e `convites`, `UPDATE pessoas SET senha_hash`, envio do e-mail

### S5 E-mail e telas
- paths: `src/email.ts`, `src/web/visoes.ts`, `src/web/html.ts`
- reached by: P1, P2, P3 (como leitores); P6 (resposta do envio)
- input: texto de nome, Justificativa e observação guardados no banco; resposta do Resend
- invariants:
  - I1 Todo texto que vem de fora passa por `esc()` antes de entrar no HTML. Enforced: `src/web/html.ts` `esc`.
  - I2 A chave do Resend só vai no cabeçalho `Authorization` de `https://api.resend.com/emails`, com tempo limite de 10 s, e o erro devolvido não leva corpo, destinatário nem link. Enforced: `src/email.ts` `emailPorResend`.
  - I3 Sem provedor configurado, o envio falha com mensagem clara e o link não é gravado em log nem arquivo. Enforced: `src/email.ts` `emailNaoConfigurado`, `src/convites.ts` `enviarConvite`.
  - I4 A página aplica CSP restrita, `nosniff`, `Referrer-Policy: same-origin` e `no-store`. Enforced: `src/web/app.ts` `CABECALHOS_SEGURANCA`.
- sinks: HTML das telas, corpo do e-mail, corpo JSON enviado ao Resend

### S6 Banco e configuração
- paths: `src/banco.ts`, `src/config.ts`, `src/semente.ts`
- reached by: P5
- input: variáveis de ambiente e o arquivo SQLite
- invariants:
  - I1 Toda consulta com dado de fora usa parâmetros; o SQL de `paginar` e as listas de estados só recebem texto fixo do código. Enforced: `src/paginacao.ts` `paginar`, `src/agendamentos.ts` `OCUPAM`.
  - I2 A configuração inválida derruba a subida em vez de seguir com valor errado. Enforced: `src/config.ts` `carregarConfig`.
  - I3 Não há segredo no código nem no repositório; `.env` e `dados/*.db` ficam fora do git. Enforced: `.gitignore`.
- sinks: `DatabaseSync.exec` das migrações

## Global invariants
- G1 A autorização é decidida no servidor, por papel e por dono do recurso, a cada requisição. A tela nunca é a defesa. Enforced: `src/web/app.ts` `tratar` e as funções de `src/agendamentos.ts`, `src/aprovacao.ts`, `src/papeis.ts`, `src/convites.ts`.
- G2 Recurso de outra pessoa e recurso inexistente recebem a mesma resposta, para não revelar o que existe. Enforced: `src/web/app.ts` (403 uniforme), `src/convites.ts` (410 uniforme).
- G3 Decisão, cancelamento, convite e mudança de papel leem e gravam numa transação `BEGIN IMMEDIATE`. O agendamento não usa transação: confia em o Node tratar cada requisição de forma síncrona até gravar (`node:sqlite` é síncrono). Enforced: `src/agendamentos.ts` `cancelar`, `src/aprovacao.ts` `decidir`, `src/convites.ts`, `src/papeis.ts`.
- G4 Sessão, token de convite e senha nunca aparecem em log, resposta ou erro. Enforced: `src/convites.ts` `enviarConvite`, `src/email.ts`, `src/web/app.ts` `criarApp` (handler de erro).
- G5 Os limites de abuso são em memória e por processo; o app roda num processo só. Enforced: `src/limitador.ts` `criarLimitador`. (assumed: um único processo em produção)
