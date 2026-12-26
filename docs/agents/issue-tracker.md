# Tracker: GitHub

As issues e as specs deste repositório moram nas issues do GitHub. Use o CLI `gh` para tudo.

## Convenções

- **Criar uma issue**: `gh issue create --title "..." --body "..."`. Use heredoc para corpo com várias linhas.
- **Ler uma issue**: `gh issue view <número> --json number,title,body,labels,comments`.
- **Listar issues**: `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` com os filtros `--label` e `--state` que fizerem sentido.
- **Pôr uma issue como sub-issue de outra**: `gh issue create --parent <mãe> ...`, ou depois `gh issue edit <mãe> --add-sub-issue <filha>` (`gh` 2.94 ou mais novo). Sem sub-issues, ponha `Parte de #<mãe>` no topo do corpo da filha.
- **Bloqueio**: use as **dependências nativas** do GitHub, que aparecem na interface. Crie a aresta com `gh issue create --blocked-by <n>,<n> ...` ou `gh issue edit <filha> --add-blocked-by <bloqueador>` (`gh` 2.94 ou mais novo). Com `gh` antigo: `gh api --method POST repos/<dono>/<repo>/issues/<filha>/dependencies/blocked_by -F issue_id=<id-do-bloqueador>`, onde o id é o **id numérico do banco** (`gh api repos/<dono>/<repo>/issues/<n> --jq .id`, e não o `#número`). Onde não houver dependências, use uma linha `Bloqueado por: #<n>, #<n>` no topo do corpo. Um ticket está livre quando todos os bloqueadores estão fechados.
- **Contar bloqueadores abertos**: `gh api repos/<dono>/<repo>/issues/<n> --jq .issue_dependencies_summary.blocked_by` (zero quer dizer que pode começar).
- **Comentar**: `gh issue comment <número> --body "..."`.
- **Pôr e tirar rótulos**: `gh issue edit <número> --add-label "..."` e `--remove-label "..."`.
- **Fechar**: comente a explicação com `gh issue comment <número> --body "..."` e depois `gh issue close <número>`.

O `gh` descobre o repositório pelo `git remote -v` quando roda dentro do clone.

Abra issues só no repositório da própria pessoa. Nunca abra issue em `anwarhermuche/dascia-kit` nem em `mattpocock/skills` (de onde vêm estas skills), a não ser que a pessoa seja dona deles. Num fork, o `gh` pode apontar para o repositório de origem: antes do primeiro `gh issue create` da sessão, confira o alvo com `gh repo view --json nameWithOwner` e confirme com a pessoa se não for dela.

## Quando uma skill diz "publique no tracker"

Crie uma issue no GitHub.

## Quando uma skill diz "busque o ticket"

Leia como em **Ler uma issue** acima.
