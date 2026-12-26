// A entrada do app: login de verdade (e-mail e senha) e, abaixo, os perfis de demonstração.
Proto.tela('/entrar', {
  titulo: 'Entrar',
  persona: 'entrada',
  celular: true,
  render: function (ctx) {
    var u = UI.ui(ctx, 'entrar'), f = u.rascunho || {};
    var form = '<form class="entrar-form" data-acao="ag:entrar" novalidate>' +
      (u.erro ? UI.erroGeral(u.erro) : '') +
      '<div class="campo"><label for="en-email">E-mail</label><input id="en-email" name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="nome@exemplo.com" value="' + Proto.esc(f.email || '') + '"></div>' +
      '<div class="campo"><label for="en-senha">Senha</label><input id="en-senha" name="senha" type="password" autocomplete="current-password" value="' + Proto.esc(f.senha || '') + '"><span class="ajuda">Na demonstração, a senha é <b>quadra123</b>.</span></div>' +
      '<button class="btn btn-primario btn-grande btn-bloco" type="submit">Entrar</button>' +
      '<p class="entrar-nota">Só Moradores cadastrados por um Aprovador entram no app.</p></form>';
    return UI.acessoCelular(ctx, {
      titulo: 'Reserve a Quadra sem disputa',
      subtitulo: 'Veja quando ela está livre, agende em Blocos de 30 minutos e peça mais tempo para eventos.',
      conteudo: form,
      depois: UI.perfisDemo('Ou entre como', 'Atalho de demonstração, sem senha.')
    });
  }
});

Proto.acao('ag:entrar', function (ctx) {
  var u = UI.ui(ctx, 'entrar');
  u.rascunho = { email: ctx.form.email || '', senha: ctx.form.senha || '' };
  var r = Servico.entrar(ctx.estado, ctx.form.email, ctx.form.senha);
  if (!r.ok) { u.erro = r.mensagem; return; }
  u.erro = null; u.rascunho = null;
  Proto.ir(r.destino);
});
