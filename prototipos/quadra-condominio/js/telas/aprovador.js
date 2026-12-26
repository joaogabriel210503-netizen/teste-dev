// Parte "aprovador": pendentes, decisão, moradores e papéis, registro de decisões. Prefixo de ações: ap:
(function () {
  var esc = Proto.esc;
  function agoraIso() { return Proto.agora().toISOString(); }
  function parte(ctx) { return UI.ui(ctx, 'ap'); }
  function eu(ctx) { return Regras.pessoa(ctx.estado, ctx.estado.sessao.aprovador); }
  function quando(ag) { var l = Regras.loc(ag.inicio); return Regras.diaCurto(l.dia) + ' · ' + Regras.horaDe(ag.inicio) + '–' + Regras.horaDe(ag.fim); }
  function fecharF() { return { fechar: 'ui:fechar', fecharDados: { parte: 'ap', chave: 'folha' } }; }

  function folhas(ctx) {
    var u = parte(ctx), f = u.folha, e = ctx.estado;
    if (!f) return '';
    if (f.tipo === 'conta') return Casca.folhaConta(ctx, 'ui:fechar', { parte: 'ap', chave: 'folha' });
    if (f.tipo === 'recusar') {
      var ag = Regras.agendamento(e, f.id);
      return '<form class="mo-envolve" data-acao="ap:recusar" data-id="' + esc(ag.id) + '" novalidate>' + UI.folha(Object.assign({ titulo: 'Recusar pedido', alta: true,
        corpo: '<div><p>' + esc(Regras.pessoa(e, ag.moradorId).nome) + ' vai ver esta observação. Explique o motivo.</p>' + (u.erro ? UI.erroGeral(u.erro) : '') +
          '<div class="campo"><label for="ap-obs">Observação para o Morador</label><textarea id="ap-obs" name="obs" rows="5" placeholder="Ex.: Nesse dia a Quadra estará em manutenção.">' + esc(u.rascunhoObs || '') + '</textarea></div></div>',
        rodape: '<button type="submit" class="btn btn-perigo-cheio btn-grande btn-bloco">Recusar pedido</button>' }, fecharF())) + '</form>';
    }
    if (f.tipo === 'cadastro') {
      var r = u.rascunho || {};
      return '<form class="mo-envolve" data-acao="ap:cadastrar" novalidate>' + UI.folha(Object.assign({ titulo: 'Cadastrar Morador', alta: true,
        corpo: '<div>' + (u.erro ? UI.erroGeral(u.erro) : '') +
          '<div class="campo"><label for="ap-nome">Nome completo</label><input id="ap-nome" name="nome" type="text" autocomplete="off" value="' + esc(r.nome || '') + '"></div>' +
          '<div class="campo"><label for="ap-email">E-mail</label><input id="ap-email" name="email" type="email" inputmode="email" autocapitalize="off" autocorrect="off" spellcheck="false" value="' + esc(r.email || '') + '"></div>' +
          '<div class="campo"><label for="ap-apto">Apartamento</label><input id="ap-apto" name="apartamento" type="text" inputmode="numeric" placeholder="Ex.: 304" value="' + esc(r.apartamento || '') + '"><span class="ajuda">Só quem mora no Condomínio entra no app.</span></div></div>',
        rodape: '<button type="submit" class="btn btn-primario btn-grande btn-bloco">' + UI.icone('mais', 18) + 'Cadastrar Morador</button>' }, fecharF())) + '</form>';
    }
    if (f.tipo === 'pessoa') {
      var p = Regras.pessoa(e, f.id), eleMesmo = p.id === e.sessao.aprovador;
      return UI.folha(Object.assign({ titulo: p.nome,
        corpo: '<div class="conta-cab">' + UI.avatar(p.nome, 48) + '<div><strong>' + (p.aprovador ? esc(p.cargo || 'Aprovador') : 'Morador') + '</strong><small>' + (p.apartamento ? 'Apto ' + esc(p.apartamento) : 'Não mora no Condomínio') + '</small><small>' + esc(p.email) + '</small></div></div>' +
          (u.erro ? UI.erroGeral(u.erro) : '') + '<p class="ap-nota">' + (p.aprovador ? 'Aprovador decide pedidos acima de três horas, cadastra Moradores e dá ou tira o papel de outras pessoas.' : 'Dar o papel de Aprovador passa esta pessoa a decidir pedidos. Aprovadores não agendam a Quadra.') + '</p>',
        rodape: p.aprovador ? '<button type="button" class="btn btn-perigo btn-grande btn-bloco" data-acao="ap:papel" data-id="' + p.id + '" data-valor="nao"' + (eleMesmo ? ' disabled' : '') + '>Tirar o papel de Aprovador</button>' + (eleMesmo ? '<p class="ap-nota">Você não pode tirar o próprio papel. Peça a outro Aprovador.</p>' : '')
          : '<button type="button" class="btn btn-primario btn-grande btn-bloco" data-acao="ap:papel" data-id="' + p.id + '" data-valor="sim">' + UI.icone('chave', 18) + 'Dar o papel de Aprovador</button>' }, fecharF()));
    }
    return '';
  }
  Proto.acao('ap:conta', function (ctx) { parte(ctx).folha = { tipo: 'conta' }; });

  // ---------- Pendentes ----------
  Proto.tela('/aprovador/pendentes', {
    titulo: 'Pedidos pendentes', persona: 'aprovador', celular: true,
    render: function (ctx) {
      var e = ctx.estado, agora = agoraIso(), lista = Regras.pendentes(e);
      var cartoes = lista.map(function (ag) {
        var p = Regras.pessoa(e, ag.moradorId), min = (new Date(ag.prazo) - new Date(agora)) / 60000, urgente = min < 24 * 60;
        return '<a class="ap-pedido' + (urgente ? ' urgente' : '') + '" href="#/aprovador/pedidos/' + ag.id + '">' +
          '<header><strong>' + esc(quando(ag)) + '</strong><span class="ap-dur num">' + Regras.duracaoTexto(Regras.duracaoMin(ag)) + '</span></header>' +
          '<p class="ap-quem">' + esc(p.nome) + ' · Apto ' + esc(ag.apartamento) + '</p><p class="ap-just">' + esc(ag.justificativa) + '</p>' +
          '<footer>' + UI.selo('Decidir até ' + Regras.dataHoraCurta(ag.prazo), urgente ? 'alerta' : 'cinza', 'relogio') + '<small>' + esc(Regras.faltaTexto(agora, ag.prazo)) + '</small></footer></a>';
      }).join('');
      var corpo = lista.length ? '<div class="ap-lista">' + cartoes + '</div>' : UI.vazio('Nenhum pedido pendente', 'Quando um Morador pedir a Quadra por mais de três horas, o pedido aparece aqui, do prazo mais curto para o mais longo.');
      var sim = '<div class="proto-controles"><strong>Simular permissões.</strong> <button type="button" class="btn btn-pequeno" data-acao="ap:sim-agendar">Aprovador tenta agendar a Quadra</button> <button type="button" class="btn btn-pequeno" data-acao="ap:sim-cadastrar">Morador tenta cadastrar alguém</button></div>';
      return UI.appCelular(ctx, {
        titulo: 'Pendentes', tituloGrande: true, subtitulo: lista.length ? UI.plural(lista.length, 'pedido espera', 'pedidos esperam') + ' decisão, ordenados pelo prazo' : 'Nada esperando decisão',
        acoes: Casca.botaoConta('ap:conta'), conteudo: corpo + sim + folhas(ctx), abas: Casca.abas(ctx, 'pendentes')
      });
    }
  });
  Proto.acao('ap:sim-agendar', function (ctx) { var r = Servico.agendar(ctx.estado, ctx.estado.sessao.aprovador, { dia: '2027-01-12', ini: '18:00', fim: '19:00' }); Proto.toast(r.ok ? 'Agendou (não deveria!)' : '<b>Bloqueado no servidor:</b> ' + esc(r.mensagem), r.ok ? 'erro' : 'info'); });
  Proto.acao('ap:sim-cadastrar', function (ctx) { var r = Servico.cadastrarMorador(ctx.estado, ctx.estado.sessao.morador, { nome: 'Pessoa Teste', email: 'teste@exemplo.com', apartamento: '999' }); Proto.toast(r.ok ? 'Cadastrou (não deveria!)' : '<b>Bloqueado no servidor:</b> ' + esc(r.mensagem), r.ok ? 'erro' : 'info'); });

  // ---------- Decidir ----------
  Proto.tela('/aprovador/pedidos/:id', {
    titulo: 'Pedido', persona: 'aprovador', celular: true,
    render: function (ctx) {
      var e = ctx.estado, u = parte(ctx), agora = agoraIso(), ag = Regras.agendamento(e, ctx.params.id);
      if (!ag || ag.justificativa === undefined) return UI.appCelular(ctx, { titulo: 'Pedido', voltar: '/aprovador/pendentes', voltarRotulo: 'Pendentes', conteudo: UI.vazio('Pedido não encontrado', 'Só Agendamentos acima de três horas passam por Aprovação.', '<a class="btn" href="#/aprovador/pendentes">Ver pendentes</a>') });
      var p = Regras.pessoa(e, ag.moradorId), rot = Regras.rotuloEstado(ag, agora), pend = ag.estado === 'pendente', l = Regras.loc(ag.inicio);
      var topo = '<section class="mo-ficha"><div class="mo-ficha-topo">' + UI.selo(rot.texto, rot.tom, rot.icone) + '<small>' + esc(ag.id) + '</small></div><h2 class="mo-quando">' + esc(Regras.diaExtenso(l.dia)) + '</h2><p class="mo-horas num">' + Regras.horaDe(ag.inicio) + ' – ' + Regras.horaDe(ag.fim) + ' <span>' + Regras.duracaoTexto(Regras.duracaoMin(ag)) + '</span></p>' +
        '<dl class="mo-dl"><div><dt>Morador</dt><dd>' + esc(p.nome) + '</dd></div><div><dt>Apartamento</dt><dd>' + esc(ag.apartamento) + '</dd></div></dl></section>';
      var corpo = '<section class="cartao mo-card"><h3>Justificativa</h3><p>' + esc(ag.justificativa) + '</p></section>';
      if (pend) corpo += '<section class="cartao mo-card mo-prazo"><h3>' + UI.icone('relogio', 18) + 'Prazo de Aprovação</h3><p class="mo-prazo-data num">' + esc(Regras.dataHoraCurta(ag.prazo)) + ' <span>' + esc(Regras.faltaTexto(agora, ag.prazo)) + '</span></p><p>Sem decisão até esse momento, o pedido é negado e os Blocos voltam a ficar livres.' + (ag.prazoAjuste ? ' Prazo ajustado ao Expediente (' + esc(ag.prazoAjuste) + ').' : '') + '</p></section>';
      if (ag.decisao) corpo += '<section class="cartao mo-card"><h3>' + (ag.estado === 'recusado' ? 'Recusado' : 'Aprovado') + ' por ' + esc(Regras.pessoa(e, ag.decisao.por).nome) + '</h3><p class="mo-pequeno">' + esc(UI.dataHora(ag.decisao.em)) + '</p>' + (ag.decisao.obs ? '<blockquote class="mo-citacao">' + esc(ag.decisao.obs) + '</blockquote>' : '') + '</section>';
      if (ag.estado === 'expirado') corpo += '<section class="cartao mo-card"><h3>Expirou sem decisão</h3><p>O Prazo de Aprovação passou em ' + esc(Regras.dataHoraCurta(ag.prazo)) + ' e o pedido foi tratado como negado.</p></section>';
      if (ag.estado === 'cancelado') corpo += '<section class="cartao mo-card"><h3>Cancelado pelo Morador</h3><p>' + esc(UI.dataHora(ag.cancelamento.em)) + '.</p></section>';
      var rodape = pend ? '<button type="button" class="btn btn-primario btn-grande" data-acao="ap:aprovar" data-id="' + esc(ag.id) + '">' + UI.icone('check', 18) + 'Aprovar pedido</button><button type="button" class="btn btn-grande" data-acao="ap:recusar-abrir" data-id="' + esc(ag.id) + '">Recusar com observação</button>' : '';
      return UI.appCelular(ctx, { titulo: 'Pedido', voltar: '/aprovador/pendentes', voltarRotulo: 'Pendentes', conteudo: (u.erroGeral ? UI.erroGeral(u.erroGeral) : '') + topo + corpo + folhas(ctx), rodape: rodape });
    }
  });
  Proto.acao('ap:aprovar', function (ctx) {
    var u = parte(ctx), r = Servico.aprovar(ctx.estado, ctx.estado.sessao.aprovador, ctx.dados.id);
    if (!r.ok) { u.erroGeral = r.mensagem; return; }
    u.erroGeral = null;
    Proto.toast('Pedido aprovado. ' + esc(UI.primeiroNome(Regras.pessoa(ctx.estado, r.agendamento.moradorId).nome)) + ' foi avisado(a) no app.', 'ok');
  });
  Proto.acao('ap:recusar-abrir', function (ctx) { var u = parte(ctx); u.folha = { tipo: 'recusar', id: ctx.dados.id }; u.erro = null; u.rascunhoObs = ''; });
  Proto.acao('ap:recusar', function (ctx) {
    var u = parte(ctx), r = Servico.recusar(ctx.estado, ctx.estado.sessao.aprovador, ctx.dados.id, ctx.form.obs);
    u.rascunhoObs = ctx.form.obs || '';
    if (!r.ok) { if (r.erro === 'sem-observacao') { u.erro = r.mensagem; } else { u.folha = null; u.erroGeral = r.mensagem; } return; }
    u.folha = null; u.erro = null; u.erroGeral = null; u.rascunhoObs = '';
    Proto.toast('Pedido recusado. O Morador vê a sua observação.', 'ok');
  });

  // ---------- Moradores ----------
  Proto.tela('/aprovador/moradores', {
    titulo: 'Moradores', persona: 'aprovador', celular: true,
    render: function (ctx) {
      var e = ctx.estado, u = parte(ctx);
      function linha(p) { return { titulo: p.nome, texto: p.aprovador ? (p.cargo || 'Aprovador') + (p.apartamento ? ' · Apto ' + p.apartamento : '') : 'Apto ' + p.apartamento, acao: 'ap:pessoa', dados: { id: p.id }, esquerda: UI.avatar(p.nome, 36), direita: p.aprovador ? UI.selo('Aprovador', 'apoio', 'chave') : '' }; }
      var aprov = e.pessoas.filter(function (p) { return p.aprovador; }), mor = e.pessoas.filter(function (p) { return !p.aprovador; }).sort(function (a, b) { return String(a.apartamento).localeCompare(String(b.apartamento), 'pt-BR', { numeric: true }) || a.nome.localeCompare(b.nome); });
      return UI.appCelular(ctx, {
        titulo: 'Moradores', tituloGrande: true, subtitulo: UI.plural(mor.length, 'Morador cadastrado', 'Moradores cadastrados') + ' e ' + UI.plural(aprov.length, 'Aprovador', 'Aprovadores'),
        acoes: Casca.botaoConta('ap:conta'),
        conteudo: UI.listaCel(aprov.map(linha), 'Aprovadores') + UI.listaCel(mor.map(linha), 'Moradores') + folhas(ctx),
        rodape: '<button type="button" class="btn btn-primario btn-grande" data-acao="ap:cadastro-abrir">' + UI.icone('mais', 18) + 'Cadastrar Morador</button>',
        abas: Casca.abas(ctx, 'moradores')
      });
    }
  });
  Proto.acao('ap:pessoa', function (ctx) { var u = parte(ctx); u.folha = { tipo: 'pessoa', id: ctx.dados.id }; u.erro = null; });
  Proto.acao('ap:cadastro-abrir', function (ctx) { var u = parte(ctx); u.folha = { tipo: 'cadastro' }; u.erro = null; u.rascunho = {}; });
  Proto.acao('ap:cadastrar', function (ctx) {
    var u = parte(ctx), r = Servico.cadastrarMorador(ctx.estado, ctx.estado.sessao.aprovador, ctx.form);
    u.rascunho = ctx.form;
    if (!r.ok) { u.erro = r.mensagem; return; }
    u.folha = null; u.erro = null; u.rascunho = {};
    Proto.toast('<b>' + esc(r.pessoa.nome) + '</b> cadastrado(a) no Apto ' + esc(r.pessoa.apartamento) + '. Entra com o e-mail e a senha de demonstração.', 'ok');
  });
  Proto.acao('ap:papel', function (ctx) {
    var u = parte(ctx), dar = ctx.dados.valor === 'sim', r = Servico.definirAprovador(ctx.estado, ctx.estado.sessao.aprovador, ctx.dados.id, dar);
    if (!r.ok) { u.erro = r.mensagem; return; }
    u.folha = null; u.erro = null;
    Proto.toast(dar ? esc(r.pessoa.nome) + ' agora é Aprovador.' : 'Papel de Aprovador retirado de ' + esc(r.pessoa.nome) + '.', 'ok');
  });

  // ---------- Decisões ----------
  Proto.tela('/aprovador/decisoes', {
    titulo: 'Decisões', persona: 'aprovador', celular: true,
    render: function (ctx) {
      var e = ctx.estado, tipos = { aprovacao: 'aprovou', recusa: 'recusou', cancelamento: 'cancelou' };
      var itens = e.auditoria.slice().sort(function (a, b) { return new Date(b.em) - new Date(a.em); }).map(function (a) {
        var ag = Regras.agendamento(e, a.agendamentoId), por = Regras.pessoa(e, a.por), mor = ag ? Regras.pessoa(e, ag.moradorId) : null;
        var tom = a.tipo === 'aprovacao' ? 'verde' : a.tipo === 'recusa' ? 'perigo' : 'cinza';
        var conteudo = '<header>' + UI.selo(a.tipo === 'aprovacao' ? 'Aprovado' : a.tipo === 'recusa' ? 'Recusado' : 'Cancelado', tom) + '<small>' + esc(UI.dataHora(a.em)) + '</small></header>' +
          '<p><strong>' + esc(por.nome) + '</strong> ' + tipos[a.tipo] + ' ' + (ag ? esc(quando(ag)) : esc(a.agendamentoId)) + (mor ? ' · ' + esc(UI.primeiroNome(mor.nome)) + ', Apto ' + esc(ag.apartamento) : '') + '</p>' + (a.obs ? '<blockquote class="mo-citacao">' + esc(a.obs) + '</blockquote>' : '');
        return a.tipo === 'cancelamento' ? '<article class="ap-registro">' + conteudo + '</article>' : '<a class="ap-registro" href="#/aprovador/pedidos/' + a.agendamentoId + '">' + conteudo + '</a>';
      }).join('');
      return UI.appCelular(ctx, {
        titulo: 'Decisões', tituloGrande: true, subtitulo: 'Quem decidiu ou cancelou, quando e com qual observação.',
        acoes: Casca.botaoConta('ap:conta'),
        conteudo: itens ? '<div class="ap-registros">' + itens + '</div>' : UI.vazio('Nenhuma decisão ainda', 'Aprovações, recusas e Cancelamentos ficam registrados aqui.'),
        abas: Casca.abas(ctx, 'decisoes')
      }).replace('</main>', folhas(ctx) + '</main>');
    }
  });
})();
