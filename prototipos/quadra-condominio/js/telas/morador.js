// Parte "morador": agenda, agendar, meus agendamentos, detalhe e avisos. Prefixo de ações: mo:
(function () {
  var esc = Proto.esc;
  function agoraIso() { return Proto.agora().toISOString(); }
  function eu(ctx) { return Regras.pessoa(ctx.estado, ctx.estado.sessao.morador); }
  function parte(ctx) { return UI.ui(ctx, 'mo'); }
  function seloEstado(ag) { var r = Regras.rotuloEstado(ag, agoraIso()); return UI.selo(r.texto, r.tom, r.icone); }
  function quando(ag) { var l = Regras.loc(ag.inicio); return Regras.diaCurto(l.dia) + ' · ' + Regras.horaDe(ag.inicio) + '–' + Regras.horaDe(ag.fim); }

  // Folhas compartilhadas pelas telas do Morador (conta e Portaria)
  function folhas(ctx) {
    var u = parte(ctx), f = u.folha;
    if (!f) return '';
    var fechar = { acao: 'ui:fechar', dados: { parte: 'mo', chave: 'folha' } };
    if (f.tipo === 'conta') return Casca.folhaConta(ctx, 'ui:fechar', { parte: 'mo', chave: 'folha' });
    if (f.tipo === 'portaria') {
      var ag = Regras.agendamento(ctx.estado, f.id), l = Regras.linkPortaria(ctx.estado, ag);
      return UI.folha({
        titulo: 'Falar com a Portaria', fechar: 'ui:fechar', fecharDados: { parte: 'mo', chave: 'folha' },
        corpo: '<p>A Portaria não decide pedidos, mas pode avisar a administração. Esta mensagem vai para o WhatsApp dela:</p>' +
          '<blockquote class="mo-citacao">' + esc(l.texto) + '</blockquote>' +
          '<p class="mo-link-wa"><small>' + UI.icone('whatsapp', 14) + ' Portaria · ' + esc(Regras.telPortaria(ctx.estado.config.portaria)) + '</small></p>',
        rodape: '<button type="button" class="btn btn-primario btn-grande btn-bloco" data-acao="mo:portaria-abrir" data-id="' + esc(ag.id) + '">' + UI.icone('whatsapp', 18) + 'Abrir WhatsApp</button>'
      });
    }
    return '';
  }
  Proto.acao('mo:conta', function (ctx) { parte(ctx).folha = { tipo: 'conta' }; });
  Proto.acao('mo:portaria', function (ctx) { parte(ctx).folha = { tipo: 'portaria', id: ctx.dados.id }; });
  Proto.acao('mo:portaria-abrir', function (ctx) {
    var r = Servico.chamarPortaria(ctx.estado, ctx.estado.sessao.morador, ctx.dados.id);
    parte(ctx).folha = null;
    if (!r.ok) { Proto.toast(esc(r.mensagem), 'erro'); return; }
    Proto.toast('Abriria o WhatsApp da Portaria com a mensagem pronta (simulado).', 'info');
  });

  // ---------- Agenda ----------
  Proto.tela('/morador/agenda', {
    titulo: 'Agenda da Quadra', persona: 'morador', celular: true,
    render: function (ctx) {
      var e = ctx.estado, cfg = e.config, agora = agoraIso(), u = parte(ctx);
      var dias = Regras.diasDaJanela(agora, cfg), hoje = dias[0];
      var dia = u.dia && dias.indexOf(u.dia) >= 0 ? u.dia : hoje;
      var pag = Math.floor(dias.indexOf(dia) / 7), ini = pag * 7, semana = dias.slice(ini, ini + 7), ultimaPag = Math.floor((dias.length - 1) / 7);
      var chips = semana.map(function (d) {
        var p = d.split('-'), ocupados = e.agendamentos.filter(function (a) { return Regras.ocupa(a) && Regras.loc(a.inicio).dia === d; }).length;
        return '<button type="button" class="mo-dia' + (d === dia ? ' ativo' : '') + '" data-acao="mo:dia" data-dia="' + d + '" aria-pressed="' + (d === dia) + '" aria-label="' + esc(Regras.diaExtenso(d)) + (ocupados ? ', ' + UI.plural(ocupados, 'Agendamento', 'Agendamentos') : ', livre') + '">' +
          '<small>' + Regras.diaCurto(d).split(' ')[0] + '</small><b class="num">' + (+p[2]) + '</b><i class="' + (ocupados ? 'tem' : '') + '" aria-hidden="true"></i></button>';
      }).join('');
      var nav = '<div class="mo-semana"><button type="button" class="btn-icone" data-acao="mo:semana" data-delta="-1" aria-label="Semana anterior"' + (pag === 0 ? ' disabled' : '') + '>' + UI.icone('voltar', 22) + '</button>' +
        '<span>' + Regras.diaMes(semana[0]) + ' a ' + Regras.diaMes(semana[semana.length - 1]) + '</span>' +
        '<button type="button" class="btn-icone" data-acao="mo:semana" data-delta="1" aria-label="Próxima semana"' + (pag === ultimaPag ? ' disabled' : '') + '>' + UI.icone('avancar', 22) + '</button></div>';
      var blocos = Regras.blocosDoDia(e, dia, agora, e.sessao.morador);
      var livres = blocos.filter(function (b) { return b.situacao === 'livre'; }).length;
      var linhas = blocos.map(function (b) {
        var h = Regras.hhmm(b.min), ag = b.ag;
        if (b.situacao === 'livre') return '<li><a class="mo-bloco mo-livre" href="#/morador/agendar?dia=' + dia + '&ini=' + h + '"><span class="mo-hora num">' + h + '</span><span class="mo-txt">Livre</span>' + UI.icone('mais', 18) + '</a></li>';
        if (b.situacao === 'passou') return '<li><div class="mo-bloco mo-passou"><span class="mo-hora num">' + h + '</span><span class="mo-txt">Encerrado</span></div></li>';
        var pend = b.situacao === 'pendente', quem = b.meu ? 'Seu Agendamento' : b.doApto ? 'Seu Apartamento · ' + UI.primeiroNome(Regras.pessoa(e, ag.moradorId).nome) : (pend ? 'Pendente de Aprovação' : 'Ocupado');
        var det = b.primeiro ? Regras.horaDe(ag.inicio) + '–' + Regras.horaDe(ag.fim) : 'continua';
        var cont = (b.meu || b.doApto) ? '<a class="mo-bloco mo-oc ' + (pend ? 'mo-pend' : 'mo-conf') + (b.meu ? ' mo-meu' : '') + '" href="#/morador/agendamentos/' + ag.id + '">' : '<div class="mo-bloco mo-oc ' + (pend ? 'mo-pend' : 'mo-conf') + '">';
        var fecha = (b.meu || b.doApto) ? '</a>' : '</div>';
        return '<li>' + cont + '<span class="mo-hora num">' + h + '</span><span class="mo-txt">' + (b.primeiro ? '<strong>' + esc(quem) + '</strong> <small>' + det + '</small>' : '<small>' + esc(quem) + ' · ' + det + '</small>') + '</span>' +
          (b.primeiro ? UI.icone(pend ? 'relogio' : 'cadeado', 17) : '') + fecha + '</li>';
      }).join('');
      var cabDia = '<div class="mo-dia-cab"><h2>' + esc(Regras.diaExtenso(dia)) + (dia === hoje ? ' <span class="selo selo-apoio">Hoje</span>' : '') + '</h2><p>' + (livres ? UI.plural(livres, 'Bloco livre', 'Blocos livres') + ' de 30 minutos' : 'Nenhum Bloco livre neste dia') + '</p></div>';
      var legenda = '<ul class="mo-legenda" aria-label="Legenda"><li><i class="mo-l mo-l-livre"></i>Livre</li><li><i class="mo-l mo-l-conf"></i>Confirmado</li><li><i class="mo-l mo-l-pend"></i>Pendente de Aprovação</li></ul>';
      var vazio = !livres ? UI.alerta('info', 'Este dia está <strong>lotado</strong>. Tente outro dia da semana acima.') : '';
      return UI.appCelular(ctx, {
        titulo: 'Agenda', tituloGrande: true, subtitulo: 'Quadra de futsal · aberta das ' + Regras.hhmm(cfg.abre).replace(':00', 'h') + ' às ' + Regras.hhmm(cfg.fecha).replace(':00', 'h'),
        acoes: Casca.botaoConta('mo:conta'),
        conteudo: '<section class="mo-semana-bloco">' + nav + '<div class="mo-dias">' + chips + '</div></section>' + cabDia + vazio + legenda +
          '<p class="mo-fechada">Fechada até ' + Regras.hhmm(cfg.abre).replace(':00', 'h') + '</p><ul class="mo-blocos">' + linhas + '</ul><p class="mo-fechada">Fechada a partir das ' + Regras.hhmm(cfg.fecha).replace(':00', 'h') + '</p>' + folhas(ctx),
        rodape: '<a class="btn btn-primario btn-grande" href="#/morador/agendar?dia=' + dia + '">' + UI.icone('mais', 18) + 'Agendar a Quadra</a>',
        abas: Casca.abas(ctx, 'agenda')
      });
    }
  });
  Proto.acao('mo:dia', function (ctx) { parte(ctx).dia = ctx.dados.dia; });
  Proto.acao('mo:semana', function (ctx) {
    var dias = Regras.diasDaJanela(agoraIso(), ctx.estado.config), u = parte(ctx), atual = u.dia && dias.indexOf(u.dia) >= 0 ? u.dia : dias[0];
    var pag = Math.floor(dias.indexOf(atual) / 7) + Number(ctx.dados.delta), alvo = Math.max(0, Math.min(pag * 7, dias.length - 1));
    u.dia = dias[alvo];
  });

  // ---------- Agendar ----------
  Proto.tela('/morador/agendar', {
    titulo: 'Agendar a Quadra', persona: 'morador', celular: true,
    render: function (ctx) {
      var e = ctx.estado, cfg = e.config, agora = agoraIso(), u = parte(ctx), q = ctx.query || {};
      if (u.origem !== ctx.caminho) {
        var ini = q.ini || '', mf = Regras.minDe(ini);
        u.origem = ctx.caminho; u.erro = null;
        u.rascunho = { dia: q.dia || Regras.loc(agora).dia, ini: ini, fim: q.fim || (mf !== null ? Regras.hhmm(Math.min(mf + 60, cfg.fecha)) : ''), justificativa: q.just || '' };
      }
      var f = u.rascunho, pes = eu(ctx);
      var mi = Regras.minDe(f.ini), mf2 = Regras.minDe(f.fim), dur = (mi !== null && mf2 !== null && mf2 > mi) ? mf2 - mi : 0, longo = dur > cfg.limiteMin;
      var resumo = '';
      if (dur) {
        if (longo) {
          var pz = f.dia ? Regras.prazoAprovacao(cfg, Regras.mk(f.dia, mi)) : null;
          resumo = '<div class="mo-resumo mo-resumo-longo">' + UI.icone('relogio', 20) + '<div><strong>' + Regras.duracaoTexto(dur) + ': acima do Limite de ' + Regras.duracaoTexto(cfg.limiteMin) + '</strong>' +
            '<p>Vira um pedido pendente: os Blocos ficam reservados para você desde o envio e um Aprovador decide.' + (pz ? ' Prazo de Aprovação: <b>' + esc(Regras.dataHoraCurta(pz.prazo)) + '</b>' + (pz.ajustado ? ' (ajustado ao Expediente da administração)' : '') + '.' : '') + '</p></div></div>';
        } else resumo = '<div class="mo-resumo">' + UI.icone('check', 20) + '<div><strong>' + Regras.duracaoTexto(dur) + ': confirma na hora</strong><p>Até ' + Regras.duracaoTexto(cfg.limiteMin) + ' não precisa de Aprovação.</p></div></div>';
      }
      var just = longo ? '<div class="campo"><label for="mo-just">Justificativa</label><textarea id="mo-just" name="justificativa" rows="4" data-ao-mudar="mo:rascunho" placeholder="Ex.: aniversário de 10 anos, com 18 crianças">' + esc(f.justificativa || '') + '</textarea><span class="ajuda">Obrigatória acima de ' + Regras.duracaoTexto(cfg.limiteMin) + '. O Aprovador lê antes de decidir.</span></div>' : '<input type="hidden" name="justificativa" value="' + esc(f.justificativa || '') + '">';
      var form = '<div class="mo-form">' + (u.erro ? UI.erroGeral(u.erro) : '') +
        '<div class="campo"><label for="mo-dia">Dia</label><input id="mo-dia" name="dia" type="date" value="' + esc(f.dia) + '" data-ao-mudar="mo:rascunho"></div>' +
        '<div class="mo-par"><div class="campo"><label for="mo-ini">Início</label><input id="mo-ini" name="ini" type="time" value="' + esc(f.ini) + '" data-ao-mudar="mo:rascunho"></div>' +
        '<div class="campo"><label for="mo-fim">Fim</label><input id="mo-fim" name="fim" type="time" value="' + esc(f.fim) + '" data-ao-mudar="mo:rascunho"></div></div>' +
        '<p class="mo-dica">Blocos de 30 minutos (18:00, 18:30…), das ' + Regras.hhmm(cfg.abre) + ' às ' + Regras.hhmm(cfg.fecha) + ', até ' + cfg.janelaDias + ' dias à frente.</p>' +
        resumo + just + '</div>';
      var tela = UI.appCelular(ctx, {
        titulo: 'Agendar a Quadra', voltar: '/morador/agenda', voltarRotulo: 'Agenda',
        subtitulo: 'Apto ' + esc(pes.apartamento) + ' · um Agendamento por dia, somando todos os Moradores do Apartamento.',
        conteudo: form,
        rodape: '<button type="submit" class="btn btn-primario btn-grande">' + UI.icone(longo ? 'relogio' : 'check', 18) + (longo ? 'Enviar pedido para Aprovação' : 'Confirmar Agendamento') + '</button>'
      });
      return '<form class="mo-envolve" data-acao="mo:agendar" novalidate>' + tela + '</form>';
    }
  });
  Proto.acao('mo:rascunho', function (ctx) { var u = parte(ctx); u.rascunho = Object.assign({}, u.rascunho, ctx.form); u.erro = null; });
  Proto.acao('mo:agendar', function (ctx) {
    var u = parte(ctx);
    u.rascunho = Object.assign({}, u.rascunho, ctx.form);
    var r = Servico.agendar(ctx.estado, ctx.estado.sessao.morador, ctx.form);
    if (!r.ok) { u.erro = r.mensagem; return; }
    u.erro = null; u.origem = null; u.dia = Regras.loc(r.agendamento.inicio).dia;
    Proto.toast(r.agendamento.estado === 'pendente' ? 'Pedido enviado. Os Blocos já estão reservados para você.' : 'Agendamento confirmado.', 'ok');
    Proto.ir('/morador/agendamentos/' + r.agendamento.id);
  });

  // ---------- Meus agendamentos ----------
  Proto.tela('/morador/meus', {
    titulo: 'Agendamentos', persona: 'morador', celular: true,
    render: function (ctx) {
      var e = ctx.estado, u = parte(ctx), pes = eu(ctx), agora = agoraIso(), apto = u.visao === 'apto';
      var todos = e.agendamentos.filter(function (a) { return apto ? a.apartamento === pes.apartamento : a.moradorId === pes.id; });
      var prox = todos.filter(function (a) { return Regras.ocupa(a) && new Date(a.fim) > new Date(agora); }).sort(function (a, b) { return new Date(a.inicio) - new Date(b.inicio); });
      var ant = todos.filter(function (a) { return prox.indexOf(a) < 0; }).sort(function (a, b) { return new Date(b.inicio) - new Date(a.inicio); });
      function linha(a) {
        var d = a.moradorId === pes.id ? '' : ' · ' + UI.primeiroNome(Regras.pessoa(e, a.moradorId).nome);
        return { titulo: quando(a), texto: Regras.duracaoTexto(Regras.duracaoMin(a)) + (apto ? d : '') + (a.estado === 'pendente' ? ' · decisão até ' + Regras.dataHoraCurta(a.prazo) : ''), href: '/morador/agendamentos/' + a.id, direita: seloEstado(a) };
      }
      var corpo = (prox.length ? UI.listaCel(prox.map(linha), 'Próximos') : '') + (ant.length ? UI.listaCel(ant.map(linha), 'Anteriores') : '');
      if (!todos.length) corpo = UI.vazio(apto ? 'Nenhum Agendamento no seu Apartamento' : 'Você ainda não agendou a Quadra', 'Escolha um Bloco livre na agenda e confirme em poucos toques.', '<a class="btn btn-primario" href="#/morador/agenda">Ver a agenda</a>');
      else if (!prox.length) corpo = UI.vazio('Nada marcado por enquanto', 'Seus próximos Agendamentos aparecem aqui.', '<a class="btn btn-primario" href="#/morador/agenda">Ver a agenda</a>') + corpo;
      return UI.appCelular(ctx, {
        titulo: 'Agendamentos', tituloGrande: true, acoes: Casca.botaoConta('mo:conta'),
        conteudo: UI.segmentado([{ rotulo: 'Meus', acao: 'mo:visao', dados: { visao: 'meus' }, ativo: !apto }, { rotulo: 'Apto ' + pes.apartamento, acao: 'mo:visao', dados: { visao: 'apto' }, ativo: apto }]) + '<div class="mo-espaco"></div>' + corpo + folhas(ctx),
        rodape: '<a class="btn btn-primario btn-grande" href="#/morador/agendar">' + UI.icone('mais', 18) + 'Agendar a Quadra</a>',
        abas: Casca.abas(ctx, 'meus')
      });
    }
  });
  Proto.acao('mo:visao', function (ctx) { parte(ctx).visao = ctx.dados.visao; });

  // ---------- Detalhe ----------
  Proto.tela('/morador/agendamentos/:id', {
    titulo: 'Agendamento', persona: 'morador', celular: true,
    render: function (ctx) {
      var e = ctx.estado, u = parte(ctx), pes = eu(ctx), agora = agoraIso(), ag = Regras.agendamento(e, ctx.params.id);
      if (!ag || ag.apartamento !== pes.apartamento) {
        return UI.appCelular(ctx, { titulo: 'Agendamento', voltar: '/morador/meus', voltarRotulo: 'Lista', conteudo: UI.vazio('Agendamento não encontrado', 'Você vê só os Agendamentos do seu Apartamento. Os dos outros aparecem na agenda apenas como horário ocupado.', '<a class="btn" href="#/morador/meus">Ver meus Agendamentos</a>') });
      }
      var dono = ag.moradorId === pes.id, resp = Regras.pessoa(e, ag.moradorId), rot = Regras.rotuloEstado(ag, agora);
      var l = Regras.loc(ag.inicio);
      var topo = '<section class="mo-ficha"><div class="mo-ficha-topo">' + seloEstado(ag) + '<small>' + esc(ag.id) + '</small></div><h2 class="mo-quando">' + esc(Regras.diaExtenso(l.dia)) + '</h2><p class="mo-horas num">' + Regras.horaDe(ag.inicio) + ' – ' + Regras.horaDe(ag.fim) + ' <span>' + Regras.duracaoTexto(Regras.duracaoMin(ag)) + '</span></p>' +
        '<dl class="mo-dl"><div><dt>Responsável</dt><dd>' + esc(resp.nome) + (dono ? ' (você)' : '') + '</dd></div><div><dt>Apartamento</dt><dd>' + esc(ag.apartamento) + '</dd></div></dl></section>';
      var blocos = '';
      if (ag.justificativa) blocos += '<section class="cartao mo-card"><h3>Justificativa</h3><p>' + esc(ag.justificativa) + '</p></section>';
      if (ag.estado === 'pendente') {
        blocos = '<section class="cartao mo-card mo-prazo"><h3>' + UI.icone('relogio', 18) + 'Prazo de Aprovação</h3><p class="mo-prazo-data num">' + esc(Regras.dataHoraCurta(ag.prazo)) + ' <span>' + esc(Regras.faltaTexto(agora, ag.prazo)) + '</span></p>' +
          '<p>Os Blocos já estão reservados para você. Sem decisão até esse momento, o pedido é tratado como negado e os Blocos voltam a ficar livres.' + (ag.prazoAjuste ? ' O prazo foi ajustado ao Expediente da administração (' + esc(ag.prazoAjuste) + ').' : '') + '</p>' +
          (dono ? '<button type="button" class="btn btn-bloco" data-acao="mo:portaria" data-id="' + esc(ag.id) + '">' + UI.icone('whatsapp', 18) + 'Falar com a Portaria</button>' : '') + '</section>' + blocos;
      }
      if (ag.decisao) blocos += '<section class="cartao mo-card"><h3>' + (ag.estado === 'recusado' ? 'Recusado' : 'Aprovado') + ' por ' + esc(Regras.pessoa(e, ag.decisao.por).nome) + '</h3><p class="mo-pequeno">' + esc(UI.dataHora(ag.decisao.em)) + '</p>' + (ag.decisao.obs ? '<blockquote class="mo-citacao">' + esc(ag.decisao.obs) + '</blockquote>' : '') + '</section>';
      if (ag.estado === 'expirado') blocos += '<section class="cartao mo-card"><h3>Sem decisão a tempo</h3><p>O Prazo de Aprovação (' + esc(Regras.dataHoraCurta(ag.prazo)) + ') passou sem decisão. O pedido foi tratado como negado; os Blocos e o Limite diário do dia voltaram.</p></section>';
      if (ag.estado === 'cancelado' && ag.cancelamento) blocos += '<section class="cartao mo-card"><h3>Cancelado</h3><p>Por ' + esc(Regras.pessoa(e, ag.cancelamento.por).nome) + ' em ' + esc(UI.dataHora(ag.cancelamento.em)) + '. Os Blocos e o Limite diário foram liberados.</p></section>';
      var ativo = dono && (ag.estado === 'pendente' || ((ag.estado === 'confirmado' || ag.estado === 'aprovado') && new Date(ag.fim) > new Date(agora)));
      var c = ativo ? Regras.podeCancelar(e, ag, agora) : null, rodape = '';
      if (ativo) rodape = (c.pode ? '' : '<p>' + esc(c.motivo) + '</p>') + '<button type="button" class="btn btn-perigo btn-grande" data-acao="mo:cancelar-abrir"' + (c.pode ? '' : ' disabled') + '>' + UI.icone('fechar', 18) + (ag.estado === 'pendente' ? 'Cancelar pedido' : 'Cancelar Agendamento') + '</button>';
      else if (!dono && Regras.ocupa(ag)) rodape = '<p>Só ' + esc(UI.primeiroNome(resp.nome)) + ', responsável, pode cancelar.</p>';
      var folha = '';
      if (u.cancelar) folha = UI.folhaAcoes({ titulo: ag.estado === 'pendente' ? 'Cancelar este pedido?' : 'Cancelar este Agendamento?', mensagem: 'Os Blocos e o Limite diário do dia são liberados na hora e outro Morador pode usar a Quadra.', acoes: [{ rotulo: 'Cancelar Agendamento', acao: 'mo:cancelar', dados: { id: ag.id }, perigo: true }], cancelar: 'Manter', fechar: 'ui:fechar', fecharDados: { parte: 'mo', chave: 'cancelar' } });
      var erro = u.erroCancelar ? UI.erroGeral(u.erroCancelar) : '';
      var sim = '<div class="proto-controles"><strong>Simular permissões.</strong> ' + (ag.estado === 'pendente' ? '<button type="button" class="btn btn-pequeno" data-acao="mo:sim-aprovar" data-id="' + esc(ag.id) + '">Tentar aprovar este pedido como Morador</button> ' : '') +
        '<button type="button" class="btn btn-pequeno" data-acao="mo:sim-cancelar-outro" data-id="' + esc(ag.id) + '">Outro Morador tenta cancelar</button></div>';
      return UI.appCelular(ctx, { titulo: 'Agendamento', voltar: '/morador/meus', voltarRotulo: 'Lista', conteudo: erro + topo + blocos + sim + folhas(ctx) + folha, rodape: rodape });
    }
  });
  Proto.acao('mo:cancelar-abrir', function (ctx) { var u = parte(ctx); u.cancelar = true; u.erroCancelar = null; });
  Proto.acao('mo:cancelar', function (ctx) {
    var u = parte(ctx), r = Servico.cancelar(ctx.estado, ctx.estado.sessao.morador, ctx.dados.id);
    u.cancelar = null;
    if (!r.ok) { u.erroCancelar = r.mensagem; return; }
    u.erroCancelar = null;
    Proto.toast('Agendamento cancelado. A Quadra está livre de novo nesse horário.', 'ok');
  });
  Proto.acao('mo:sim-aprovar', function (ctx) { var r = Servico.aprovar(ctx.estado, ctx.estado.sessao.morador, ctx.dados.id); Proto.toast(r.ok ? 'Aprovado (não deveria!)' : '<b>Bloqueado no servidor:</b> ' + esc(r.mensagem), r.ok ? 'erro' : 'info'); });
  Proto.acao('mo:sim-cancelar-outro', function (ctx) { var r = Servico.cancelar(ctx.estado, 'P-CARLOS', ctx.dados.id); Proto.toast(r.ok ? 'Cancelado (não deveria!)' : '<b>Bloqueado no servidor:</b> ' + esc(r.mensagem), r.ok ? 'erro' : 'info'); });

  // ---------- Avisos ----------
  Proto.tela('/morador/avisos', {
    titulo: 'Avisos', persona: 'morador', celular: true,
    render: function (ctx) {
      var e = ctx.estado, id = e.sessao.morador;
      var lista = e.avisos.filter(function (v) { return v.moradorId === id; }).sort(function (a, b) { return new Date(b.em) - new Date(a.em); });
      var naoLidos = lista.filter(function (v) { return !v.lido; }).length;
      var icones = { 'prazo-1h': 'alerta', aprovado: 'check', recusado: 'perdido', expirado: 'relogio' };
      var cartoes = lista.map(function (v) {
        var ag = Regras.agendamento(e, v.agendamentoId);
        var acoes = '<button type="button" class="btn btn-pequeno" data-acao="mo:abrir-aviso" data-id="' + v.id + '">Ver Agendamento</button>';
        if (v.tipo === 'prazo-1h' && ag && ag.estado === 'pendente') acoes += ' <button type="button" class="btn btn-pequeno btn-primario" data-acao="mo:portaria" data-id="' + esc(ag.id) + '">' + UI.icone('whatsapp', 16) + 'Falar com a Portaria</button>';
        return '<article class="mo-aviso ' + (v.lido ? '' : 'novo ') + 'tipo-' + v.tipo + '"><div class="mo-aviso-ic">' + UI.icone(icones[v.tipo] || 'info', 20) + '</div><div class="mo-aviso-corpo"><header><strong>' + esc(v.titulo) + '</strong>' + (v.lido ? '' : UI.selo('Novo', 'destaque')) + '</header><p>' + esc(v.texto) + '</p><small>' + esc(UI.dataHora(v.em)) + '</small><div class="mo-aviso-acoes">' + acoes + '</div></div></article>';
      }).join('');
      var corpo = lista.length ? cartoes : UI.vazio('Nenhum aviso por enquanto', 'Decisões, prazos e expirações dos seus pedidos aparecem aqui, dentro do app.', '<a class="btn" href="#/morador/agenda">Ver a agenda</a>');
      return UI.appCelular(ctx, {
        titulo: 'Avisos', tituloGrande: true, subtitulo: naoLidos ? UI.plural(naoLidos, 'aviso novo', 'avisos novos') : 'Tudo em dia',
        acoes: Casca.botaoConta('mo:conta'),
        conteudo: (naoLidos ? '<button type="button" class="btn btn-sutil btn-pequeno mo-ler-todos" data-acao="mo:ler-todos">Marcar todos como lidos</button>' : '') + '<div class="mo-avisos">' + corpo + '</div>' + folhas(ctx),
        abas: Casca.abas(ctx, 'avisos')
      });
    }
  });
  Proto.acao('mo:abrir-aviso', function (ctx) {
    var v = ctx.estado.avisos.filter(function (x) { return x.id === ctx.dados.id; })[0];
    Servico.lerAviso(ctx.estado, ctx.dados.id);
    if (v) Proto.ir('/morador/agendamentos/' + v.agendamentoId);
  });
  Proto.acao('mo:ler-todos', function (ctx) { Servico.lerTodos(ctx.estado, ctx.estado.sessao.morador); });
})();
