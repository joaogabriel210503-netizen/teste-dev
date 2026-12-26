// Casos de uso. Todas as personas usam estas funções: um mundo só. Toda regra e permissão é checada aqui, não na tela.
var Servico = (function () {
  var S = {};
  function no(erro, mensagem) { return { ok: false, erro: erro, mensagem: mensagem }; }
  function agora() { return Proto.agora().toISOString(); }
  function proximo(e, chave, prefixo) { e.contadores[chave] += 1; return prefixo + e.contadores[chave]; }
  function nome(e, id) { var p = Regras.pessoa(e, id); return p ? p.nome : 'Alguém'; }

  function avisar(e, moradorId, ag, tipo, titulo, texto, quando) {
    e.avisos.unshift({ id: proximo(e, 'av', 'AV-'), moradorId: moradorId, agendamentoId: ag.id, tipo: tipo, titulo: titulo, texto: texto, em: quando || agora(), lido: false });
    Proto.bastidor('aviso no app', { titulo: titulo, para: nome(e, moradorId) + ' (Apto ' + Regras.pessoa(e, moradorId).apartamento + ')', corpo: texto + ' [aparece só dentro do app]' });
  }
  function registrar(e, tipo, ag, por, obs) {
    e.auditoria.unshift({ id: proximo(e, 'au', 'AU-'), tipo: tipo, agendamentoId: ag.id, por: por, em: agora(), obs: obs || '' });
  }

  // Agendar (Morador). dados: { dia, ini, fim, justificativa }
  S.agendar = function (e, atorId, dados) {
    if (!Regras.ehMorador(e, atorId)) return no('sem-permissao', 'Só um Morador pode agendar a Quadra. Aprovadores decidem pedidos, mas não agendam.');
    var v = Regras.validar(e, atorId, dados, agora());
    if (!v.ok) return v;
    var pes = Regras.pessoa(e, atorId);
    var ag = { id: proximo(e, 'ag', 'AG-'), moradorId: atorId, apartamento: pes.apartamento, inicio: v.inicio, fim: v.fim, criadoEm: agora(), estado: v.longo ? 'pendente' : 'confirmado' };
    if (v.longo) { ag.justificativa = String(dados.justificativa).trim(); ag.prazo = v.prazo.prazo; ag.prazoAjuste = v.prazo.ajustado ? v.prazo.motivo : ''; }
    e.agendamentos.push(ag);
    if (v.longo) {
      Proto.bastidor('aviso no app', { titulo: 'Novo pedido para decidir', para: 'Aprovadores', corpo: pes.nome + ' (Apto ' + pes.apartamento + ') pediu a Quadra por ' + Regras.duracaoTexto(v.duracao) + ' em ' + Regras.dataHoraCurta(ag.inicio) + '. Prazo de Aprovação: ' + Regras.dataHoraCurta(ag.prazo) + '.' });
      if (new Date(ag.prazo).getTime() - e.config.avisoPrazoMin * 60000 <= new Date(agora()).getTime()) avisarPrazo(e, ag);
    }
    return { ok: true, agendamento: ag };
  };

  function avisarPrazo(e, ag, quando) {
    ag.avisoPrazo = true;
    avisar(e, ag.moradorId, ag, 'prazo-1h', 'Seu pedido vence em 1 hora',
      'O pedido de ' + Regras.dataHoraCurta(ag.inicio) + ' ainda está sem decisão e vence às ' + Regras.horaDe(ag.prazo) + ' de ' + Regras.diaMes(Regras.loc(ag.prazo).dia) + '. Sem decisão até lá, ele é negado. Fale com a Portaria para cobrar.', quando);
  }

  // Cancelamento (Morador responsável)
  S.cancelar = function (e, atorId, id) {
    var ag = Regras.agendamento(e, id);
    if (!ag) return no('nao-existe', 'Não encontramos esse Agendamento.');
    if (ag.moradorId !== atorId) return no('sem-permissao', 'Só o Morador responsável pode cancelar este Agendamento.');
    var c = Regras.podeCancelar(e, ag, agora());
    if (!c.pode) return no('fora-do-prazo', c.motivo);
    var eraPendente = ag.estado === 'pendente';
    ag.estado = 'cancelado';
    ag.cancelamento = { por: atorId, em: agora() };
    registrar(e, 'cancelamento', ag, atorId, '');
    Proto.bastidor('rotina', { titulo: 'Cancelamento registrado', para: 'Auditoria', corpo: nome(e, atorId) + ' cancelou ' + ag.id + (eraPendente ? ' (pedido pendente)' : '') + '. Blocos e Limite diário liberados.', avisar: false });
    return { ok: true, agendamento: ag };
  };

  function decidir(e, atorId, id) {
    if (!Regras.ehAprovador(e, atorId)) return no('sem-permissao', 'Só um Aprovador pode decidir pedidos.');
    var ag = Regras.agendamento(e, id);
    if (!ag) return no('nao-existe', 'Não encontramos esse pedido.');
    if (ag.estado !== 'pendente') return no('ja-decidido', 'Este pedido já não está pendente (' + Regras.rotuloEstado(ag, agora()).texto.toLowerCase() + ').');
    if (new Date(ag.prazo) <= new Date(agora())) return no('prazo-vencido', 'O Prazo de Aprovação já passou. O pedido é tratado como negado.');
    return { ok: true, ag: ag };
  }
  S.aprovar = function (e, atorId, id) {
    var d = decidir(e, atorId, id); if (!d.ok) return d;
    var ag = d.ag;
    ag.estado = 'aprovado';
    ag.decisao = { por: atorId, em: agora(), obs: '' };
    registrar(e, 'aprovacao', ag, atorId, '');
    avisar(e, ag.moradorId, ag, 'aprovado', 'Pedido aprovado', 'Seu pedido de ' + Regras.dataHoraCurta(ag.inicio) + ' foi aprovado por ' + nome(e, atorId) + '.');
    return { ok: true, agendamento: ag };
  };
  S.recusar = function (e, atorId, id, obs) {
    var d = decidir(e, atorId, id); if (!d.ok) return d;
    obs = String(obs || '').trim();
    if (!obs) return no('sem-observacao', 'Escreva uma observação para o Morador entender o motivo da recusa.');
    var ag = d.ag;
    ag.estado = 'recusado';
    ag.decisao = { por: atorId, em: agora(), obs: obs };
    registrar(e, 'recusa', ag, atorId, obs);
    avisar(e, ag.moradorId, ag, 'recusado', 'Pedido recusado', 'Seu pedido de ' + Regras.dataHoraCurta(ag.inicio) + ' foi recusado por ' + nome(e, atorId) + '. Veja a observação.');
    return { ok: true, agendamento: ag };
  };

  // Cadastro e papéis (só Aprovador)
  S.cadastrarMorador = function (e, atorId, dados) {
    if (!Regras.ehAprovador(e, atorId)) return no('sem-permissao', 'Só um Aprovador pode cadastrar Moradores.');
    var n = String(dados.nome || '').trim(), em = String(dados.email || '').trim().toLowerCase(), ap = String(dados.apartamento || '').trim();
    if (!n) return no('campos', 'Informe o nome do Morador.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) return no('campos', 'Informe um e-mail válido, como nome@exemplo.com.');
    if (!ap) return no('campos', 'Informe o Apartamento. Só quem mora no Condomínio entra no app.');
    if (e.pessoas.some(function (p) { return p.email.toLowerCase() === em; })) return no('duplicado', 'Já existe uma pessoa cadastrada com esse e-mail.');
    var p = { id: proximo(e, 'pe', 'P-'), nome: n, email: em, apartamento: ap, aprovador: false };
    e.pessoas.push(p);
    Proto.bastidor('cadastro', { titulo: 'Morador cadastrado', para: em, corpo: n + ' (Apto ' + ap + ') cadastrado por ' + nome(e, atorId) + '. Entra no app com este e-mail e a senha de demonstração.' });
    return { ok: true, pessoa: p };
  };
  S.definirAprovador = function (e, atorId, pessoaId, valor) {
    if (!Regras.ehAprovador(e, atorId)) return no('sem-permissao', 'Só um Aprovador pode dar ou tirar o papel de Aprovador.');
    var p = Regras.pessoa(e, pessoaId);
    if (!p) return no('nao-existe', 'Não encontramos essa pessoa.');
    if (p.id === atorId && !valor) return no('proprio-papel', 'Você não pode tirar o próprio papel. Peça a outro Aprovador.');
    if (p.aprovador === valor) return { ok: true, pessoa: p };
    p.aprovador = valor;
    Proto.bastidor('papel', { titulo: valor ? 'Papel de Aprovador concedido' : 'Papel de Aprovador retirado', para: p.nome, corpo: nome(e, atorId) + (valor ? ' deu' : ' tirou') + ' o papel de Aprovador de ' + p.nome + '.' });
    return { ok: true, pessoa: p };
  };

  // Login
  S.entrar = function (e, email, senha) {
    var em = String(email || '').trim().toLowerCase();
    var p = e.pessoas.filter(function (x) { return x.email.toLowerCase() === em; })[0];
    if (!p) return no('desconhecido', 'Este e-mail não está cadastrado. Só Moradores cadastrados por um Aprovador entram no app.');
    if (senha !== e.config.senhaDemo) return no('senha', 'Senha incorreta. Na demonstração, a senha é ' + e.config.senhaDemo + '.');
    if (p.aprovador) { e.sessao.aprovador = p.id; return { ok: true, destino: '/aprovador/pendentes', pessoa: p }; }
    if (p.apartamento) { e.sessao.morador = p.id; return { ok: true, destino: '/morador/agenda', pessoa: p }; }
    return no('sem-papel', 'Esta pessoa não tem acesso ao app no momento.');
  };

  S.lerAviso = function (e, id) { e.avisos.forEach(function (v) { if (v.id === id) v.lido = true; }); };
  S.lerTodos = function (e, moradorId) { e.avisos.forEach(function (v) { if (v.moradorId === moradorId) v.lido = true; }); };

  // Contato com a Portaria: só o link wa.me. O protótipo registra a mensagem em vez de abrir o WhatsApp.
  S.chamarPortaria = function (e, atorId, id) {
    var ag = Regras.agendamento(e, id);
    if (!ag || ag.moradorId !== atorId) return no('sem-permissao', 'Só o Morador responsável fala sobre este pedido.');
    var l = Regras.linkPortaria(e, ag);
    Proto.bastidor('whatsapp', { titulo: 'Link para a Portaria aberto', para: 'Portaria · ' + Regras.telPortaria(e.config.portaria), corpo: l.texto + '\n' + l.url });
    return { ok: true, link: l };
  };

  // Processo agendado: avisa 1h antes do prazo e expira o que venceu. Roda quando o relógio anda.
  S.rodarRotinas = function (e, de, ate) {
    var h = e.config.avisoPrazoMin * 60000, tAte = new Date(ate).getTime(), tDe = new Date(de).getTime();
    e.agendamentos.forEach(function (ag) {
      if (ag.estado !== 'pendente') return;
      var prazo = new Date(ag.prazo).getTime();
      if (!ag.avisoPrazo && prazo - h <= tAte) avisarPrazo(e, ag, new Date(Math.max(prazo - h, tDe)).toISOString());
      if (prazo <= tAte) {
        ag.estado = 'expirado'; ag.expiradoEm = ag.prazo;
        avisar(e, ag.moradorId, ag, 'expirado', 'Pedido expirou sem decisão', 'O pedido de ' + Regras.dataHoraCurta(ag.inicio) + ' não foi decidido a tempo e foi negado. Os Blocos e o Limite diário do dia voltaram.', ag.prazo);
        Proto.bastidor('rotina', { titulo: 'Pedido expirado', para: 'Agenda', corpo: ag.id + ' sem decisão até o Prazo de Aprovação. Blocos liberados.', avisar: false });
      }
    });
  };

  return S;
})();
