// A casca do app: logo, perfis da entrada e as abas de cada persona (compartilhadas por todas as telas).
UI.configurar({
  produto: 'Jogo Marcado',
  tag: '',
  logo: 'assets/logo.svg',
  logoClaro: 'assets/logo-claro.svg',
  marcaMini: 'assets/simbolo.svg',
  frase: 'A Quadra do condomínio, <strong>sem horário duplicado e sem disputa.</strong>',
  relogio: [30, 60, 1440, 10080],
  perfis: {
    morador: { nome: 'Marina Duarte', papel: 'Moradora · Apto 304', descricao: 'agenda a Quadra e acompanha os pedidos' },
    aprovador: { nome: 'Helena Cardoso', papel: 'Aprovadora · Síndica', descricao: 'decide pedidos e cadastra Moradores' }
  },
  usuario: function (ctx) { return Casca.usuario(ctx); },
  menu: function () { return []; }
});

var Casca = {
  // quem está usando o app em cada persona
  quem: function (ctx) {
    var p = UI.prefixo(ctx), e = ctx.estado;
    if (p === 'morador') return Regras.pessoa(e, e.sessao.morador);
    if (p === 'aprovador') return Regras.pessoa(e, e.sessao.aprovador);
    return null;
  },
  usuario: function (ctx) {
    var q = Casca.quem(ctx);
    return q ? { nome: q.nome, papel: q.aprovador ? q.cargo || 'Aprovador' : 'Apto ' + q.apartamento } : null;
  },
  abas: function (ctx, ativo) {
    var e = ctx.estado, p = UI.prefixo(ctx);
    if (p === 'aprovador') {
      return [
        { rotulo: 'Pendentes', icone: 'relogio', href: '/aprovador/pendentes', ativo: ativo === 'pendentes', n: Regras.pendentes(e).length },
        { rotulo: 'Moradores', icone: 'pessoas', href: '/aprovador/moradores', ativo: ativo === 'moradores' },
        { rotulo: 'Decisões', icone: 'historico', href: '/aprovador/decisoes', ativo: ativo === 'decisoes' }
      ];
    }
    return [
      { rotulo: 'Agenda', icone: 'calendario', href: '/morador/agenda', ativo: ativo === 'agenda' },
      { rotulo: 'Agendamentos', icone: 'tarefas', href: '/morador/meus', ativo: ativo === 'meus' },
      { rotulo: 'Avisos', icone: 'sino', href: '/morador/avisos', ativo: ativo === 'avisos', n: Regras.avisosNaoLidos(e, e.sessao.morador) }
    ];
  },
  // botão de conta no topo
  botaoConta: function (acao) {
    return '<button type="button" class="btn-icone" data-acao="' + acao + '" aria-label="Minha conta">' + UI.icone('usuario', 22) + '</button>';
  },
  folhaConta: function (ctx, acaoFechar, dados) {
    var q = Casca.quem(ctx);
    return UI.folha({
      titulo: 'Minha conta', fechar: acaoFechar, fecharDados: dados,
      corpo: '<div class="conta-cab">' + UI.avatar(q.nome, 48) + '<div><strong>' + Proto.esc(q.nome) + '</strong><small>' +
        (q.aprovador ? Proto.esc(q.cargo || 'Aprovador') + ' · Aprovador' : 'Morador · Apto ' + Proto.esc(q.apartamento)) + '</small><small>' + Proto.esc(q.email) + '</small></div></div>',
      rodape: '<button type="button" class="btn btn-grande btn-bloco" data-acao="ui:sair">' + UI.icone('sair', 18) + 'Sair do app</button>'
    });
  },
  // seletor de dia em faixa horizontal
  mensagemErro: function (r) { return r && r.mensagem ? r.mensagem : ''; }
};
