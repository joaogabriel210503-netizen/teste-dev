/*
 * Kit to-prototype · núcleo do protótipo navegável.
 *
 * NÃO EDITE ESTE ARQUIVO. Telas, ações, cenários, roteiros e histórias ficam em js/.
 * A referência da API está no KIT.md da skill to-prototype.
 *
 * Roda em file:// (duplo clique), sem servidor, sem build e sem internet.
 */
(function () {
  'use strict';

  var cfg = {
    nome: 'Protótipo',
    descricao: '',
    inicio: '/_mapa',
    agora: null,
    passosRelogio: [60, 1440],
    aoAvancarRelogio: null,
    simulado: [],
    estadoInicial: function () { return {}; }
  };
  var telas = [];
  var acoes = Object.create(null);
  var personas = [];
  var cenarios = [];
  var roteiros = [];
  var historias = [];
  var lacunas = [];
  var erros = [];
  var ui = { forma: 'auto', minimizada: false, historias: false, cenario: '' };
  var rotaAtual = null;
  var pronto = false;
  var assinaturaAtual = '';
  var bastidoresDaAcao = null; // agrupa os avisos de Proto.bastidor durante uma ação
  var silencio = 0;            // > 0: Proto.bastidor não registra nada (montagem de cenário)
  var totalToasts = 0;
  var tocando = null;          // roteiro em reprodução automática

  var Proto = { estado: {} };
  window.Proto = Proto;

  // ---------- utilidades ----------

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function clonar(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }

  function hash(s) {
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  function normalizar(c) {
    c = String(c == null ? '' : c).replace(/^#/, '');
    return c.charAt(0) === '/' ? c : '/' + c;
  }

  function caminhoAtual() {
    var h = location.hash.replace(/^#/, '');
    if (!h) return cfg.inicio;
    try { return decodeURI(h); } catch (e) { return h; }
  }

  function achar(lista, id) {
    for (var i = 0; i < lista.length; i++) if (lista[i].id === id) return lista[i];
    return null;
  }

  function registrarErro(onde, e) {
    var msg = e ? (e.message || String(e)) : '';
    erros.push({ onde: onde, msg: msg, tela: rotaAtual ? rotaAtual.caminho : '' });
    console.error('[proto] ' + onde + (msg ? ': ' + msg : ''));
  }

  window.addEventListener('error', function (ev) {
    registrarErro('erro de script', ev.error || new Error(ev.message));
  });
  window.addEventListener('unhandledrejection', function (ev) {
    registrarErro('promessa rejeitada', ev.reason instanceof Error ? ev.reason : new Error(String(ev.reason)));
  });

  // ---------- registro ----------

  Proto.config = function (o) { Object.assign(cfg, o || {}); };

  Proto.persona = function (id, o) {
    personas.push(Object.assign({ id: id, nome: id, inicio: '/' + id, descricao: '' }, o || {}));
  };

  Proto.tela = function (caminho, o) {
    caminho = normalizar(caminho);
    if (!o || typeof o.render !== 'function') { registrarErro('tela sem render', new Error(caminho)); return; }
    if (telas.some(function (t) { return t.caminho === caminho; })) registrarErro('tela duplicada', new Error(caminho));
    // Proto.config({ celular: true }): app de celular, toda tela do produto abre no quadro de celular (celular: false tira uma tela)
    var celularPadrao = !!cfg.celular && o.persona !== '_proto';
    telas.push(Object.assign({ titulo: '', persona: '', celular: celularPadrao }, o, {
      caminho: caminho,
      partes: caminho.split('/').filter(Boolean)
    }));
  };

  Proto.acao = function (nome, fn) {
    if (typeof fn !== 'function') { registrarErro('ação sem função', new Error(nome)); return; }
    if (acoes[nome]) registrarErro('ação duplicada', new Error(nome));
    acoes[nome] = fn;
  };

  Proto.cenario = function (id, o) {
    cenarios.push(Object.assign({ id: id, nome: id, descricao: '', inicio: '' }, o || {}));
  };

  Proto.roteiro = function (id, o) {
    roteiros.push(Object.assign({ id: id, nome: id, descricao: '', cenario: '', passos: [] }, o || {}));
  };

  Proto.historia = function (id, texto, o) {
    var h = Object.assign({ id: String(id), texto: texto || '', status: 'coberta', tela: '', link: '', como: '', cenario: '', roteiro: '', motivo: '' }, o || {});
    h.telas = [].concat(h.tela || []).map(normalizar);
    h.tela = h.telas[0] || '';
    if (h.link) h.link = normalizar(h.link);
    historias.push(h);
  };

  Proto.lacuna = function (texto, o) {
    if (lacunas.some(function (l) { return l.texto === texto; })) return;
    lacunas.push(Object.assign({ texto: texto, onde: '', impacto: '' }, o || {}));
  };

  // ---------- estado ----------

  function novoEstado() {
    var base;
    silencio++;
    try {
      base = typeof cfg.estadoInicial === 'function' ? cfg.estadoInicial() : cfg.estadoInicial;
    } catch (e) {
      registrarErro('erro em estadoInicial()', e);
      base = {};
    } finally { silencio--; }
    var e = clonar(base || {});
    e._bastidores = [];
    return e;
  }

  function chave() { return 'proto:' + cfg.nome; }

  function salvar() {
    try { sessionStorage.setItem(chave(), JSON.stringify({ v: assinaturaAtual, estado: Proto.estado, ui: ui })); } catch (e) { /* sem storage: segue em memória */ }
  }

  function carregar() {
    try {
      var s = JSON.parse(sessionStorage.getItem(chave()) || 'null');
      if (s && s.v === assinaturaAtual && s.estado) {
        Proto.estado = s.estado;
        Object.assign(ui, s.ui || {});
        return true;
      }
    } catch (e) { /* estado corrompido ou storage bloqueado: começa do zero */ }
    return false;
  }

  function reiniciar(cenarioId) {
    Proto.estado = {}; // estadoInicial() e Proto.agora() leem o relógio inicial, não o do estado anterior
    Proto.estado = novoEstado();
    ui.cenario = '';
    var c = cenarioId ? achar(cenarios, cenarioId) : null;
    if (cenarioId && !c) registrarErro('cenário inexistente', new Error(cenarioId));
    if (c) {
      silencio++;
      try {
        if (c.aplicar) c.aplicar(Proto.estado);
        ui.cenario = c.id;
      } catch (e) { registrarErro('erro ao aplicar o cenário ' + c.id, e); }
      finally { silencio--; }
    }
    salvar();
  }

  Proto.silenciar = function (fn) {
    silencio++;
    try { return fn(); } finally { silencio--; }
  };

  function inicioDoCenario(c) {
    var destino = c && c.inicio;
    if (typeof destino === 'function') {
      try { destino = destino(Proto.estado); } catch (e) { registrarErro('erro no inicio() do cenário ' + c.id, e); destino = ''; }
    }
    return destino ? normalizar(destino) : '';
  }

  Proto.salvar = salvar;

  Proto.agora = function () {
    var v = (Proto.estado && Proto.estado._agora) || cfg.agora;
    return v ? new Date(v) : new Date();
  };

  Proto.definirAgora = function (quando) { Proto.estado._agora = new Date(quando).toISOString(); };

  Proto.avancarRelogio = function (minutos) {
    var antes = Proto.agora();
    var depois = new Date(antes.getTime() + minutos * 60000);
    Proto.estado._agora = depois.toISOString();
    if (typeof cfg.aoAvancarRelogio === 'function') {
      try { cfg.aoAvancarRelogio(Proto.estado, antes.toISOString(), depois.toISOString()); } catch (e) { registrarErro('erro em aoAvancarRelogio', e); }
    }
  };

  function rotuloPasso(m) {
    if (m < 60) return '+' + m + ' min';
    if (m < 1440) return '+' + Math.round(m / 60) + ' h';
    var d = Math.round(m / 1440);
    return '+' + d + (d === 1 ? ' dia' : ' dias');
  }

  Proto.bastidor = function (tipo, dados) {
    if (silencio > 0) return null;
    dados = dados || {};
    var lista = Proto.estado._bastidores || (Proto.estado._bastidores = []);
    var item = {
      id: 'b' + (lista.length + 1),
      tipo: tipo || 'outro',
      titulo: dados.titulo || tipo || 'Evento',
      para: dados.para || '',
      corpo: dados.corpo || '',
      quando: Proto.agora().toISOString()
    };
    lista.push(item);
    if (dados.avisar !== false) {
      if (bastidoresDaAcao) bastidoresDaAcao.push(item);
      else avisarBastidores([item]);
    }
    return item;
  };

  function avisarBastidores(itens) {
    if (!itens.length) return;
    if (itens.length === 1) {
      Proto.toast('<span class="proto-toast-tipo">' + esc(itens[0].tipo) + '</span> ' + esc(itens[0].titulo) + ' <a href="#/_bastidores">ver</a>', 'info');
      return;
    }
    var tipos = [];
    itens.forEach(function (b) { if (tipos.indexOf(b.tipo) < 0) tipos.push(b.tipo); });
    Proto.toast(itens.length + ' registros nos Bastidores (' + esc(tipos.join(', ')) + ') <a href="#/_bastidores">ver</a>', 'info');
  }

  // ---------- rotas ----------

  function casar(caminho) {
    var i = caminho.indexOf('?');
    var path = i >= 0 ? caminho.slice(0, i) : caminho;
    var qs = i >= 0 ? caminho.slice(i + 1) : '';
    var partes = path.split('/').filter(Boolean);
    var melhor = null;
    var melhorPeso = -1;
    telas.forEach(function (t) {
      if (t.partes.length !== partes.length) return;
      var params = {};
      var peso = 0;
      for (var k = 0; k < partes.length; k++) {
        var p = t.partes[k];
        if (p.charAt(0) === ':') {
          try { params[p.slice(1)] = decodeURIComponent(partes[k]); } catch (e) { params[p.slice(1)] = partes[k]; }
        } else if (p === partes[k]) {
          peso++;
        } else {
          return;
        }
      }
      if (peso > melhorPeso) { melhor = { tela: t, params: params }; melhorPeso = peso; }
    });
    if (!melhor) return null;
    var query = {};
    new URLSearchParams(qs).forEach(function (v, k) { query[k] = v; });
    melhor.query = query;
    return melhor;
  }

  Proto.ir = function (caminho) {
    caminho = normalizar(caminho);
    if (caminho === caminhoAtual()) desenhar(true);
    else location.hash = '#' + caminho;
  };

  function contexto(extra) {
    return Object.assign({
      estado: Proto.estado,
      params: rotaAtual ? rotaAtual.params : {},
      query: rotaAtual ? rotaAtual.query : {},
      caminho: rotaAtual ? rotaAtual.caminho : caminhoAtual()
    }, extra || {});
  }

  // ---------- desenho ----------

  function lembrarFoco() {
    var el = document.activeElement;
    if (!el || !el.closest || !el.closest('#app')) return null;
    var sel = el.id ? '#' + CSS.escape(el.id) : el.name ? '[name="' + CSS.escape(el.name) + '"]' : null;
    if (!sel) return null;
    var f = { sel: sel, ini: null, fim: null };
    try { f.ini = el.selectionStart; f.fim = el.selectionEnd; } catch (e) { /* campo sem seleção */ }
    return f;
  }

  function restaurarFoco(f) {
    if (!f) return;
    var el = document.querySelector('#app ' + f.sel);
    if (!el) return;
    el.focus();
    if (f.ini != null) {
      try { el.setSelectionRange(f.ini, f.fim); } catch (e) { /* campo sem seleção */ }
    } else if ('value' in el && el.tagName === 'INPUT') {
      var v = el.value; // campos numéricos e de e-mail: põe o cursor no fim
      el.value = '';
      el.value = v;
    }
  }

  function quadro() {
    var app = document.getElementById('app');
    if (!app) return null;
    if (!app.parentElement || app.parentElement.id !== 'proto-quadro') {
      var q = document.createElement('div');
      q.id = 'proto-quadro';
      app.parentNode.insertBefore(q, app);
      q.appendChild(app);
    }
    return app;
  }

  function atualizarCorpo() {
    var t = rotaAtual && rotaAtual.tela;
    var celular = ui.forma === 'celular' || (ui.forma === 'auto' && t && t.celular);
    document.body.classList.toggle('proto-celular', !!celular);
    document.body.classList.toggle('proto-barra-minimizada', !!ui.minimizada);
    document.body.classList.toggle('proto-interna', !!(t && t.persona === '_proto'));
  }

  // Caminho sem a query da última tela desenhada: mudar só a query (aba, filtro, ?hist=) não é trocar de tela,
  // então a página fica onde está em vez de voltar para o topo.
  var telaDesenhada = null;
  function soTela(c) { c = String(c || ''); var i = c.indexOf('?'); return i >= 0 ? c.slice(0, i) : c; }

  function desenhar(navegou) {
    var app = quadro();
    if (!app) { console.error('[proto] falta <div id="app"> no index.html'); return; }
    var caminho = caminhoAtual();
    var achado = casar(caminho);
    if (!achado) {
      rotaAtual = { caminho: caminho, tela: null, params: {}, query: {} };
      app.innerHTML = '<div class="proto-404"><strong>Esta tela não existe no protótipo.</strong><br><code>' + esc(caminho) +
        '</code><br><a href="#/_mapa">Voltar ao mapa</a></div>';
      registrarErro('tela inexistente', new Error(caminho));
      atualizarCorpo();
      desenharBarra();
      return;
    }
    rotaAtual = Object.assign({ caminho: caminho }, achado);
    var trocouTela = soTela(caminho) !== telaDesenhada;
    telaDesenhada = soTela(caminho);
    var foco = navegou && trocouTela ? null : lembrarFoco();
    var html = '';
    try {
      html = achado.tela.render(contexto());
    } catch (e) {
      registrarErro('erro ao desenhar ' + achado.tela.caminho, e);
      html = '<div class="proto-404"><strong>Erro ao desenhar esta tela.</strong><br><code>' + esc(e.message) + '</code></div>';
    }
    app.innerHTML = html == null ? '' : String(html);
    document.title = (achado.tela.titulo ? achado.tela.titulo + ' · ' : '') + cfg.nome;
    atualizarCorpo();
    if (typeof achado.tela.depois === 'function') {
      try { achado.tela.depois(app, contexto()); } catch (e) { registrarErro('erro no depois() de ' + achado.tela.caminho, e); }
    }
    if (navegou && trocouTela) { window.scrollTo(0, 0); app.scrollTop = 0; } else { restaurarFoco(foco); }
    desenharBarra();
  }

  Proto.redesenhar = function () { salvar(); desenhar(false); };

  // ---------- ações ----------

  function executar(nome, extra) {
    var fn = acoes[nome];
    if (!fn) {
      registrarErro('ação não registrada', new Error(nome));
      Proto.toast('Ação não implementada: <code>' + esc(nome) + '</code>', 'erro');
      return;
    }
    var hashAntes = location.hash;
    bastidoresDaAcao = [];
    try {
      fn(contexto(extra));
    } catch (e) {
      registrarErro('erro na ação ' + nome, e);
      Proto.toast('Erro na ação <code>' + esc(nome) + '</code>: ' + esc(e.message), 'erro');
    }
    var itens = bastidoresDaAcao;
    bastidoresDaAcao = null;
    avisarBastidores(itens);
    salvar();
    if (location.hash === hashAntes) desenhar(false);
  }

  function dadosDoForm(form) {
    var d = {};
    new FormData(form).forEach(function (v, k) {
      if (Object.prototype.hasOwnProperty.call(d, k)) d[k] = [].concat(d[k], v);
      else d[k] = v;
    });
    return d;
  }

  function ligarEventos() {
    document.addEventListener('click', function (ev) {
      var alvo = ev.target.closest('[data-ir],[data-acao],[data-fora]');
      // dentro da tela ou num aviso rápido (o "Desfazer" de UI.toastDesfazer)
      if (!alvo || alvo.tagName === 'FORM' || !alvo.closest('#app, .proto-toasts')) return;
      ev.preventDefault();
      if (alvo.hasAttribute('data-fora')) {
        Proto.toast(esc(alvo.getAttribute('data-fora') || 'Fora do escopo da spec.'), 'info');
        return;
      }
      if (alvo.hasAttribute('data-ir')) { Proto.ir(alvo.getAttribute('data-ir')); return; }
      var form = alvo.closest('form');
      executar(alvo.getAttribute('data-acao'), {
        el: alvo,
        dados: Object.assign({}, alvo.dataset),
        form: form ? dadosDoForm(form) : {}
      });
    });

    document.addEventListener('submit', function (ev) {
      var form = ev.target;
      if (!form.closest('#app')) return;
      ev.preventDefault();
      var nome = form.getAttribute('data-acao');
      if (!nome) {
        registrarErro('formulário sem data-acao', new Error(form.outerHTML.slice(0, 80)));
        Proto.toast('Formulário sem ação (falta data-acao).', 'erro');
        return;
      }
      executar(nome, {
        el: form,
        form: dadosDoForm(form),
        dados: Object.assign({}, form.dataset),
        botao: ev.submitter ? (ev.submitter.value || ev.submitter.name || '') : ''
      });
    });

    function aoMudar(ev, atributo) {
      var el = ev.target.closest('[' + atributo + ']');
      if (!el || !el.closest('#app')) return;
      var form = el.closest('form');
      executar(el.getAttribute(atributo), {
        el: el,
        valor: el.type === 'checkbox' ? el.checked : el.value,
        dados: Object.assign({}, el.dataset),
        form: form ? dadosDoForm(form) : {}
      });
    }
    document.addEventListener('change', function (ev) { aoMudar(ev, 'data-ao-mudar'); });
    document.addEventListener('input', function (ev) { aoMudar(ev, 'data-ao-digitar'); });
  }

  // ---------- toast ----------

  // ms: quanto tempo o aviso fica (padrão 4 s; erro 8 s; aviso com ação, como Desfazer, pede 10 s)
  Proto.toast = function (html, tipo, ms) {
    var caixa = document.querySelector('.proto-toasts');
    if (!caixa) {
      caixa = document.createElement('div');
      caixa.className = 'proto-toasts';
      caixa.setAttribute('aria-live', 'polite');
    }
    // no quadro de celular o aviso aparece dentro do aparelho, perto do polegar
    var quadroCel = document.body.classList.contains('proto-celular') && document.getElementById('proto-quadro');
    var pai = quadroCel || document.body;
    if (caixa.parentNode !== pai) pai.appendChild(caixa);
    while (caixa.children.length >= 3) caixa.firstChild.remove();
    totalToasts++;
    var t = document.createElement('div');
    t.className = 'proto-toast proto-toast-' + (tipo || 'ok');
    t.innerHTML = html;
    caixa.appendChild(t);
    setTimeout(function () { t.remove(); }, ms || (tipo === 'erro' ? 8000 : 4000));
  };

  // ---------- helpers de tela ----------

  Proto.esc = esc;

  Proto.avatar = function (nome, tamanho) {
    var t = tamanho || 64;
    var partes = String(nome || '?').trim().split(/\s+/);
    var ini = (partes[0] || '?').charAt(0) + (partes.length > 1 ? partes[partes.length - 1].charAt(0) : '');
    var cores = ['#2563eb', '#7c3aed', '#db2777', '#ea580c', '#16a34a', '#0891b2', '#4f46e5', '#b45309'];
    var cor = cores[parseInt(hash(String(nome)), 36) % cores.length];
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + t + '" height="' + t + '" viewBox="0 0 64 64">' +
      '<rect width="64" height="64" rx="32" fill="' + cor + '"/>' +
      '<text x="32" y="32" dominant-baseline="central" text-anchor="middle" font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-size="24" font-weight="600" fill="#fff">' +
      esc(ini.toUpperCase()) + '</text></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  };

  // ---------- roteiros ----------

  function ehSeletor(s) { return /^[.#\[]|^[a-z]+\[|^[a-z]+\.[\w-]|^[a-z]+#/i.test(s); }

  function acharClicavel(alvo) {
    var app = document.getElementById('app');
    if (ehSeletor(alvo)) return app.querySelector(alvo);
    var procura = alvo.trim().toLowerCase();
    // um <form data-acao> contém o texto de todos os botões dele: ele nunca é o alvo de um clique
    var candidatos = app.querySelectorAll('button, a, [data-acao]:not(form), [data-ir], [role=button], input[type=submit], label, summary');
    var exato = null;
    var contem = null, tamContem = Infinity;
    for (var i = 0; i < candidatos.length; i++) {
      var texto = (candidatos[i].innerText || candidatos[i].value || candidatos[i].getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').toLowerCase();
      if (!exato && texto === procura) exato = candidatos[i];
      // entre os que contêm o texto, o mais específico (texto mais curto), não o primeiro do DOM
      if (texto.indexOf(procura) >= 0 && texto.length < tamContem) { contem = candidatos[i]; tamContem = texto.length; }
    }
    return exato || contem;
  }

  function descreverPasso(p) {
    if (p.diga) return p.diga;
    if (p.persona) { var pe = achar(personas, p.persona); return 'Troque para ' + (pe ? pe.nome : p.persona); }
    if (p.ir) return 'Abra ' + tituloDe(p.ir);
    if (p.preencher) return 'Preencha ' + Object.keys(p.preencher).join(', ');
    if (p.clicar) return 'Clique em “' + p.clicar + '”';
    if (p.ver) return 'Confira que aparece “' + p.ver + '”';
    if (p.relogio) return 'Avance o relógio ' + rotuloPasso(p.relogio);
    return 'Passo';
  }

  function renderSincrono() {
    if (caminhoAtual() !== (rotaAtual && rotaAtual.caminho)) desenhar(true);
  }

  function executarPasso(p) {
    var app = document.getElementById('app');
    var antes = erros.length;
    if (p.persona) {
      var pe = achar(personas, p.persona);
      if (!pe) return 'persona inexistente: ' + p.persona;
      history.replaceState(null, '', '#' + normalizar(pe.inicio));
      desenhar(true);
    }
    if (p.ir) { history.replaceState(null, '', '#' + normalizar(p.ir)); desenhar(true); }
    if (p.preencher) {
      var nomes = Object.keys(p.preencher);
      for (var i = 0; i < nomes.length; i++) {
        var campo = app.querySelector('[name="' + CSS.escape(nomes[i]) + '"]');
        if (!campo) return 'campo "' + nomes[i] + '" não existe nesta tela';
        var v = p.preencher[nomes[i]];
        if (campo.type === 'checkbox') campo.checked = !!v;
        else if (campo.type === 'radio') {
          var r = app.querySelector('[name="' + CSS.escape(nomes[i]) + '"][value="' + CSS.escape(String(v)) + '"]');
          if (!r) return 'opção "' + v + '" não existe em "' + nomes[i] + '"';
          r.checked = true;
          campo = r;
        } else campo.value = v;
        campo.dispatchEvent(new Event('input', { bubbles: true }));
        campo.dispatchEvent(new Event('change', { bubbles: true }));
        renderSincrono();
      }
    }
    if (p.clicar) {
      var el = acharClicavel(p.clicar);
      if (!el) return 'não achei “' + p.clicar + '” na tela ' + caminhoAtual();
      if (el.disabled) return '“' + p.clicar + '” está desabilitado';
      var form = el.form || (el.type === 'submit' ? el.closest('form') : null);
      if (form && (el.type === 'submit' || (el.tagName === 'BUTTON' && !el.getAttribute('type'))) && !form.checkValidity()) {
        var invalido = form.querySelector(':invalid');
        return 'o formulário não passou na validação (campo "' + (invalido ? invalido.name || invalido.id : '?') + '")';
      }
      el.click();
      renderSincrono();
    }
    if (p.relogio) { Proto.avancarRelogio(p.relogio); salvar(); desenhar(false); }
    if (p.ver) {
      var texto = (app.innerText || '').replace(/\s+/g, ' ').toLowerCase();
      if (texto.indexOf(String(p.ver).replace(/\s+/g, ' ').toLowerCase()) < 0) return 'esperava ver “' + p.ver + '” em ' + caminhoAtual();
    }
    if (erros.length > antes) return erros[erros.length - 1].onde + ': ' + erros[erros.length - 1].msg;
    return '';
  }

  function prepararRoteiro(r) {
    reiniciar(r.cenario || '');
    var c = r.cenario ? achar(cenarios, r.cenario) : null;
    var inicio = (c && inicioDoCenario(c)) || '';
    if (inicio) { history.replaceState(null, '', '#' + inicio); desenhar(true); }
  }

  function rodarRoteiroSincrono(id) {
    var r = achar(roteiros, id);
    if (!r) return { ok: false, passo: 0, erro: 'roteiro inexistente: ' + id };
    prepararRoteiro(r);
    for (var i = 0; i < r.passos.length; i++) {
      var falha;
      try { falha = executarPasso(r.passos[i]); } catch (e) { falha = e.message; }
      if (falha) return { ok: false, passo: i + 1, descricao: descreverPasso(r.passos[i]), erro: falha };
    }
    return { ok: true };
  }

  function faixa(html, tipo) {
    var f = document.querySelector('.proto-faixa');
    if (!html) { if (f) f.remove(); return; }
    if (!f) { f = document.createElement('div'); f.className = 'proto-faixa'; document.body.appendChild(f); }
    f.className = 'proto-faixa' + (tipo ? ' proto-faixa-' + tipo : '');
    f.innerHTML = html;
  }

  function tocarRoteiro(id) {
    var r = achar(roteiros, id);
    if (!r) return;
    if (tocando) clearTimeout(tocando.timer);
    prepararRoteiro(r);
    tocando = { r: r, i: 0, timer: null };
    var proximo = function () {
      if (!tocando) return;
      var i = tocando.i;
      if (i >= r.passos.length) {
        faixa('<b>' + esc(r.nome) + '</b> · roteiro concluído <button type="button" data-proto="fechar-faixa">Fechar</button>', 'ok');
        tocando = null;
        return;
      }
      var p = r.passos[i];
      faixa('<b>' + esc(r.nome) + '</b> · passo ' + (i + 1) + ' de ' + r.passos.length + ': ' + esc(descreverPasso(p)) +
        ' <button type="button" data-proto="parar-roteiro">Parar</button>');
      var alvo = p.clicar ? acharClicavel(p.clicar) : null;
      if (alvo) { alvo.classList.add('proto-alvo'); alvo.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      tocando.timer = setTimeout(function () {
        if (!tocando) return;
        var falha;
        try { falha = executarPasso(p); } catch (e) { falha = e.message; }
        salvar();
        if (falha) {
          faixa('<b>' + esc(r.nome) + '</b> · o passo ' + (i + 1) + ' falhou: ' + esc(falha) + ' <button type="button" data-proto="fechar-faixa">Fechar</button>', 'erro');
          tocando = null;
          return;
        }
        tocando.i++;
        tocando.timer = setTimeout(proximo, 900);
      }, alvo ? 1100 : 700);
    };
    proximo();
  }

  // ---------- barra do protótipo ----------

  function historiasDaTela(t) {
    return historias.filter(function (h) { return t && h.telas.indexOf(t.caminho) >= 0; });
  }

  function formatarAgora() {
    return Proto.agora().toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }

  function opcao(valor, rotulo, atual) {
    return '<option value="' + esc(valor) + '"' + (valor === atual ? ' selected' : '') + '>' + esc(rotulo) + '</option>';
  }

  function desenharBarra() {
    var barra = document.querySelector('.proto-barra');
    if (!barra) {
      barra = document.createElement('div');
      barra.className = 'proto-barra';
      barra.setAttribute('role', 'toolbar');
      barra.setAttribute('aria-label', 'Controles do protótipo');
      document.body.appendChild(barra);
    }
    var t = rotaAtual && rotaAtual.tela;
    if (ui.minimizada) {
      barra.innerHTML = '<button type="button" class="proto-selo" data-proto="minimizar" title="Mostrar controles (Alt+P)">PROTÓTIPO</button>';
      desenharPainelHistorias();
      return;
    }
    var personaAtual = t && achar(personas, t.persona) ? t.persona : '';
    var nHist = historiasDaTela(t).length;
    var nBast = (Proto.estado._bastidores || []).length;
    var h = '<span class="proto-selo" title="' + esc(cfg.nome) + '">PROTÓTIPO</span>';
    if (personas.length) {
      h += '<label class="proto-campo"><span>Ver como</span><select data-proto="persona">' +
        (personaAtual ? '' : '<option value="" selected>Escolha…</option>') +
        personas.map(function (p) { return opcao(p.id, p.nome, personaAtual); }).join('') +
        '</select></label>';
    }
    if (cenarios.length) {
      h += '<label class="proto-campo"><span>Cenário</span><select data-proto="cenario">' + opcao('', 'Normal', ui.cenario) +
        cenarios.map(function (c) { return opcao(c.id, c.nome, ui.cenario); }).join('') + '</select></label>';
    }
    h += '<label class="proto-campo"><span>Tela</span><select data-proto="forma">' +
      opcao('auto', 'Auto', ui.forma) + opcao('celular', 'Celular', ui.forma) + opcao('desktop', 'Desktop', ui.forma) +
      '</select></label>';
    if (cfg.agora || Proto.estado._agora) {
      h += '<span class="proto-relogio" title="Relógio simulado do protótipo">' + esc(formatarAgora()) + '</span>' +
        (cfg.passosRelogio || []).map(function (m) {
          return '<button type="button" data-proto="relogio" data-min="' + m + '" title="Avança o relógio simulado">' + rotuloPasso(m) + '</button>';
        }).join('');
    }
    h += '<button type="button" data-proto="historias" class="' + (ui.historias ? 'proto-ativo' : '') + '" title="Histórias da spec nesta tela">Histórias <b>' + nHist + '</b></button>';
    h += '<a href="#/_bastidores" title="E-mails, convites e avisos que o sistema enviaria">Bastidores <b>' + nBast + '</b></a>';
    h += '<a href="#/_mapa">Mapa</a>';
    h += '<button type="button" data-proto="reiniciar" title="Volta aos dados iniciais">Reiniciar</button>';
    h += '<button type="button" data-proto="minimizar" title="Esconder (Alt+P)" aria-label="Esconder controles">–</button>';
    barra.innerHTML = h;
    desenharPainelHistorias();
  }

  function desenharPainelHistorias() {
    var painel = document.querySelector('.proto-historias');
    if (!ui.historias || ui.minimizada) { if (painel) painel.remove(); return; }
    if (!painel) {
      painel = document.createElement('aside');
      painel.className = 'proto-historias';
      document.body.appendChild(painel);
    }
    var t = rotaAtual && rotaAtual.tela;
    var lista = historiasDaTela(t);
    painel.innerHTML = '<header><strong>Histórias nesta tela</strong><button type="button" data-proto="historias" aria-label="Fechar">×</button></header>' +
      (lista.length ? lista.map(function (x) {
        return '<div class="proto-hist"><span class="proto-hist-id">#' + esc(x.id) + '</span> ' + esc(x.texto) +
          (x.como ? '<div class="proto-hist-como">' + esc(x.como) + '</div>' : '') +
          (x.status !== 'coberta' ? '<div class="proto-status proto-status-' + esc(x.status) + '">' + esc(x.status) + (x.motivo ? ': ' + esc(x.motivo) : '') + '</div>' : '') +
          '</div>';
      }).join('') : '<p class="proto-vazio">Nenhuma história ligada a esta tela.</p>');
  }

  function ligarBarra() {
    document.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-proto]');
      if (!b || b.tagName === 'SELECT') return;
      var o = b.getAttribute('data-proto');
      if (o === 'minimizar') { ui.minimizada = !ui.minimizada; salvar(); atualizarCorpo(); desenharBarra(); }
      else if (o === 'historias') { ui.historias = !ui.historias; salvar(); desenharBarra(); }
      else if (o === 'reiniciar') { reiniciar(''); Proto.toast('Dados reiniciados.', 'info'); desenhar(true); }
      else if (o === 'relogio') {
        bastidoresDaAcao = [];
        Proto.avancarRelogio(Number(b.getAttribute('data-min')) || 60);
        var itens = bastidoresDaAcao;
        bastidoresDaAcao = null;
        salvar();
        desenhar(false);
        Proto.toast('Relógio: <b>' + esc(formatarAgora()) + '</b>', 'info');
        avisarBastidores(itens);
      }
      else if (o === 'parar-roteiro') { if (tocando) clearTimeout(tocando.timer); tocando = null; faixa(''); }
      else if (o === 'fechar-faixa') { faixa(''); }
    });
    document.addEventListener('change', function (ev) {
      var s = ev.target.closest('select[data-proto]');
      if (!s) return;
      var o = s.getAttribute('data-proto');
      if (o === 'persona') { var p = achar(personas, s.value); if (p) Proto.ir(p.inicio); }
      else if (o === 'cenario') { rodarCenario(s.value); }
      else if (o === 'forma') { ui.forma = s.value; salvar(); atualizarCorpo(); }
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.altKey && ev.code === 'KeyP') {
        ev.preventDefault();
        ui.minimizada = !ui.minimizada;
        salvar();
        atualizarCorpo();
        desenharBarra();
      }
    });
  }

  function rodarCenario(id) {
    reiniciar(id);
    var c = achar(cenarios, id);
    var t = rotaAtual && rotaAtual.tela;
    var destino = inicioDoCenario(c) || (t && t.caminho.indexOf('/_') !== 0 ? rotaAtual.caminho : (personas[0] ? personas[0].inicio : cfg.inicio));
    Proto.ir(destino);
    Proto.toast(c ? 'Cenário: <b>' + esc(c.nome) + '</b>' : 'Estado normal.', 'info');
  }

  // ---------- telas internas: mapa e bastidores ----------

  function linkHistoria(h) {
    if (h.status === 'fora') return '<span class="proto-suave">—</span>';
    var destino = h.link || (h.tela && h.tela.indexOf('/:') < 0 ? h.tela : '');
    var partes = [];
    if (h.roteiro) {
      var r = achar(roteiros, h.roteiro);
      partes.push('<button type="button" class="proto-link" data-acao="_proto:tocar" data-roteiro="' + esc(h.roteiro) + '">▶ ' + esc(r ? r.nome : h.roteiro) + '</button>');
    }
    if (h.cenario) {
      var c = achar(cenarios, h.cenario);
      partes.push('<button type="button" class="proto-link" data-acao="_proto:abrir" data-cenario="' + esc(h.cenario) + '" data-caminho="' + esc(destino) + '">' +
        esc(c ? c.nome : h.cenario) + '</button>');
    } else if (destino) {
      partes.push('<a href="#' + esc(destino) + '">' + esc(tituloDe(destino)) + '</a>');
    }
    if (!partes.length) partes.push('<span class="proto-suave">' + esc(tituloDe(h.tela)) + ' (abre a partir de outra tela)</span>');
    return partes.join('<br>');
  }

  function tituloDe(caminho) {
    var r = casar(normalizar(caminho || ''));
    return r && r.tela.titulo ? r.tela.titulo : caminho;
  }

  function telaMapa() {
    var cont = { coberta: 0, parcial: 0, fora: 0 };
    historias.forEach(function (h) { cont[h.status] = (cont[h.status] || 0) + 1; });
    var h = '<div class="proto-pagina">';
    h += '<header class="proto-cab"><span class="proto-selo">PROTÓTIPO</span><h1>' + esc(cfg.nome) + '</h1>' +
      (cfg.descricao ? '<p>' + esc(cfg.descricao) + '</p>' : '') +
      '<p class="proto-suave">Nada aqui é real. Os dados são falsos e nada é enviado. Use a barra escura no rodapé para trocar de persona, rodar cenários, ver a tela no tamanho de celular e abrir os Bastidores, onde aparecem os e-mails, convites e avisos que o sistema enviaria.</p></header>';

    if (roteiros.length) {
      h += '<section><h2>Roteiros</h2><p class="proto-suave">Aperte "Assistir" e o protótipo faz o caminho sozinho, passo a passo. Ou siga os passos você mesmo.</p><div class="proto-lista">';
      roteiros.forEach(function (r) {
        h += '<div class="proto-linha proto-roteiro"><div><strong>' + esc(r.nome) + '</strong>' + (r.descricao ? '<div class="proto-suave">' + esc(r.descricao) + '</div>' : '') +
          '<ol>' + r.passos.map(function (p) { return '<li>' + esc(descreverPasso(p)) + '</li>'; }).join('') + '</ol></div>' +
          '<button type="button" class="proto-botao" data-acao="_proto:tocar" data-roteiro="' + esc(r.id) + '">▶ Assistir</button></div>';
      });
      h += '</div></section>';
    }

    h += '<section><h2>Personas e telas</h2><div class="proto-grade">';
    personas.forEach(function (p) {
      var dela = telas.filter(function (t) { return t.persona === p.id; });
      h += '<div class="proto-cartao"><h3>' + esc(p.nome) + '</h3>' + (p.descricao ? '<p class="proto-suave">' + esc(p.descricao) + '</p>' : '') +
        '<a class="proto-botao" href="#' + esc(p.inicio) + '">Entrar como ' + esc(p.nome) + '</a><ul>' +
        dela.map(function (t) {
          return '<li>' + (t.caminho.indexOf('/:') < 0 ? '<a href="#' + esc(t.caminho) + '">' + esc(t.titulo || t.caminho) + '</a>' :
            esc(t.titulo || t.caminho) + ' <span class="proto-suave">(abre a partir de outra tela)</span>') + '</li>';
        }).join('') + '</ul></div>';
    });
    h += '</div></section>';

    if (cfg.simulado && cfg.simulado.length) {
      h += '<section><h2>O que é simulado</h2><ul>' + cfg.simulado.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></section>';
    }

    if (cenarios.length) {
      h += '<section><h2>Cenários</h2><p class="proto-suave">Cada cenário reinicia os dados e monta uma situação da spec.</p><div class="proto-lista">';
      cenarios.forEach(function (c) {
        h += '<div class="proto-linha"><div><strong>' + esc(c.nome) + '</strong>' + (c.descricao ? '<div class="proto-suave">' + esc(c.descricao) + '</div>' : '') + '</div>' +
          '<button type="button" class="proto-botao" data-acao="_proto:abrir" data-cenario="' + esc(c.id) + '" data-caminho="">Rodar</button></div>';
      });
      h += '</div></section>';
    }

    h += '<section><h2>Cobertura da spec</h2><p><b>' + historias.length + '</b> histórias: ' + cont.coberta + ' cobertas, ' + (cont.parcial || 0) + ' parciais, ' + (cont.fora || 0) + ' fora do protótipo.</p>';
    h += '<div class="proto-tabela-wrap"><table class="proto-tabela"><thead><tr><th>#</th><th>História</th><th>Onde ver</th><th>Como demonstrar</th></tr></thead><tbody>';
    historias.forEach(function (x) {
      h += '<tr class="proto-tr-' + esc(x.status) + '"><td>' + esc(x.id) + '</td><td>' + esc(x.texto) +
        (x.status !== 'coberta' ? ' <span class="proto-status proto-status-' + esc(x.status) + '">' + esc(x.status) + '</span>' : '') +
        '</td><td>' + linkHistoria(x) + '</td><td>' + esc(x.status === 'fora' ? x.motivo : x.como + (x.status === 'parcial' && x.motivo ? ' (parcial: ' + x.motivo + ')' : '')) + '</td></tr>';
    });
    h += '</tbody></table></div></section>';

    if (lacunas.length) {
      var ordenadas = lacunas.filter(function (l) { return l.impacto === 'alto'; }).concat(lacunas.filter(function (l) { return l.impacto !== 'alto'; }));
      h += '<section><h2>Lacunas da spec</h2><p class="proto-suave">Perguntas que a spec não respondia. O protótipo decidiu algo para seguir; revise e leve a resposta para a spec.</p><ol>' +
        ordenadas.map(function (l) {
          return '<li>' + (l.impacto === 'alto' ? '<span class="proto-status proto-status-alto">impacto alto</span> ' : '') + esc(l.texto) +
            (l.onde ? ' <span class="proto-suave">(' + esc(tituloDe(l.onde)) + ')</span>' : '') + '</li>';
        }).join('') + '</ol></section>';
    }
    return h + '</div>';
  }

  function telaBastidores(ctx) {
    var todos = (Proto.estado._bastidores || []).slice().reverse();
    var tipos = [];
    todos.forEach(function (b) { if (tipos.indexOf(b.tipo) < 0) tipos.push(b.tipo); });
    var filtro = ctx.query.tipo || '';
    var lista = filtro ? todos.filter(function (b) { return b.tipo === filtro; }) : todos;
    var h = '<div class="proto-pagina"><header class="proto-cab"><span class="proto-selo">PROTÓTIPO</span><h1>Bastidores</h1>' +
      '<p class="proto-suave">Tudo o que o sistema faria fora da tela: e-mails, convites de agenda, notificações, webhooks e rotinas. Nada disso é enviado de verdade.</p></header>';
    if (tipos.length > 1) {
      h += '<nav class="proto-filtros"><a href="#/_bastidores" class="' + (filtro ? '' : 'proto-ativo') + '">Todos</a>' +
        tipos.map(function (t) { return '<a href="#/_bastidores?tipo=' + encodeURIComponent(t) + '" class="' + (t === filtro ? 'proto-ativo' : '') + '">' + esc(t) + '</a>'; }).join('') + '</nav>';
    }
    if (!lista.length) {
      h += '<p class="proto-vazio">Nada aconteceu ainda. Faça alguma coisa nas telas (marcar, cancelar, aprovar) e volte aqui.</p>';
    }
    lista.forEach(function (b) {
      h += '<article class="proto-evento"><div class="proto-evento-cab"><span class="proto-toast-tipo">' + esc(b.tipo) + '</span><strong>' + esc(b.titulo) + '</strong>' +
        '<span class="proto-suave">' + esc(new Date(b.quando).toLocaleString('pt-BR')) + '</span></div>' +
        (b.para ? '<div class="proto-suave">Para: ' + esc(b.para) + '</div>' : '') +
        (b.corpo ? '<div class="proto-evento-corpo">' + b.corpo + '</div>' : '') + '</article>';
    });
    return h + '</div>';
  }

  function registrarInternas() {
    Proto.tela('/_mapa', { titulo: 'Mapa do protótipo', persona: '_proto', render: telaMapa });
    Proto.tela('/_bastidores', { titulo: 'Bastidores', persona: '_proto', render: telaBastidores });
    acoes['_proto:abrir'] = function (ctx) {
      var d = ctx.dados || {};
      if (d.cenario !== undefined) reiniciar(d.cenario);
      var c = d.cenario ? achar(cenarios, d.cenario) : null;
      if (c) Proto.toast('Cenário: <b>' + esc(c.nome) + '</b>', 'info');
      Proto.ir(d.caminho || inicioDoCenario(c) || (personas[0] ? personas[0].inicio : cfg.inicio));
    };
    acoes['_proto:tocar'] = function (ctx) { setTimeout(function () { tocarRoteiro(ctx.dados.roteiro); }, 0); };
  }

  // ---------- validação ----------

  function validar() {
    personas.forEach(function (p) {
      if (!casar(normalizar(p.inicio))) registrarErro('a persona "' + p.id + '" começa numa tela inexistente', new Error(p.inicio));
    });
    telas.forEach(function (t) {
      if (t.persona && t.persona !== '_proto' && !achar(personas, t.persona)) registrarErro('tela com persona desconhecida', new Error(t.caminho + ' → ' + t.persona));
    });
    cenarios.forEach(function (c) {
      if (c.inicio && typeof c.inicio === 'string' && !casar(normalizar(c.inicio))) registrarErro('o cenário "' + c.id + '" começa numa tela inexistente', new Error(c.inicio));
    });
    roteiros.forEach(function (r) {
      if (r.cenario && !achar(cenarios, r.cenario)) registrarErro('roteiro usa cenário inexistente', new Error(r.id + ' → ' + r.cenario));
      if (!r.passos.length) registrarErro('roteiro sem passos', new Error(r.id));
      r.passos.forEach(function (p, i) {
        var chaves = ['ir', 'persona', 'preencher', 'clicar', 'ver', 'relogio'].filter(function (k) { return p[k] !== undefined; });
        if (!chaves.length) registrarErro('passo de roteiro sem ação', new Error(r.id + ' passo ' + (i + 1)));
        if (p.ir && !casar(normalizar(p.ir))) registrarErro('roteiro vai para tela inexistente', new Error(r.id + ' passo ' + (i + 1) + ' → ' + p.ir));
        if (p.persona && !achar(personas, p.persona)) registrarErro('roteiro usa persona inexistente', new Error(r.id + ' → ' + p.persona));
      });
    });
    var vistos = {};
    historias.forEach(function (h) {
      if (vistos[h.id]) registrarErro('história duplicada', new Error(h.id));
      vistos[h.id] = true;
      if (['coberta', 'parcial', 'fora'].indexOf(h.status) < 0) registrarErro('status de história inválido', new Error(h.id + ' → ' + h.status));
      if (h.status === 'fora') {
        if (!h.motivo) registrarErro('história fora do protótipo sem motivo', new Error(h.id));
        return;
      }
      if (!h.telas.length) registrarErro('história sem tela', new Error(h.id));
      h.telas.forEach(function (t) {
        if (!telas.some(function (x) { return x.caminho === t; })) registrarErro('história aponta para tela inexistente', new Error(h.id + ' → ' + t));
      });
      if (h.link && !casar(h.link)) registrarErro('link da história não abre nenhuma tela', new Error(h.id + ' → ' + h.link));
      if (h.cenario && !achar(cenarios, h.cenario)) registrarErro('história usa cenário inexistente', new Error(h.id + ' → ' + h.cenario));
      if (h.roteiro && !achar(roteiros, h.roteiro)) registrarErro('história usa roteiro inexistente', new Error(h.id + ' → ' + h.roteiro));
      if (!h.como) registrarErro('história sem "como" demonstrar', new Error(h.id));
      if (h.status === 'parcial' && !h.motivo) registrarErro('história parcial sem motivo', new Error(h.id));
    });
  }

  // ---------- início ----------

  Proto.iniciar = function () {
    if (pronto) return;
    registrarInternas();
    cfg.inicio = normalizar(cfg.inicio);
    validar();
    try { assinaturaAtual = hash(JSON.stringify(novoEstado()) + '|' + cenarios.map(function (c) { return c.id; }).join(',')); } catch (e) { assinaturaAtual = 'x'; }
    if (!carregar()) reiniciar('');
    if (!location.hash) history.replaceState(null, '', '#' + cfg.inicio);
    ligarEventos();
    ligarBarra();
    window.addEventListener('hashchange', function () { desenhar(true); });
    pronto = true;
    desenhar(true);
  };

  // ---------- usado pelo verificador (scripts/verificar.mjs) ----------

  Proto._relatorio = function () {
    return {
      pronto: pronto,
      nome: cfg.nome,
      inicio: cfg.inicio,
      telas: telas.map(function (t) { return { caminho: t.caminho, titulo: t.titulo, persona: t.persona, celular: !!t.celular }; }),
      acoes: Object.keys(acoes),
      personas: personas.map(function (p) { return { id: p.id, nome: p.nome, inicio: normalizar(p.inicio) }; }),
      cenarios: cenarios.map(function (c) { return { id: c.id, nome: c.nome }; }),
      roteiros: roteiros.map(function (r) { return { id: r.id, nome: r.nome, passos: r.passos.length }; }),
      historias: historias.map(function (h) { return { id: h.id, status: h.status, telas: h.telas, link: h.link, cenario: h.cenario, roteiro: h.roteiro }; }),
      lacunas: lacunas.length,
      lacunasAltas: lacunas.filter(function (l) { return l.impacto === 'alto'; }).length,
      erros: erros.slice()
    };
  };
  Proto._erros = erros;
  Proto._toasts = function () { return totalToasts; };
  Proto._existe = function (c) { return !!casar(normalizar(c)); };
  Proto._padrao = function (c) { var r = casar(normalizar(c)); return r ? r.tela.caminho : null; };
  Proto._reiniciar = function (cenarioId) { reiniciar(cenarioId || ''); };
  Proto._inicioCenario = function (id) { reiniciar(id); return inicioDoCenario(achar(cenarios, id)); };
  Proto._forma = function (f) { ui.forma = f; atualizarCorpo(); };
  Proto._abrir = function (c) { history.replaceState(null, '', '#' + normalizar(c)); desenhar(true); };
  Proto._rodarRoteiro = rodarRoteiroSincrono;
})();
