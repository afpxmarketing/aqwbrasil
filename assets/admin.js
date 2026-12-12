// Painel admin do AQWBRASIL.
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var conteudo = $('[data-conteudo]');
  var nf = new Intl.NumberFormat('pt-BR');
  var dt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  var dataBR = function (s) { if (!s) return '—'; var d = new Date(String(s).replace(' ', 'T')); return isNaN(d) ? s : dt.format(d); };

  function api(acao, dados, extra) {
    var url = '/api/admin.php?acao=' + acao + (extra || '');
    return fetch(url, dados === undefined ? { credentials: 'same-origin' } : {
      method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-aqwbr': '1' }, body: JSON.stringify(dados),
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) { var e = new Error(d.erro || 'Erro ' + r.status); e.dados = d; e.status = r.status; throw e; } return d; }); });
  }
  function conta(acao, dados) {
    return fetch('/api/conta.php?acao=' + acao, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-aqwbr': '1' }, body: JSON.stringify(dados) })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.erro || 'Erro'); return d; }); });
  }
  function toast(t) { var el = $('[data-toast]'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { el.hidden = true; }, 3500); }

  // h('tag.classe', {atributos}, filhos...) — monta elementos sem innerHTML
  function h(sel, attrs) {
    var p = sel.split('.'), el = document.createElement(p[0] || 'div');
    if (p.length > 1) el.className = p.slice(1).join(' ');
    var filhos = Array.prototype.slice.call(arguments, 2);
    if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { filhos.unshift(attrs); attrs = null; }
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), attrs[k]);
      else if (k === 'html') { /* não usado */ }
      else if (attrs[k] !== null && attrs[k] !== undefined && attrs[k] !== false) el.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    });
    (function add(lista) { lista.forEach(function (f) { if (f === null || f === undefined || f === false) return; if (Array.isArray(f)) return add(f); el.appendChild(f instanceof Node ? f : document.createTextNode(String(f))); }); })(filhos);
    return el;
  }
  function topo(titulo, sub, direita) { return h('div.topo-aba', h('div', h('h1', titulo), sub ? h('p.sutil', sub) : null), direita || null); }
  function kpi(rotulo, valor, alerta) { return h('div.kpi' + (alerta ? '.alerta' : ''), h('b', typeof valor === 'number' ? nf.format(valor) : valor), h('span', rotulo)); }
  function tabela(colunas, linhas, vazio) {
    if (!linhas.length) return h('p.vazio', vazio || 'Nada por aqui ainda.');
    return h('div.rolar', h('table', h('thead', h('tr', colunas.map(function (c) { return h('th' + (c.num ? '.num' : ''), c.t); }))),
      h('tbody', linhas.map(function (l) { return h('tr', colunas.map(function (c) { var v = c.v(l); return h('td' + (c.num ? '.num' : ''), v instanceof Node ? v : (v === null || v === undefined || v === '' ? '—' : String(v))); })); }))));
  }
  function barras(lista, chave, valor) {
    var max = Math.max.apply(null, lista.map(function (x) { return +x[valor]; }).concat([1]));
    return tabela([
      { t: chave === 'caminho' || chave === 'chave' ? 'Item' : chave, v: function (x) { return x.chave || x.caminho || x.tipo || '(direto)'; } },
      { t: 'Total', num: true, v: function (x) { return h('span.barra-h', h('i', { style: 'width:' + Math.round(+x[valor] * 90 / max) + 'px' }), nf.format(+x[valor])); } },
    ], lista);
  }
  // Gráfico de linha/área simples em SVG
  function grafico(series, cores) {
    var W = 640, H = 200, P = 28, n = series[0].dados.length;
    var max = Math.max.apply(null, series.reduce(function (a, s) { return a.concat(s.dados.map(function (d) { return d.n; })); }, [1]));
    var x = function (i) { return P + i * (W - P * 2) / Math.max(1, n - 1); }, y = function (v) { return H - P - v * (H - P * 2) / max; };
    var ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('class', 'grafico'); svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', series.map(function (s) { return s.nome; }).join(' e '));
    var el = function (tag, a) { var e = document.createElementNS(ns, tag); Object.keys(a).forEach(function (k) { e.setAttribute(k, a[k]); }); svg.appendChild(e); return e; };
    [0, 0.5, 1].forEach(function (f) { var v = Math.round(max * f); el('line', { x1: P, x2: W - P, y1: y(v), y2: y(v), stroke: '#2a2533' }); var t = el('text', { x: 2, y: y(v) + 4 }); t.textContent = nf.format(v); });
    series.forEach(function (s, k) {
      var pts = s.dados.map(function (d, i) { return x(i) + ',' + y(d.n); }).join(' ');
      if (k === 0) el('polygon', { points: P + ',' + (H - P) + ' ' + pts + ' ' + x(n - 1) + ',' + (H - P), fill: cores[k], opacity: .12 });
      el('polyline', { points: pts, fill: 'none', stroke: cores[k], 'stroke-width': 2.2, 'stroke-linejoin': 'round' });
    });
    [0, Math.floor((n - 1) / 2), n - 1].forEach(function (i) { var t = el('text', { x: x(i) - 14, y: H - 6 }); t.textContent = series[0].dados[i].dia.slice(5).split('-').reverse().join('/'); });
    return h('div', svg, h('p.sutil', series.map(function (s, k) { return h('span', { style: 'color:' + cores[k] + ';margin-right:14px' }, '● ' + s.nome); })));
  }
  function carregandoTela() { conteudo.replaceChildren(h('p.vazio', 'Carregando…')); }
  function erroTela(e) {
    conteudo.replaceChildren(h('div.cartao', h('h2', 'Não foi possível carregar'), h('p', e.message),
      e.dados && e.dados.semToken ? h('p', h('button.prim', { onclick: function () { abrir('config'); } }, 'Abrir Configurações')) : null));
  }

  // ---------- Abas ----------
  var abas = {
    geral: function () {
      return api('resumo').then(function (d) {
        var k = d.kpis;
        $('[data-bolha-den]').hidden = !k.denunciasAbertas; $('[data-bolha-den]').textContent = k.denunciasAbertas;
        conteudo.replaceChildren(
          topo('Visão geral', 'Atualizado agora. Cron das notificações: ' + dataBR(d.cronUltimo), h('button', { onclick: function () { abrir('geral'); } }, 'Atualizar')),
          h('div.kpis', kpi('online agora', k.online), kpi('visitantes hoje', k.visitantesHoje), kpi('páginas vistas hoje', k.paginasHoje), kpi('visitantes (7 dias)', k.visitantes7),
            kpi('páginas vistas (30 dias)', k.paginas30), kpi('cadastros', k.cadastros), kpi('novos cadastros (7 dias)', k.cadastros7), kpi('e-mails confirmados', k.confirmados),
            kpi('mensagens no chat hoje', k.mensagensHoje), kpi('denúncias abertas', k.denunciasAbertas, k.denunciasAbertas > 0), kpi('inscritos em notificações', k.pushInscritos),
            kpi('jogadores no ranking', k.ranking), kpi('votos na enquete hoje', k.votosHoje), kpi('partidas de AQWdle hoje', k.aqwdleHoje)),
          h('div.grade2',
            h('div.cartao', h('h2', 'Visitantes e páginas vistas (30 dias)'), grafico([{ nome: 'visitantes', dados: d.visitantes }, { nome: 'páginas vistas', dados: d.paginas }], ['#E4B94E', '#39D8FF'])),
            h('div.cartao', h('h2', 'Novos cadastros (30 dias)'), grafico([{ nome: 'cadastros', dados: d.cadastrosSerie }], ['#5FE3A1']))),
          h('div.cartao', h('h2', 'Últimos cadastros'), tabela([
            { t: 'Usuário', v: function (u) { return u.usuario; } }, { t: 'Jogos', v: function (u) { return u.jogos; } },
            { t: 'E-mail', v: function (u) { return h('span.tag' + (+u.confirmado ? '.ok' : ''), +u.confirmado ? 'confirmado' : 'pendente'); } },
            { t: 'Quando', v: function (u) { return dataBR(u.criado); } }], d.ultimosCadastros, 'Ninguém se cadastrou ainda.')));
      });
    },

    trafego: function (dias) {
      dias = dias || 30;
      return api('trafego', undefined, '&dias=' + dias).then(function (d) {
        var seletor = h('select', { onchange: function () { carregandoTela(); abas.trafego(+this.value).catch(erroTela); } },
          [7, 30, 90, 365].map(function (n) { return h('option', { value: n, selected: n === dias }, 'Últimos ' + n + ' dias'); }));
        conteudo.replaceChildren(
          topo('Tráfego', 'Contador próprio do site (sem cookies). O Google Analytics continua no ar em paralelo.', seletor),
          h('div.cartao', { style: 'margin-bottom:16px' }, h('h2', 'Visitantes e páginas vistas'), grafico([{ nome: 'visitantes', dados: d.visitantes }, { nome: 'páginas vistas', dados: d.paginas }], ['#E4B94E', '#39D8FF'])),
          h('div.grade2',
            h('div.cartao', h('h2', 'Agora (últimos 5 minutos)'), tabela([{ t: 'Página', v: function (x) { return h('a', { href: x.caminho, target: '_blank' }, x.caminho); } }, { t: 'Pessoas', num: true, v: function (x) { return x.v; } }], d.agora, 'Ninguém no site neste momento.')),
            h('div.cartao', h('h2', 'Aparelhos'), barras(d.dispositivos, 'chave', 'n'))),
          h('div.grade2',
            h('div.cartao', h('h2', 'Páginas mais vistas'), tabela([
              { t: 'Página', v: function (x) { return h('a', { href: x.chave, target: '_blank' }, x.chave); } },
              { t: 'Vistas', num: true, v: function (x) { return nf.format(x.n); } }, { t: 'Visitantes', num: true, v: function (x) { return nf.format(x.v); } }], d.topPaginas)),
            h('div.cartao', h('h2', 'De onde vêm (sites de origem)'), barras(d.topReferencias, 'chave', 'n'))),
          h('div.grade2',
            h('div.cartao', h('h2', 'Campanhas (utm)'), barras(d.utm, 'chave', 'n')),
            h('div.cartao', h('h2', 'Horário dos acessos'), barras(d.horas.map(function (x) { return { chave: String(x.h).padStart(2, '0') + 'h', n: x.n }; }), 'chave', 'n'))),
          h('div.grade2',
            h('div.cartao', h('h2', 'Eventos do site'), barras(d.eventos.map(function (x) { return { chave: x.tipo, n: x.n }; }), 'chave', 'n')),
            h('div.cartao', h('h2', 'O que buscam na busca do site'), barras(d.buscas, 'chave', 'n'))));
      });
    },

    cadastros: function (busca, pagina, filtro) {
      busca = busca || ''; pagina = pagina || 1; filtro = filtro || '';
      return api('usuarios', undefined, '&busca=' + encodeURIComponent(busca) + '&pagina=' + pagina + '&filtro=' + filtro).then(function (d) {
        var campo = h('input', { type: 'search', placeholder: 'Buscar por usuário, e-mail, telefone ou nick', value: busca });
        var sel = h('select', h('option', { value: '' }, 'Todos'), h('option', { value: 'pendentes', selected: filtro === 'pendentes' }, 'E-mail pendente'), h('option', { value: 'banidos', selected: filtro === 'banidos' }, 'Suspensos'));
        var form = h('form.filtros', { onsubmit: function (e) { e.preventDefault(); abas.cadastros(campo.value, 1, sel.value).catch(erroTela); } }, campo, sel, h('button', { type: 'submit' }, 'Filtrar'),
          h('a', { href: '/api/admin.php?acao=exportar_usuarios' }, h('button', { type: 'button' }, 'Exportar CSV')));
        function op(u, dados, msg) { return function () { if (msg && !confirm(msg)) return; dados.id = u.id; api('usuario_acao', dados).then(function () { toast('Feito.'); abas.cadastros(busca, pagina, filtro); }).catch(function (e) { toast(e.message); }); }; }
        var paginas = Math.ceil(d.total / 50);
        conteudo.replaceChildren(topo('Cadastros', nf.format(d.total) + ' conta(s). Dados pessoais: use só para administrar a comunidade (LGPD).'), form,
          h('div.cartao', tabela([
            { t: 'Usuário', v: function (u) { return h('div', h('b', u.usuario), ' ', u.papel !== 'player' ? h('span.tag.ouro', u.papel) : null); } },
            { t: 'Contato', v: function (u) { return h('div', u.email, h('br'), h('span.sutil', u.telefone || 'sem telefone')); } },
            { t: 'Jogos e nicks', v: function (u) { return h('div', u.jogos.split(',').filter(Boolean).map(function (j) { var n = u['nick_' + j]; return h('span.tag', j + (n ? ': ' + n : '')); })); } },
            { t: 'Situação', v: function (u) {
              var ban = u.banido_ate && new Date(u.banido_ate.replace(' ', 'T')) > new Date();
              return h('div', h('span.tag' + (u.confirmado ? '.ok' : ''), u.confirmado ? 'confirmado' : 'pendente'), ban ? h('span.tag.ruim', 'suspenso até ' + dataBR(u.banido_ate)) : null);
            } },
            { t: 'Msgs', num: true, v: function (u) { return u.mensagens; } },
            { t: 'Criado / visto', v: function (u) { return h('div', dataBR(u.criado), h('br'), h('span.sutil', dataBR(u.ultimo_acesso))); } },
            { t: 'Ações', v: function (u) {
              return h('div.acoes',
                !u.confirmado ? h('button.mini', { onclick: op(u, { op: 'confirmar' }) }, 'Confirmar') : null,
                u.banido_ate && new Date(u.banido_ate.replace(' ', 'T')) > new Date() ? h('button.mini', { onclick: op(u, { op: 'desbanir' }) }, 'Tirar suspensão')
                  : h('button.mini', { onclick: function () { var dias = prompt('Suspender por quantos dias?', '7'); if (!dias) return; var motivo = prompt('Motivo (aparece para o jogador):', 'Desrespeito às regras do bate-papo') || ''; op(u, { op: 'banir', dias: +dias, motivo: motivo })(); } }, 'Suspender'),
                h('select', { onchange: function () { if (this.value) op(u, { op: 'papel', papel: this.value }, 'Mudar o papel de ' + u.usuario + ' para ' + this.value + '?')(); } },
                  h('option', { value: '' }, 'Papel…'), h('option', { value: 'player' }, 'player'), h('option', { value: 'mod' }, 'moderador'), h('option', { value: 'admin' }, 'admin')),
                h('button.mini.perigo', { onclick: op(u, { op: 'excluir' }, 'Excluir a conta de ' + u.usuario + ' para sempre?') }, 'Excluir'));
            } }], d.usuarios, 'Nenhum cadastro encontrado.')),
          paginas > 1 ? h('div.filtros', { style: 'margin-top:12px' }, pagina > 1 ? h('button', { onclick: function () { abas.cadastros(busca, pagina - 1, filtro); } }, '‹ Anterior') : null,
            h('span.sutil', 'Página ' + pagina + ' de ' + paginas), pagina < paginas ? h('button', { onclick: function () { abas.cadastros(busca, pagina + 1, filtro); } }, 'Próxima ›') : null) : null);
      });
    },

    chat: function (sala, busca) {
      sala = sala || ''; busca = busca || '';
      return api('chat', undefined, '&sala=' + sala + '&busca=' + encodeURIComponent(busca)).then(function (d) {
        function op(id, o, msg) { return function () { if (msg && !confirm(msg)) return; api('chat_acao', { id: id, op: o }).then(function () { toast('Feito.'); abas.chat(sala, busca); }); }; }
        function suspender(uid, nome) { return function () { var dias = prompt('Suspender ' + nome + ' por quantos dias?', '7'); if (!dias) return; api('usuario_acao', { id: uid, op: 'banir', dias: +dias, motivo: prompt('Motivo:', 'Desrespeito às regras do bate-papo') || '' }).then(function () { toast(nome + ' suspenso.'); }); }; }
        var campo = h('input', { type: 'search', placeholder: 'Buscar texto ou usuário', value: busca });
        var sel = h('select', ['', 'geral', 'aqw', 'aq3d', 'infinity'].map(function (s) { return h('option', { value: s, selected: s === sala }, s ? '#' + s : 'Todas as salas'); }));
        conteudo.replaceChildren(topo('Chat e denúncias', 'Mensagens com 3 denúncias somem sozinhas até você revisar.'),
          h('div.cartao', { style: 'margin-bottom:16px' }, h('h2', 'Denúncias abertas (' + d.denuncias.length + ')'), tabela([
            { t: 'Mensagem', v: function (x) { return h('div', h('b', x.usuario), ' em #' + x.sala + ': ', x.texto, x.oculto ? h('span.tag.ruim', 'oculta') : null); } },
            { t: 'Denúncias', num: true, v: function (x) { return x.n; } }, { t: 'Motivos', v: function (x) { return x.motivos; } }, { t: 'Última', v: function (x) { return dataBR(x.ultimo); } },
            { t: 'Ações', v: function (x) { return h('div.acoes', h('button.mini', { onclick: op(x.mensagem_id, 'resolver') }, 'Está ok'), h('button.mini', { onclick: op(x.mensagem_id, 'ocultar') }, 'Ocultar'), h('button.mini.perigo', { onclick: suspender(x.usuario_id, x.usuario) }, 'Suspender autor')); } }],
            d.denuncias, 'Nenhuma denúncia aberta.')),
          h('form.filtros', { onsubmit: function (e) { e.preventDefault(); abas.chat(sel.value, campo.value); } }, campo, sel, h('button', { type: 'submit' }, 'Filtrar')),
          h('div.cartao', tabela([
            { t: 'Quando', v: function (m) { return dataBR(m.criado); } }, { t: 'Sala', v: function (m) { return '#' + m.sala; } }, { t: 'Usuário', v: function (m) { return m.usuario; } },
            { t: 'Mensagem', v: function (m) { return h('div', m.texto, m.oculto ? h('span.tag.ruim', 'oculta: ' + (m.motivo_oculto || '')) : null, +m.denuncias ? h('span.tag.ouro', m.denuncias + ' denúncia(s)') : null); } },
            { t: 'Ações', v: function (m) { return h('div.acoes', m.oculto ? h('button.mini', { onclick: op(m.id, 'restaurar') }, 'Restaurar') : h('button.mini', { onclick: op(m.id, 'ocultar') }, 'Ocultar'), h('button.mini.perigo', { onclick: op(m.id, 'apagar', 'Apagar a mensagem para sempre?') }, 'Apagar'), h('button.mini', { onclick: suspender(m.usuario_id, m.usuario) }, 'Suspender')); } }],
            d.mensagens, 'Nenhuma mensagem ainda.')));
      });
    },

    conteudo: function (tipo) {
      tipo = tipo || 'noticias';
      return api('conteudo_listar', undefined, '&tipo=' + tipo).then(function (d) {
        var area = h('div.cartao', h('p.vazio', 'Escolha um arquivo na lista ao lado, ou crie um novo.'));
        var lista = h('div.lista-arq');
        var busca = h('input', { type: 'search', placeholder: 'Filtrar arquivos', oninput: function () { var q = this.value.toLowerCase(); $$('button', lista).forEach(function (b) { b.hidden = b.textContent.toLowerCase().indexOf(q) < 0; }); } });
        function abrirArq(arq, botao) {
          $$('button', lista).forEach(function (b) { b.classList.remove('ativo'); }); if (botao) botao.classList.add('ativo');
          area.replaceChildren(h('p.vazio', 'Abrindo…'));
          api('conteudo_obter', undefined, '&caminho=' + encodeURIComponent(arq.caminho)).then(function (a) { editor(a.caminho, a.texto, a.sha); }).catch(function (e) { area.replaceChildren(h('p.erro', e.message)); });
        }
        function flag(texto, chave, valor) {
          var re = new RegExp('^' + chave + ': .*\\n', 'm');
          texto = texto.replace(re, '');
          return valor ? texto.replace(/^---\n/, '---\n' + chave + ': true\n') : texto;
        }
        function editor(caminho, texto, sha) {
          var ta = h('textarea.md', { spellcheck: 'true' }); ta.value = texto;
          var msg = h('input', { placeholder: 'Resumo da alteração (opcional)', style: 'flex:1' });
          var oculto = /^oculto: true$/m.test(texto), destaque = /^destaque: true$/m.test(texto);
          var url = (caminho.indexOf('/guias/') > 0 ? '/guias/' : '/noticias/') + caminho.split('/').pop().replace(/\.md$/, '') + '/';
          function salvar(novoTexto, resumo) {
            return api('conteudo_salvar', { caminho: caminho, texto: novoTexto, sha: sha, mensagem: resumo }).then(function (r) { sha = r.sha; ta.value = novoTexto; toast('Salvo! O site atualiza sozinho em 3 a 5 minutos.'); });
          }
          area.replaceChildren(
            h('div.filtros', h('b', caminho.split('/').pop()), sha ? h('a', { href: url, target: '_blank' }, 'ver no site') : h('span.tag.ouro', 'novo'),
              oculto ? h('span.tag.ruim', 'oculto') : null, destaque ? h('span.tag.ouro', 'destaque') : null),
            ta,
            h('div.filtros', { style: 'margin-top:10px' }, msg,
              h('button.prim', { onclick: function () { salvar(ta.value, msg.value || null).catch(function (e) { toast(e.message); }); } }, 'Salvar e publicar'),
              sha ? h('button', { onclick: function () { salvar(flag(ta.value, 'oculto', !oculto), oculto ? 'mostra de novo' : 'oculta').then(function () { abrirArq({ caminho: caminho }); }).catch(function (e) { toast(e.message); }); } }, oculto ? 'Mostrar no site' : 'Ocultar do site') : null,
              sha ? h('button', { onclick: function () { salvar(flag(ta.value, 'destaque', !destaque), destaque ? 'tira destaque' : 'destaca').then(function () { abrirArq({ caminho: caminho }); }).catch(function (e) { toast(e.message); }); } }, destaque ? 'Tirar destaque' : (tipo === 'noticias' ? 'Fixar como manchete' : 'Destacar')) : null,
              sha ? h('button.perigo', { onclick: function () { if (!confirm('Apagar ' + caminho + ' do site? Dá para recuperar pelo histórico do GitHub.')) return; api('conteudo_apagar', { caminho: caminho, sha: sha }).then(function () { toast('Apagado.'); abas.conteudo(tipo); }).catch(function (e) { toast(e.message); }); } }, 'Apagar') : null),
            h('p.sutil', 'O texto começa com o cabeçalho entre linhas ---: título, descrição, tags e outros campos. Depois vem a matéria em Markdown: ## para subtítulos, **negrito**, - para listas e ![legenda](endereço) para imagens.'));
        }
        function novo() {
          var slug = prompt('Endereço da página (só letras minúsculas, números e hífens). Ex.: aqw-evento-de-natal-2026');
          if (!slug) return;
          slug = slug.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
          var agora = new Date().toISOString();
          var caminho, modelo;
          if (tipo === 'noticias') {
            caminho = 'src/content/noticias/' + agora.slice(0, 10) + '-' + slug + '.md';
            modelo = '---\ntitulo: "Título da notícia"\ndescricao: "Resumo de 140 a 160 caracteres com as palavras que o jogador buscaria."\ndata: "' + agora + '"\njogo: "aqw"\nfonteUrl: "https://www.aq.com/"\nfonteTitulo: "Título do post oficial"\ntags: ["aqw"]\nfaq: []\n---\n\nPrimeiro parágrafo: o que aconteceu, em qual jogo e por que importa.\n\n## Subtítulo\n\nTexto.\n\n## O que isso muda pra você\n\nDica do Ldonator.\n';
          } else {
            caminho = 'src/content/guias/' + slug + '.md';
            modelo = '---\ntitulo: "Título do guia"\ndescricao: "Resumo de 140 a 160 caracteres."\ncategoria: "dicas"\njogo: "aqw"\npublicado: "' + agora + '"\natualizado: "' + agora + '"\nnivel: "Iniciante"\ntags: ["aqw"]\nfaq: []\nfontes: []\n---\n\nIntrodução do guia.\n\n## Passo a passo\n\n1. Primeiro passo.\n\n## Dica do Ldonator\n\nTexto.\n';
          }
          editor(caminho, modelo, null);
        }
        d.arquivos.forEach(function (a) { var b = h('button', { onclick: function () { abrirArq(a, b); } }, a.nome.replace(/\.md$/, '')); lista.appendChild(b); });
        conteudo.replaceChildren(
          topo('Conteúdo', 'Edite, oculte, destaque, apague ou crie matérias e guias. Cada gravação vira um commit no GitHub e o site se atualiza sozinho.',
            h('div.acoes', h('button' + (tipo === 'noticias' ? '.prim' : ''), { onclick: function () { abas.conteudo('noticias').catch(erroTela); } }, 'Notícias'),
              h('button' + (tipo === 'guias' ? '.prim' : ''), { onclick: function () { abas.conteudo('guias').catch(erroTela); } }, 'Guias'),
              h('button', { onclick: novo }, '+ Novo'))),
          h('div.editor', h('div.cartao', busca, h('p.sutil', d.arquivos.length + ' arquivo(s)'), lista), area));
      });
    },

    ranking: function () {
      return api('ranking').then(function (d) {
        conteudo.replaceChildren(topo('Ranking', d.jogadores.length + ' personagem(ns). Atualizados sozinhos pela character page oficial.'),
          h('div.cartao', tabela([
            { t: '#', num: true, v: function (j) { return d.jogadores.indexOf(j) + 1; } },
            { t: 'Personagem', v: function (j) { return h('a', { href: 'https://account.aq.com/CharPage?id=' + encodeURIComponent(j.nome), target: '_blank' }, j.nome); } },
            { t: 'Badges', num: true, v: function (j) { return j.badges; } }, { t: 'Nível', num: true, v: function (j) { return j.nivel; } },
            { t: 'Classe', v: function (j) { return j.classe; } }, { t: 'Guild', v: function (j) { return j.guild; } },
            { t: 'Atualizado', v: function (j) { return h('span', dataBR(j.atualizado), +j.falhas ? h('span.tag.ruim', j.falhas + ' falha(s)') : null); } },
            { t: '', v: function (j) { return h('button.mini.perigo', { onclick: function () { if (confirm('Tirar ' + j.nome + ' do ranking?')) api('ranking_remover', { id: j.id }).then(function () { toast('Removido.'); abas.ranking(); }); } }, 'Remover'); } }],
            d.jogadores, 'Ninguém no ranking ainda.')));
      });
    },

    enquetes: function () {
      return api('enquetes').then(function (d) {
        conteudo.replaceChildren(topo('Enquetes', d.banco + ' perguntas no rodízio (arquivo public/dados/enquetes.json). Resultados dos últimos 60 dias.'),
          d.dias.length ? h('div.grade2', d.dias.map(function (e) {
            return h('div.cartao.enq', h('p.sutil', e.dia.split('-').reverse().join('/') + ' · ' + nf.format(e.total) + ' voto(s)'), h('h2', e.pergunta),
              e.opcoes.map(function (o, i) { var v = e.votos[i] || 0, pct = e.total ? Math.round(v * 100 / e.total) : 0; return h('div.op', h('div', h('i', { style: 'width:' + pct + '%' }), h('span', o)), h('span.sutil', pct + '% (' + v + ')')); }));
          })) : h('p.vazio', 'Nenhum voto ainda.'));
      });
    },

    push: function () {
      return api('push_stats').then(function (d) {
        var form = h('form.cartao', { style: 'display:flex;flex-direction:column;gap:10px;margin-bottom:16px', onsubmit: function (e) {
          e.preventDefault(); var b = form.querySelector('button'); b.disabled = true;
          api('push_enviar', { titulo: form.titulo.value, corpo: form.corpo.value, url: form.url.value, publico: form.publico.value })
            .then(function (r) { toast('Enviado para ' + r.enviados + ' pessoa(s).'); abas.push(); }).catch(function (e) { toast(e.message); }).finally(function () { b.disabled = false; });
        } },
          h('h2', 'Enviar notificação agora'),
          h('label', 'Título', h('input', { name: 'titulo', maxlength: 120, required: true, placeholder: 'Ex.: Evento novo no AQW hoje!' })),
          h('label', 'Texto', h('input', { name: 'corpo', maxlength: 180, required: true })),
          h('label', 'Link (do site)', h('input', { name: 'url', value: '/', required: true })),
          h('label', 'Para quem', h('select', { name: 'publico' }, h('option', { value: 'todos' }, 'Todos os inscritos'), h('option', { value: 'noticias' }, 'Quem quer notícias'), h('option', { value: 'guias' }, 'Quem quer guias'), h('option', { value: 'videos' }, 'Quem quer vídeos'))),
          h('button.prim', { type: 'submit' }, 'Enviar'));
        conteudo.replaceChildren(topo('Notificações push', 'Notícias, guias e vídeos novos são avisados sozinhos pelo cron a cada 10 minutos.'),
          !d.biblioteca ? h('div.cartao', { style: 'margin-bottom:16px;border-color:#6b2f2f' }, 'A biblioteca de envio ainda não está instalada no servidor (Robôs → "Bibliotecas PHP").') : null,
          h('div.kpis', kpi('inscritos', d.inscritos), kpi('querem notícias', d.prefs.noticias), kpi('querem guias', d.prefs.guias), kpi('querem vídeos', d.prefs.videos)),
          h('div.grade2', form, h('div.cartao', h('h2', 'Novos inscritos (30 dias)'), grafico([{ nome: 'inscritos', dados: d.serie }], ['#39D8FF']))),
          h('div.cartao', h('h2', 'Últimos envios'), tabela([{ t: 'Quando', v: function (x) { return dataBR(x.criado); } }, { t: 'Tipo', v: function (x) { return x.tipo; } },
            { t: 'Título', v: function (x) { return h('a', { href: x.url, target: '_blank' }, x.titulo); } }, { t: 'Entregues', num: true, v: function (x) { return x.enviados; } }, { t: 'Falhas', num: true, v: function (x) { return x.falhas; } }], d.envios, 'Nenhum envio ainda.')));
      });
    },

    robos: function () {
      return api('robos').then(function (d) {
        function rodar(wf, nome) { return function () { api('robos_rodar', { workflow: wf }).then(function () { toast(nome + ' disparado. Atualize em 1 minuto.'); }).catch(function (e) { toast(e.message); }); }; }
        conteudo.replaceChildren(topo('Robôs', 'Execuções recentes no GitHub Actions.', h('button', { onclick: function () { abas.robos(); } }, 'Atualizar')),
          h('div.cartao', { style: 'margin-bottom:16px' }, h('h2', 'Rodar agora'), h('div.acoes',
            h('button', { onclick: rodar('robo.yml', 'Robô de notícias') }, 'Notícias e vídeos'), h('button', { onclick: rodar('guias.yml', 'Robô de guias') }, 'Guias'),
            h('button', { onclick: rodar('capas.yml', 'Capas e imagens') }, 'Capas e imagens'), h('button', { onclick: rodar('aqwdle.yml', 'AQWdle') }, 'Base do AQWdle'),
            h('button', { onclick: rodar('relogio.yml', 'Relógio') }, 'Religar o relógio'),
            h('button', { onclick: function () { api('rodar_cron', {}).then(function (r) { toast('Cron rodou: ' + ((r.resultado && r.resultado.novos) || 0) + ' novidade(s).'); }).catch(function (e) { toast(e.message); }); } }, 'Rodar cron das notificações'))),
          h('div.cartao', tabela([{ t: 'Robô', v: function (x) { return h('a', { href: x.url, target: '_blank' }, x.nome); } }, { t: 'Gatilho', v: function (x) { return x.evento; } },
            { t: 'Resultado', v: function (x) { return h('span.tag' + (x.resultado === 'success' ? '.ok' : x.resultado === 'failure' ? '.ruim' : ''), x.resultado || x.status); } },
            { t: 'Quando', v: function (x) { return dataBR(x.criado); } }], d.execucoes)));
      });
    },

    config: function () {
      return api('config').then(function (d) {
        var tk = h('input', { type: 'password', placeholder: 'github_pat_…', autocomplete: 'off', style: 'flex:1' });
        conteudo.replaceChildren(topo('Configurações'),
          h('div.grade2',
            h('div.cartao', h('h2', 'Token do GitHub (gestão de conteúdo e robôs)'),
              h('p', d.githubToken ? h('span.tag.ok', 'configurado: ' + d.githubToken) : h('span.tag.ruim', 'não configurado')),
              h('p.sutil', 'Crie em github.com → Settings → Developer settings → Fine-grained tokens. Repositório: só afpxmarketing/aqwbrasil. Permissões: Contents (Read and write) e Actions (Read and write). O token fica guardado só no servidor.'),
              h('form.filtros', { onsubmit: function (e) { e.preventDefault(); api('config_github', { token: tk.value }).then(function () { toast('Token salvo e testado.'); abas.config(); }).catch(function (e) { toast(e.message); }); } }, tk, h('button.prim', { type: 'submit' }, 'Salvar'))),
            h('div.cartao', h('h2', 'Sistema'), tabela([{ t: 'Item', v: function (x) { return x[0]; } }, { t: 'Situação', v: function (x) { return x[1]; } }], [
              ['E-mail (confirmação e senha)', h('span.tag' + (d.emailConfigurado ? '.ok' : '.ruim'), d.emailConfigurado ? 'configurado: ' + d.emailRemetente : 'sem caixa de e-mail (usando envio simples do servidor)')],
              ['Notificações push', h('span.tag' + (d.pushConfigurado ? '.ok' : '.ruim'), d.pushConfigurado ? 'chaves configuradas' : 'sem chaves')],
              ['Bibliotecas PHP', h('span.tag' + (d.bibliotecas ? '.ok' : '.ruim'), d.bibliotecas ? 'instaladas' : 'faltando')],
              ['Versão do PHP', d.php], ['Último cron', dataBR(d.cronUltimo)]]),
              h('div.acoes', { style: 'margin-top:10px' }, h('button', { onclick: function () { api('testar_email', {}).then(function () { toast('E-mail de teste enviado para você.'); }).catch(function (e) { toast(e.message); }); } }, 'Enviar e-mail de teste')))),
          h('div.cartao', h('h2', 'Registro de ações do painel'), tabela([{ t: 'Quando', v: function (x) { return dataBR(x.criado); } }, { t: 'Quem', v: function (x) { return x.usuario; } }, { t: 'Ação', v: function (x) { return x.acao; } }, { t: 'Alvo', v: function (x) { return x.alvo; } }], d.log, 'Nada registrado ainda.')));
      });
    },
  };

  function abrir(nome) {
    $$('[data-aba]').forEach(function (b) { if (b.dataset.aba === nome) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    history.replaceState(null, '', '#' + nome);
    carregandoTela();
    abas[nome]().catch(function (e) { if (e.status === 403 || e.status === 401) return iniciar(); erroTela(e); });
  }
  $$('[data-aba]').forEach(function (b) { b.addEventListener('click', function () { abrir(b.dataset.aba); }); });

  // ---------- Acesso ----------
  function iniciar() {
    fetch('/api/admin.php?acao=status', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (s) {
      var setup = new URLSearchParams(location.search).get('setup');
      if (s.admin) {
        $('[data-acesso]').hidden = true; $('[data-painel]').hidden = false;
        $('[data-quem]').textContent = 'Logado como ' + s.usuario;
        var aba = location.hash.slice(1); abrir(abas[aba] ? aba : 'geral');
        return;
      }
      $('[data-acesso]').hidden = false; $('[data-painel]').hidden = true;
      $('[data-setup]').hidden = !(setup && !s.existeAdmin);
      $('[data-login]').hidden = !!(setup && !s.existeAdmin);
      if (s.logado && !s.admin) $('[data-login] .erro').textContent = 'Sua conta (' + s.usuario + ') não é admin.';
    }).catch(function () { document.body.textContent = 'O painel não carregou. Tente de novo em instantes.'; });
  }
  $('[data-login]').addEventListener('submit', function (e) {
    e.preventDefault(); var f = e.target;
    conta('entrar', { login: f.login.value, senha: f.senha.value }).then(iniciar).catch(function (er) { $('.erro', f).textContent = er.message; });
  });
  $('[data-setup]').addEventListener('submit', function (e) {
    e.preventDefault(); var f = e.target;
    api('setup', { token: new URLSearchParams(location.search).get('setup'), usuario: f.usuario.value, email: f.email.value, senha: f.senha.value })
      .then(function () { history.replaceState(null, '', '/admin/'); iniciar(); }).catch(function (er) { $('.erro', f).textContent = er.message; });
  });
  iniciar();
})();
