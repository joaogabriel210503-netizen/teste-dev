# Documentação do domínio

Como as skills devem usar a documentação de domínio deste repositório ao explorar o código.

## Antes de explorar, leia

- **`CONTEXT.md`** na raiz, ou
- **`CONTEXT-MAP.md`** na raiz, se existir: ele aponta um `CONTEXT.md` por contexto. Leia os que tocam o assunto.
- **`docs/adr/`**: leia os ADRs da área em que você vai mexer. Em repositórios com vários contextos, veja também `src/<contexto>/docs/adr/`.

Se algum desses arquivos não existir, **siga em silêncio**. Não aponte a falta nem sugira criar antes da hora. A skill `domain-modeling` (que a `grill-with-docs` usa) cria esses arquivos quando um termo ou uma decisão é resolvida de verdade.

## Estrutura

Repositório com um contexto (a maioria):

```
/
├── CONTEXT.md
├── docs/adr/
│   ├── 0001-pedidos-com-event-sourcing.md
│   └── 0002-postgres-no-modelo-de-escrita.md
└── src/
```

Repositório com vários contextos (tem `CONTEXT-MAP.md` na raiz):

```
/
├── CONTEXT-MAP.md
├── docs/adr/                          ← decisões do sistema inteiro
└── src/
    ├── pedidos/
    │   ├── CONTEXT.md
    │   └── docs/adr/                  ← decisões só deste contexto
    └── cobranca/
        ├── CONTEXT.md
        └── docs/adr/
```

## Use o vocabulário do glossário

Quando o que você escreve nomeia um conceito do domínio (título de issue, proposta de refatoração, hipótese, nome de teste), use o termo como o `CONTEXT.md` define. Não troque por sinônimos que o glossário manda evitar.

Se o conceito de que você precisa ainda não está no glossário, isso é um sinal: ou você está inventando uma linguagem que o projeto não usa (repense), ou existe uma lacuna real (anote para a `domain-modeling`).

## Aponte conflito com ADR

Se o que você escreve contradiz um ADR que já existe, diga isso com todas as letras em vez de passar por cima:

> _Contradiz o ADR-0007 (pedidos com event sourcing), mas vale reabrir porque…_
