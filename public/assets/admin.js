// Painel admin do AQWBRASIL — v2 (dados, gestão e rankings num lugar só).
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var conteudo = $('[data-conteudo]');
  var nf = new Intl.NumberFormat('pt-BR');
  var nf1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
  var dt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  var reduzir = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var COR = { ouro: '#E4B94E', laranja: '#FF7135', azul: '#39D8FF', verde: '#5FE3A1', roxo: '#B98CFF', rosa: '#FF6B9A', amarelo: '#FFCF57', cinza: '#7d7489' };
  var MOVEL = window.matchMedia('(max-width:700px)'); // celular: tabelas viram cartões e gráficos usam escala própria
  var PALETA = [COR.ouro, COR.azul, COR.laranja, COR.verde, COR.roxo, COR.rosa, COR.amarelo, '#7FB2FF', COR.cinza];
  var estado = { dias: +(localStorage.getItem('adm_dias') || 30), aba: 'geral', usuario: '', pulso: null };

  function data(s) { if (!s) return null; var d = new Date(String(s).replace(' ', 'T')); return isNaN(d) ? null : d; }
  function dataBR(s) { var d = data(s); return d ? dt.format(d) : (s || '—'); }
  function diaBR(s) { return s ? String(s).slice(0, 10).split('-').reverse().join('/') : '—'; }
  function relativo(s) {
    var d = data(s); if (!d) return '—';
    var seg = Math.round((Date.now() - d.getTime()) / 1000);
    if (seg < 0) { seg = -seg; if (seg < 3600) return 'em ' + Math.round(seg / 60) + ' min'; if (seg < 86400) return 'em ' + Math.round(seg / 3600) + ' h'; return 'em ' + Math.round(seg / 86400) + ' d'; }
    if (seg < 60) return 'agora'; if (seg < 3600) return 'há ' + Math.floor(seg / 60) + ' min'; if (seg < 86400) return 'há ' + Math.floor(seg / 3600) + ' h';
    if (seg < 86400 * 30) return 'há ' + Math.floor(seg / 86400) + ' d'; return diaBR(s);
  }
  function pct(a, b) { return b ? Math.round(a * 1000 / b) / 10 : 0; }
  function soma(lista, k) { return lista.reduce(function (a, x) { return a + (+(k ? x[k] : x) || 0); }, 0); }
  function slugTitulo(c) { var s = String(c).split('/').filter(Boolean).pop() || c; return s.replace(/^\d{4}-\d{2}-\d{2}-/, '').replace(/-/g, ' ').replace(/^./, function (m) { return m.toUpperCase(); }); }

  function api(acao, dados, extra) {
    var url = '/api/admin.php?acao=' + acao + (extra || '');
    return fetch(url, dados === undefined ? { credentials: 'same-origin' } : {
      method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-aqwbr': '1' }, body: JSON.stringify(dados),
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) { var e = new Error(d.erro || 'Erro ' + r.status); e.dados = d; e.status = r.status; throw e; } return d; }); });
  }
  function conta(acao, dados) {
    return fetch('/api/conta.php?acao=' + acao, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-aqwbr': '1' }, body: JSON.stringify(dados || {}) })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.erro || 'Erro'); return d; }); });
  }

  // h('tag.classe', {atributos}, filhos...) — monta elementos sem innerHTML
  function h(sel, attrs) {
    var p = sel.split('.'), el = document.createElement(p[0] || 'div');
    if (p.length > 1) el.className = p.slice(1).join(' ');
    var filhos = Array.prototype.slice.call(arguments, 2);
    if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { filhos.unshift(attrs); attrs = null; }
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'style' && typeof v === 'object') Object.keys(v).forEach(function (s) { el.style.setProperty(s, v[s]); });
      else if (k === 'value') el.value = v;
      else if (v !== null && v !== undefined && v !== false) el.setAttribute(k, v === true ? '' : v);
    });
    (function add(lista) { lista.forEach(function (f) { if (f === null || f === undefined || f === false) return; if (Array.isArray(f)) return add(f); el.appendChild(f instanceof Node ? f : document.createTextNode(String(f))); }); })(filhos);
    return el;
  }
  // Troca o conteúdo de um elemento. O replaceChildren nativo transforma lista em
  // "[object HTMLDivElement]" e null em "null"; aqui listas são abertas e vazios, ignorados.
  function preencher(el) {
    var nos = Array.prototype.slice.call(arguments, 1).flat(Infinity).filter(function (f) { return f !== null && f !== undefined && f !== false; });
    el.replaceChildren.apply(el, nos);
  }
  var NS = 'http://www.w3.org/2000/svg';
  function s(tag, a, filhos) { var e = document.createElementNS(NS, tag); Object.keys(a || {}).forEach(function (k) { if (a[k] !== null && a[k] !== undefined) e.setAttribute(k, a[k]); }); (filhos || []).forEach(function (f) { if (f) e.appendChild(f); }); return e; }

  // ---------- Ícones (traço simples, 24x24) ----------
  var ICONES = {
    geral: 'M3 13h8V3H3zM13 21h8v-8h-8zM3 21h8v-6H3zM13 11h8V3h-8z',
    trafego: 'M3 3v18h18M7 15l4-4 3 3 6-6M20 8v-3h-3',
    desempenho: 'M4 19V9M10 19V5M16 19v-7M22 19H2',
    engajamento: 'M12 21s-7-4.4-9.3-9A5.3 5.3 0 0 1 12 6.5 5.3 5.3 0 0 1 21.3 12C19 16.6 12 21 12 21z',
    avaliador: 'M12 2l3 6.5 7 1-5 4.8 1.2 7L12 18l-6.2 3.3L7 14.3 2 9.5l7-1z',
    rankings: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3',
    conteudo: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5',
    cadastros: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
    chat: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
    avisos: 'M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13',
    enquetes: 'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9',
    push: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
    robos: 'M12 8V4H8M4 12a8 8 0 0 1 8-8M8 12h.01M16 12h.01M6 16h12a2 2 0 0 0 2-2v-4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v4a2 2 0 0 0 2 2zM9 20h6',
    config: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
    busca: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
    atualizar: 'M23 4v6h-6M1 20v-6h6M3.5 9a9 9 0 0 1 14.8-3.4L23 10M1 14l4.7 4.4A9 9 0 0 0 20.5 15',
    menu: 'M3 12h18M3 6h18M3 18h18',
    fechar: 'M18 6L6 18M6 6l12 12',
    sair: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
    externo: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3',
    baixar: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
    mais: 'M12 5v14M5 12h14',
    lixo: 'M3 6h18M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2',
    olho: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    play: 'M5 3l14 9-14 9z',
    alerta: 'M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01',
    seta: 'M9 18l6-6-6-6',
    coroa: 'M2 18h20L19 7l-5 5-2-7-2 7-5-5z',
    sino: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9',
    raio: 'M13 2L3 14h9l-1 8 10-12h-9z',
    globo: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20',
    recolher: 'M11 17l-5-5 5-5M18 17l-5-5 5-5',
  };
  function icone(nome, tam) {
    return s('svg', { viewBox: '0 0 24 24', width: tam || 18, height: tam || 18, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'ico' }, [s('path', { d: ICONES[nome] || ICONES.geral })]);
  }

  // ---------- Avisos rápidos (toasts) ----------
  function toast(texto, tipo) {
    var pilha = $('[data-toasts]');
    var el = h('div.toast' + (tipo ? '.' + tipo : ''), { role: 'status' }, h('i'), h('span', texto));
    pilha.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('in'); });
    setTimeout(function () { el.classList.remove('in'); el.classList.add('out'); setTimeout(function () { el.remove(); }, 400); }, tipo === 'erro' ? 6000 : 3800);
  }
  function falhou(e) { toast(e && e.message ? e.message : 'Algo deu errado.', 'erro'); }

  // ---------- Janelas (no lugar de prompt/confirm) ----------
  function janela(titulo, corpo, botoes, opcoes) {
    opcoes = opcoes || {};
    return new Promise(function (resolve) {
      var anterior = document.activeElement;
      var fundo = h('div.modal-fundo');
      var caixa = h('div.modal' + (opcoes.largo ? '.largo' : ''), { role: 'dialog', 'aria-modal': 'true', 'aria-label': titulo });
      function fechar(v) { fundo.classList.add('saindo'); document.removeEventListener('keydown', tecla); setTimeout(function () { fundo.remove(); if (anterior && anterior.focus) anterior.focus(); }, 220); resolve(v); }
      function tecla(e) { if (e.key === 'Escape') fechar(null); }
      var form = h('form', { onsubmit: function (e) { e.preventDefault(); var b = botoes.filter(function (x) { return x.principal; })[0]; if (b) fechar(b.valor === undefined ? coletar(form) : b.valor); } },
        h('div.modal-topo', h('h2', titulo), h('button.ico-btn', { type: 'button', 'aria-label': 'Fechar', onclick: function () { fechar(null); } }, icone('fechar'))),
        h('div.modal-corpo', corpo),
        h('div.modal-acoes', botoes.map(function (b) {
          return h('button' + (b.principal ? '.prim' : '') + (b.perigo ? '.perigo' : ''), { type: b.principal ? 'submit' : 'button', onclick: b.principal ? null : function () { fechar(b.valor === undefined ? null : b.valor); } }, b.texto);
        })));
      caixa.appendChild(form); fundo.appendChild(caixa);
      fundo.addEventListener('mousedown', function (e) { if (e.target === fundo) fechar(null); });
      document.addEventListener('keydown', tecla);
      document.body.appendChild(fundo);
      requestAnimationFrame(function () { fundo.classList.add('in'); var f = $('input,select,textarea', caixa) || $('.modal-acoes .prim', caixa); if (f) f.focus(); });
    });
  }
  function coletar(form) {
    var o = {};
    $$('input,select,textarea', form).forEach(function (i) { if (!i.name) return; if (i.type === 'checkbox') { if (i.dataset.multi) { o[i.name] = o[i.name] || []; if (i.checked) o[i.name].push(i.value); } else o[i.name] = i.checked; } else o[i.name] = i.value; });
    return o;
  }
  function confirmar(texto, opcoes) {
    opcoes = opcoes || {};
    return janela(opcoes.titulo || 'Confirmar', h('p', texto), [{ texto: 'Cancelar' }, { texto: opcoes.botao || 'Confirmar', principal: true, perigo: opcoes.perigo, valor: true }]).then(function (v) { return v === true; });
  }
  function campo(rotulo, attrs, dica) {
    attrs = attrs || {};
    var input = attrs.tag === 'select' ? h('select', { name: attrs.name }, (attrs.opcoes || []).map(function (o) { return h('option', { value: o[0], selected: String(o[0]) === String(attrs.value) }, o[1]); }))
      : attrs.tag === 'textarea' ? h('textarea', Object.assign({}, attrs, { tag: null }))
      : h('input', Object.assign({}, attrs, { tag: null }));
    if (attrs.tag === 'textarea' && attrs.value) input.value = attrs.value;
    return h('label.campo', h('span', rotulo), input, dica ? h('small.sutil', dica) : null);
  }

  // ---------- Animações ----------
  function contar(el, alvo, casas) {
    alvo = +alvo || 0;
    var fmt = function (v) { return casas ? nf1.format(v) : nf.format(Math.round(v)); };
    if (reduzir || alvo === 0) { el.textContent = fmt(alvo); return; }
    var ini = performance.now(), dur = 900;
    (function passo(t) { var p = Math.min(1, (t - ini) / dur), e = 1 - Math.pow(1 - p, 3); el.textContent = fmt(alvo * e); if (p < 1) requestAnimationFrame(passo); })(ini);
  }
  function numero(v, casas) { var el = h('b.num-anim', '0'); if (typeof v === 'number') setTimeout(function () { contar(el, v, casas); }, 60); else el.textContent = v; return el; }
  function escalonar(raiz) { $$('.anima', raiz || conteudo).forEach(function (el, i) { el.style.setProperty('--i', Math.min(i, 14)); }); }

  // ---------- Variação contra o período anterior ----------
  function delta(atual, antes, inverso) {
    if (antes === null || antes === undefined) return null;
    if (!antes && !atual) return h('span.delta.neutro', '—');
    if (!antes) return h('span.delta.sobe', 'novo');
    var v = Math.round((atual - antes) * 100 / antes);
    var bom = inverso ? v < 0 : v > 0;
    return h('span.delta.' + (v === 0 ? 'neutro' : bom ? 'sobe' : 'desce'), { title: 'Período anterior: ' + nf.format(antes) }, (v > 0 ? '▲ ' : v < 0 ? '▼ ' : '') + Math.abs(v) + '%');
  }

  // ---------- Gráficos ----------
  function sparkline(dados, cor) {
    var W = 120, H = 36, n = dados.length, max = Math.max.apply(null, dados.map(function (d) { return d.n; }).concat([1]));
    var pts = dados.map(function (d, i) { return [i * W / Math.max(1, n - 1), H - 3 - d.n * (H - 6) / max]; });
    var linha = pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ');
    var id = 'g' + Math.random().toString(36).slice(2, 8);
    return s('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'spark', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, [
      s('defs', {}, [s('linearGradient', { id: id, x1: 0, x2: 0, y1: 0, y2: 1 }, [s('stop', { offset: '0%', 'stop-color': cor, 'stop-opacity': .45 }), s('stop', { offset: '100%', 'stop-color': cor, 'stop-opacity': 0 })])]),
      s('polygon', { points: '0,' + H + ' ' + linha + ' ' + W + ',' + H, fill: 'url(#' + id + ')' }),
      s('polyline', { points: linha, fill: 'none', stroke: cor, 'stroke-width': 1.8, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', class: 'desenha', pathLength: 1 }),
    ]);
  }

  // Gráfico de linhas com área, eixo, legenda e dica ao passar o mouse.
  function grafico(series, opcoes) {
    opcoes = opcoes || {};
    var movel = MOVEL.matches;
    var W = movel ? 360 : 760, H = movel ? Math.round((opcoes.altura || 240) * .82) : (opcoes.altura || 240), PL = movel ? 34 : 44, PR = movel ? 8 : 14, PT = 14, PB = 30;
    var n = series[0].dados.length;
    var max = Math.max.apply(null, series.reduce(function (a, x) { return a.concat(x.dados.map(function (d) { return +d.n; })); }, [1]));
    max = Math.ceil(max * 1.1) || 1;
    var x = function (i) { return PL + i * (W - PL - PR) / Math.max(1, n - 1); }, y = function (v) { return H - PB - v * (H - PT - PB) / max; };
    var svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'grafico', role: 'img', 'aria-label': series.map(function (x) { return x.nome; }).join(', ') });
    var defs = s('defs'); svg.appendChild(defs);
    [0, .25, .5, .75, 1].forEach(function (f) { var v = Math.round(max * f); svg.appendChild(s('line', { x1: PL, x2: W - PR, y1: y(v), y2: y(v), class: 'grade' })); var t = s('text', { x: PL - 8, y: y(v) + 4, 'text-anchor': 'end' }); t.textContent = nf.format(v); svg.appendChild(t); });
    var marcas = n <= (movel ? 5 : 8) ? series[0].dados.map(function (_, i) { return i; }) : movel ? [0, Math.round((n - 1) / 2), n - 1] : [0, Math.round((n - 1) / 4), Math.round((n - 1) / 2), Math.round(3 * (n - 1) / 4), n - 1];
    marcas.forEach(function (i) { var t = s('text', { x: x(i), y: H - 8, 'text-anchor': movel && i === 0 ? 'start' : movel && i === n - 1 ? 'end' : 'middle' }); t.textContent = opcoes.rotuloX ? opcoes.rotuloX(series[0].dados[i], i) : diaBR(series[0].dados[i].dia).slice(0, 5); svg.appendChild(t); });
    series.forEach(function (se, k) {
      var cor = se.cor || PALETA[k % PALETA.length];
      var pts = se.dados.map(function (d, i) { return x(i).toFixed(1) + ',' + y(+d.n).toFixed(1); }).join(' ');
      if (se.area !== false && !se.tracejado) {
        var id = 'a' + Math.random().toString(36).slice(2, 8);
        defs.appendChild(s('linearGradient', { id: id, x1: 0, x2: 0, y1: 0, y2: 1 }, [s('stop', { offset: '0%', 'stop-color': cor, 'stop-opacity': k === 0 ? .32 : .14 }), s('stop', { offset: '100%', 'stop-color': cor, 'stop-opacity': 0 })]));
        svg.appendChild(s('polygon', { points: x(0) + ',' + (H - PB) + ' ' + pts + ' ' + x(n - 1) + ',' + (H - PB), fill: 'url(#' + id + ')', class: 'area-anim' }));
      }
      svg.appendChild(s('polyline', { points: pts, fill: 'none', stroke: cor, 'stroke-width': se.tracejado ? 1.6 : 2.4, 'stroke-dasharray': se.tracejado ? '5 5' : null, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', class: se.tracejado ? '' : 'desenha', pathLength: se.tracejado ? null : 1 }));
    });
    // Dica interativa
    var guia = s('line', { y1: PT, y2: H - PB, class: 'guia', opacity: 0 }); svg.appendChild(guia);
    var pontos = series.map(function (se, k) { var c = s('circle', { r: 4.5, fill: '#0e0c13', stroke: se.cor || PALETA[k % PALETA.length], 'stroke-width': 2.4, opacity: 0 }); svg.appendChild(c); return c; });
    var dica = h('div.dica-graf', { hidden: true });
    var caixa = h('div.graf-caixa', svg, dica);
    function mostrarDica(e) {
      var r = svg.getBoundingClientRect(), px = (e.clientX - r.left) * W / r.width;
      var i = Math.max(0, Math.min(n - 1, Math.round((px - PL) * (n - 1) / (W - PL - PR))));
      guia.setAttribute('x1', x(i)); guia.setAttribute('x2', x(i)); guia.setAttribute('opacity', 1);
      pontos.forEach(function (c, k) { c.setAttribute('cx', x(i)); c.setAttribute('cy', y(+series[k].dados[i].n)); c.setAttribute('opacity', 1); });
      var d0 = series[0].dados[i];
      preencher(dica, h('b', opcoes.rotuloDica ? opcoes.rotuloDica(d0, i) : (d0.dia ? new Date(d0.dia + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' }) : '')),
        series.map(function (se, k) { return h('div', h('i', { style: { background: se.cor || PALETA[k % PALETA.length] } }), se.nome + ': ', h('strong', nf.format(+se.dados[i].n))); }));
      dica.hidden = false;
      var lx = x(i) * r.width / W;
      var largDica = dica.offsetWidth || 170;
      dica.style.left = Math.max(0, lx + 14 + largDica > r.width ? lx - 14 - largDica : lx + 14) + 'px';
      dica.style.top = '8px';
    }
    // Ponteiro cobre mouse e dedo: no celular, tocar ou arrastar de lado mostra o dia.
    svg.addEventListener('pointermove', mostrarDica);
    svg.addEventListener('pointerdown', mostrarDica);
    svg.addEventListener('pointerleave', function () { dica.hidden = true; guia.setAttribute('opacity', 0); pontos.forEach(function (c) { c.setAttribute('opacity', 0); }); });
    var leg = opcoes.semLegenda ? null : h('div.legenda', series.map(function (se, k) {
      var total = soma(se.dados, 'n');
      return h('span', h('i', { style: { background: se.cor || PALETA[k % PALETA.length], opacity: se.tracejado ? .6 : 1 } }), se.nome, opcoes.totais === false ? null : h('b', nf.format(total)));
    }));
    return h('div.graf', caixa, leg);
  }

  // Barras horizontais com valor e porcentagem
  function barras(lista, opcoes) {
    opcoes = opcoes || {};
    if (!lista || !lista.length) return vazio(opcoes.vazio);
    var val = opcoes.valor || function (x) { return +x.n; };
    var max = Math.max.apply(null, lista.map(val).concat([1])), total = opcoes.total || soma(lista.map(val));
    return h('div.barras', lista.slice(0, opcoes.limite || 999).map(function (x, i) {
      var v = val(x), rot = opcoes.rotulo ? opcoes.rotulo(x) : (x.chave || '(direto)');
      var cor = opcoes.cor ? opcoes.cor(x, i) : (opcoes.corFixa || COR.ouro);
      return h('div.barra.anima', { title: typeof rot === 'string' ? rot : null },
        h('div.barra-rot', rot instanceof Node ? rot : h('span', rot), opcoes.extra ? opcoes.extra(x) : null),
        h('div.barra-trilho', h('i', { style: { '--w': Math.max(1.5, v * 100 / max) + '%', background: cor } })),
        h('div.barra-val', h('b', nf.format(v)), opcoes.semPct ? null : h('small', nf1.format(pct(v, total)) + '%')));
    }));
  }

  function rosca(lista, opcoes) {
    opcoes = opcoes || {};
    if (!lista.length || !soma(lista, 'n')) return vazio(opcoes.vazio);
    var total = soma(lista, 'n'), R = 52, C = 2 * Math.PI * R, acum = 0;
    var svg = s('svg', { viewBox: '0 0 140 140', class: 'rosca' });
    svg.appendChild(s('circle', { cx: 70, cy: 70, r: R, fill: 'none', stroke: '#221e2b', 'stroke-width': 18 }));
    lista.forEach(function (x, i) {
      var f = x.n / total;
      var c = s('circle', { cx: 70, cy: 70, r: R, fill: 'none', stroke: (opcoes.cores || PALETA)[i % PALETA.length], 'stroke-width': 18, 'stroke-dasharray': (f * C).toFixed(2) + ' ' + C.toFixed(2), 'stroke-dashoffset': (-acum * C).toFixed(2), transform: 'rotate(-90 70 70)', class: 'fatia' });
      c.style.setProperty('--d', (i * 90) + 'ms');
      svg.appendChild(c); acum += f;
    });
    var meio = s('text', { x: 70, y: 68, 'text-anchor': 'middle', class: 'rosca-n' }); meio.textContent = nf.format(total); svg.appendChild(meio);
    var sub = s('text', { x: 70, y: 86, 'text-anchor': 'middle', class: 'rosca-sub' }); sub.textContent = opcoes.rotulo || 'total'; svg.appendChild(sub);
    return h('div.rosca-caixa', svg, h('ul.rosca-leg', lista.map(function (x, i) { return h('li', h('i', { style: { background: (opcoes.cores || PALETA)[i % PALETA.length] } }), h('span', opcoes.nome ? opcoes.nome(x) : x.chave), h('b', nf1.format(pct(x.n, total)) + '%'), h('small', nf.format(x.n))); })));
  }

  // Colunas verticais (histograma)
  function colunas(lista, opcoes) {
    opcoes = opcoes || {};
    var max = Math.max.apply(null, lista.map(function (x) { return +x.n; }).concat([1]));
    return h('div.colunas', { style: { '--n': lista.length } }, lista.map(function (x, i) {
      return h('div.coluna', { title: x.chave + ': ' + nf.format(x.n) },
        h('small', x.n ? nf.format(x.n) : ''), h('i', { style: { '--h': Math.max(x.n ? 3 : 0, x.n * 100 / max) + '%', '--d': (i * 30) + 'ms', background: opcoes.cor ? opcoes.cor(x, i) : COR.ouro } }), h('span', x.chave));
    }));
  }

  // Mapa de calor: dia da semana x hora
  function mapaCalor(celulas) {
    var m = {}, max = 1;
    celulas.forEach(function (c) { m[c.d + '-' + c.h] = +c.n; max = Math.max(max, +c.n); });
    var nomes = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    var grade = h('div.calor');
    grade.appendChild(h('span'));
    for (var hh = 0; hh < 24; hh++) grade.appendChild(h('span.calor-h', hh % 3 === 0 ? String(hh).padStart(2, '0') : ''));
    for (var d = 0; d < 7; d++) {
      grade.appendChild(h('span.calor-d', nomes[d]));
      for (var hr = 0; hr < 24; hr++) {
        var v = m[d + '-' + hr] || 0, f = v / max;
        grade.appendChild(h('i', { title: nomes[d] + ', ' + String(hr).padStart(2, '0') + 'h: ' + nf.format(v) + ' página(s)', style: { background: v ? 'rgba(228,185,78,' + (0.08 + f * 0.92).toFixed(3) + ')' : '#1a1622', '--d': ((d * 24 + hr) * 4) + 'ms' } }));
      }
    }
    return h('div', grade, h('div.calor-escala', h('span', 'menos'), h('i'), h('span', 'mais')));
  }

  // Funil com taxa de passagem entre etapas
  function funil(etapas) {
    var max = Math.max.apply(null, etapas.map(function (e) { return e.n; }).concat([1]));
    return h('div.funil', etapas.map(function (e, i) {
      var ant = i ? etapas[i - 1].n : null;
      return h('div.funil-etapa.anima',
        h('div.funil-barra', h('i', { style: { '--w': Math.max(2, e.n * 100 / max) + '%', background: PALETA[i % PALETA.length] } }), h('span', e.etapa)),
        h('b', nf.format(e.n)),
        h('small', i ? (ant ? nf1.format(pct(e.n, ant)) + '% da etapa anterior' : '—') : '100%'));
    }));
  }

  // Tabela com ordenação por coluna e filtro
  function tabela(colunasDef, linhas, opcoes) {
    opcoes = opcoes || {};
    if (!linhas.length) return vazio(opcoes.vazio);
    var ordem = { k: -1, dir: 1 }, filtro = '', pagina = 0, porPagina = opcoes.porPagina || 0;
    var corpo = h('tbody'), rodape = h('div.tab-rodape');
    // Papéis das colunas no modo cartão (celular): seleção, posição, título, dados e ações.
    var temTit = colunasDef.some(function (c) { return c.tit; });
    var papeis = colunasDef.map(function (c, k) {
      if (c.t === '#') return 'c-pos';
      if (c.t === '') return k === 0 ? 'c-sel' : 'c-acoes';
      if (c.cls === 'msg-col') return 'c-larga';
      if (temTit ? c.tit : !colunasDef.slice(0, k).some(function (x) { return x.t && x.t !== '#'; })) return 'c-tit';
      return 'c-dado';
    });
    var cab = h('tr', colunasDef.map(function (c, k) {
      var th = h('th' + (c.num ? '.num' : '') + (c.ordem ? '.ordenavel' : ''), c.t);
      if (c.ordem) th.addEventListener('click', function () { ordem = { k: k, dir: ordem.k === k ? -ordem.dir : (c.num ? -1 : 1) }; $$('th', cab).forEach(function (x) { x.removeAttribute('data-dir'); }); th.setAttribute('data-dir', ordem.dir > 0 ? 'asc' : 'desc'); pagina = 0; desenhar(); });
      return th;
    }));
    function desenhar() {
      var lista = linhas.slice();
      if (filtro && opcoes.busca) lista = lista.filter(function (l) { return opcoes.busca(l).toLowerCase().indexOf(filtro) >= 0; });
      if (ordem.k >= 0) { var c = colunasDef[ordem.k]; lista.sort(function (a, b) { var x = c.ordem(a), y = c.ordem(b); return (x > y ? 1 : x < y ? -1 : 0) * ordem.dir; }); }
      var total = lista.length;
      if (porPagina) lista = lista.slice(pagina * porPagina, (pagina + 1) * porPagina);
      corpo.replaceChildren.apply(corpo, lista.map(function (l, i) {
        var tr = h('tr', colunasDef.map(function (c, k) { var v = c.v(l, i + pagina * porPagina); return h('td.' + papeis[k] + (c.num ? '.num' : '') + (c.cls ? '.' + c.cls : ''), c.t && c.t !== '#' ? { 'data-rot': c.t } : {}, v instanceof Node || Array.isArray(v) ? v : (v === null || v === undefined || v === '' ? '—' : String(v))); }));
        if (opcoes.aoClicar) { tr.classList.add('clicavel'); tr.addEventListener('click', function (e) { if (e.target.closest('button,a,select,input')) return; opcoes.aoClicar(l); }); }
        return tr;
      }));
      if (!lista.length) corpo.appendChild(h('tr', h('td', { colspan: colunasDef.length }, h('p.vazio', 'Nada encontrado com esse filtro.'))));
      var paginas = porPagina ? Math.ceil(total / porPagina) : 1;
      rodape.replaceChildren(h('span.sutil', nf.format(total) + ' item(ns)'), paginas <= 1 ? h('span') : h('div.paginacao',
        h('button.mini', { disabled: pagina === 0, onclick: function () { pagina--; desenhar(); } }, '‹'), h('span', (pagina + 1) + ' / ' + paginas),
        h('button.mini', { disabled: pagina >= paginas - 1, onclick: function () { pagina++; desenhar(); } }, '›')));
    }
    desenhar();
    var busca = opcoes.busca ? h('div.tab-busca', icone('busca', 16), h('input', { type: 'search', placeholder: opcoes.placeholder || 'Filtrar…', oninput: function () { filtro = this.value.toLowerCase(); pagina = 0; desenhar(); } })) : null;
    // No celular o cabeçalho some (linhas viram cartões), então a ordenação vira um seletor.
    var ordenaveis = colunasDef.map(function (c, k) { return c.ordem ? k : -1; }).filter(function (k) { return k >= 0; });
    var ordemMovel = ordenaveis.length ? h('label.ordem-movel', h('span', 'Ordenar'), h('select', { onchange: function () {
      var k = +this.value; $$('th', cab).forEach(function (x) { x.removeAttribute('data-dir'); });
      if (k < 0) ordem = { k: -1, dir: 1 }; else { ordem = { k: k, dir: colunasDef[k].num ? -1 : 1 }; cab.children[k].setAttribute('data-dir', ordem.dir > 0 ? 'asc' : 'desc'); }
      pagina = 0; desenhar();
    } }, [h('option', { value: -1 }, 'Padrão')].concat(ordenaveis.map(function (k) { return h('option', { value: k }, colunasDef[k].t); })))) : null;
    var ferramentas = busca || ordemMovel ? h('div.tab-ferramentas', busca, ordemMovel) : null;
    return h('div.tabela', ferramentas, h('div.rolar', h('table', h('thead', cab), corpo)), (porPagina || opcoes.busca) ? rodape : null);
  }

  // ---------- Peças de layout ----------
  function vazio(t) { return h('div.vazio', h('div.vazio-ico', '✦'), h('p', t || 'Nada por aqui ainda.')); }
  function cartao(titulo, corpo, opcoes) {
    opcoes = opcoes || {};
    return h('section.cartao.anima' + (opcoes.cls ? '.' + opcoes.cls : ''), opcoes.attrs || {},
      titulo ? h('header.cartao-topo', h('div', h('h2', titulo), opcoes.sub ? h('p.sutil', opcoes.sub) : null), opcoes.direita || null) : null, corpo);
  }
  function kpi(rotulo, valor, opcoes) {
    opcoes = opcoes || {};
    return h('div.kpi.anima' + (opcoes.alerta ? '.alerta' : '') + (opcoes.onclick ? '.clicavel' : ''), { style: { '--cor': opcoes.cor || COR.ouro }, onclick: opcoes.onclick || null },
      h('div.kpi-topo', opcoes.icone ? h('span.kpi-ico', icone(opcoes.icone, 16)) : null, h('span.kpi-rot', rotulo)),
      h('div.kpi-meio', numero(valor, opcoes.casas), opcoes.sufixo ? h('em', opcoes.sufixo) : null, opcoes.delta || null),
      opcoes.spark ? sparkline(opcoes.spark, opcoes.cor || COR.ouro) : opcoes.sub ? h('small.sutil', opcoes.sub) : null);
  }
  function topo(titulo, sub, direita) {
    return h('div.topo-aba.anima', h('div', h('h1', titulo), sub ? h('p.sutil', sub) : null), direita ? h('div.topo-acoes', direita) : null);
  }
  function seletorDias(recarregar) {
    return h('div.seg', [7, 14, 30, 90, 365].map(function (n) {
      return h('button' + (n === estado.dias ? '.ativo' : ''), { type: 'button', onclick: function () { estado.dias = n; localStorage.setItem('adm_dias', n); recarregar(); } }, n === 365 ? '1 ano' : n + 'd');
    }));
  }
  function abas2(lista, ativa, aoTrocar) {
    var barra = h('div.abas2', { role: 'tablist' });
    var marca = h('i.abas2-marca');
    lista.forEach(function (a) {
      var b = h('button', { type: 'button', role: 'tab', 'aria-selected': a.id === ativa ? 'true' : 'false', onclick: function () { $$('button', barra).forEach(function (x) { x.setAttribute('aria-selected', 'false'); }); b.setAttribute('aria-selected', 'true'); mover(b); aoTrocar(a.id); } },
        a.t, a.n !== undefined ? h('span.cont', nf.format(a.n)) : null);
      barra.appendChild(b);
    });
    barra.appendChild(marca);
    function mover(b) { marca.style.width = b.offsetWidth + 'px'; marca.style.transform = 'translateX(' + b.offsetLeft + 'px)'; }
    setTimeout(function () { var b = $('[aria-selected=true]', barra); if (b) mover(b); }, 30);
    window.addEventListener('resize', function () { var b = $('[aria-selected=true]', barra); if (b) mover(b); });
    return barra;
  }
  function tag(texto, tipo) { return h('span.tag' + (tipo ? '.' + tipo : ''), texto); }
  function link(caminho, texto) { return h('a.link-pag', { href: caminho, target: '_blank', rel: 'noopener', title: caminho }, texto || caminho); }
  function avatar(nome, cor, img) {
    if (img) return h('img.avatar', { src: img, alt: '', loading: 'lazy', width: 32, height: 32 });
    return h('span.avatar', { style: { '--c': cor || COR.ouro } }, String(nome || '?').slice(0, 1).toUpperCase());
  }
  function medalha(pos) { return pos <= 3 ? h('span.medalha.m' + pos, String(pos)) : h('span.pos', String(pos)); }
  function podio(top, opcoes) {
    if (!top.length) return null;
    var ordem = [top[1], top[0], top[2]].filter(Boolean);
    return h('div.podio', ordem.map(function (j) {
      var pos = top.indexOf(j) + 1;
      return h('div.podio-lugar.p' + pos, h('div.podio-avatar', avatar(j.nome, PALETA[pos - 1], j.retrato), pos === 1 ? h('span.podio-coroa', icone('coroa', 22)) : null),
        h('b', j.nome), h('small', opcoes.sub(j)), h('div.podio-bloco', h('span', String(pos)), h('em', opcoes.valor(j))));
    }));
  }
  function grade(cls) { return h('div.grade.' + (cls || 'g2'), Array.prototype.slice.call(arguments, 1)); }
  function carregandoTela() {
    conteudo.replaceChildren(h('div.esqueleto', h('div.sk.sk-titulo'), h('div.sk-kpis', [1, 2, 3, 4].map(function () { return h('div.sk.sk-kpi'); })), h('div.grade.g2', h('div.sk.sk-cartao'), h('div.sk.sk-cartao'))));
  }
  function erroTela(e) {
    conteudo.replaceChildren(h('div.erro-tela.anima', h('div.erro-ico', icone('alerta', 34)), h('h2', 'Não foi possível carregar'), h('p', e.message),
      h('div.acoes', h('button', { onclick: function () { abrir(estado.aba); } }, 'Tentar de novo'), e.dados && e.dados.semToken ? h('button.prim', { onclick: function () { abrir('config'); } }, 'Abrir Configurações') : null)));
    escalonar();
  }
  function montar() { conteudo.replaceChildren.apply(conteudo, Array.prototype.slice.call(arguments).filter(Boolean)); escalonar(); conteudo.classList.remove('entra'); void conteudo.offsetWidth; conteudo.classList.add('entra'); }

  // Rótulos amigáveis dos eventos
  var EVENTOS = { avaliacao: 'Avaliações no Avaliador', avaliacao_ranking: 'Entradas no ranking do Avaliador', compartilhar: 'Compartilhamentos', cadastro: 'Cadastros', login: 'Logins',
    conta_confirmada: 'E-mails confirmados', conta_excluida: 'Contas excluídas', push_ativado: 'Sinos ativados', push_desativado: 'Sinos desativados', push_clique: 'Cliques em notificações',
    aqwdle_jogo: 'Partidas de AQWdle', aqwdle_vitoria: 'Vitórias no AQWdle', busca: 'Buscas no site', enquete_voto: 'Votos na enquete', video_play: 'Vídeos assistidos',
    desafio_visita: 'Visitas por link de desafio', chat_msg: 'Mensagens no chat (amostra 1/20)' };
  function nomeEvento(t) { return EVENTOS[t] || t; }

  // =====================================================================
  // ABAS
  // =====================================================================
  var abas = {};

  // ---------- Visão geral ----------
  abas.geral = function () {
    return api('resumo').then(function (d) {
      var k = d.kpis, sp = d.spark, t = d.titulos || {};
      bolhaDenuncias(k.denunciasAbertas);
      var hora = new Date().getHours();
      var saud = hora < 5 ? 'Boa madrugada' : hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';
      var vivo = h('div.vivo-lista');
      function desenharVivo(lista) {
        vivo.replaceChildren.apply(vivo, lista.length ? lista.map(function (x) { return h('div.vivo-item', link(x.caminho, t[x.caminho] || (x.caminho === '/' ? 'Home' : slugTitulo(x.caminho))), h('b', x.v)); }) : [h('p.sutil', 'Ninguém navegando agora.')]);
      }
      desenharVivo(d.agora);
      var onlineEl = numero(k.online);
      var hoje = new Date().getHours();
      var horas = d.horasHoje.map(function (n, i) { return { chave: String(i).padStart(2, '0') + 'h', n: n, dia: String(i) }; });
      var media = d.horasMedia.map(function (n, i) { return { n: n, dia: String(i) }; });
      var c = function (o) { return o.v; }, a = function (o) { return o.antes; };
      montar(
        h('div.hero.anima',
          h('div', h('p.hero-sup', new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })), h('h1', saud + ', ' + estado.usuario + '!'),
            h('p.sutil', 'Hoje: ', h('b', nf.format(k.visitantesHoje)), ' visitantes (', delta(k.visitantesHoje, k.visitantesOntemAteAgora) || '', ' vs ontem até esta hora) e ', h('b', nf.format(k.paginasHoje)), ' páginas vistas.')),
          h('div.hero-vivo', h('span.pulso'), h('div', onlineEl, h('span', 'pessoas no site agora')))),
        d.alertas.length ? h('div.alertas.anima', d.alertas.map(function (al) { return h('button.alerta-item.' + al.nivel, { onclick: function () { abrir(al.aba); } }, icone(al.nivel === 'info' ? 'avisos' : 'alerta', 16), h('span', al.texto), icone('seta', 14)); })) : null,
        h('div.kpis',
          kpi('Visitas (7 dias)', c(k.visitantes7), { icone: 'globo', delta: delta(c(k.visitantes7), a(k.visitantes7)), spark: sp.visitantes, cor: COR.ouro, onclick: function () { abrir('trafego'); } }),
          kpi('Páginas vistas (7 dias)', c(k.paginas7), { icone: 'olho', delta: delta(c(k.paginas7), a(k.paginas7)), spark: sp.paginas, cor: COR.azul, onclick: function () { abrir('trafego'); } }),
          kpi('Avaliações (7 dias)', c(k.avaliacoes7), { icone: 'avaliador', delta: delta(c(k.avaliacoes7), a(k.avaliacoes7)), spark: sp.avaliacoes, cor: COR.laranja, onclick: function () { abrir('avaliador'); } }),
          kpi('Compartilhamentos (7 dias)', c(k.compart7), { icone: 'raio', delta: delta(c(k.compart7), a(k.compart7)), spark: sp.compart, cor: COR.roxo, onclick: function () { abrir('engajamento'); } }),
          kpi('Novos cadastros (7 dias)', c(k.cadastros7), { icone: 'cadastros', delta: delta(c(k.cadastros7), a(k.cadastros7)), spark: sp.cadastros, cor: COR.verde, onclick: function () { abrir('cadastros'); } }),
          kpi('Sinos ativados (7 dias)', c(k.push7), { icone: 'sino', delta: delta(c(k.push7), a(k.push7)), spark: sp.push, cor: COR.amarelo, onclick: function () { abrir('push'); } }),
          kpi('Mensagens no chat (7 dias)', c(k.chat7), { icone: 'chat', delta: delta(c(k.chat7), a(k.chat7)), spark: sp.chat, cor: COR.rosa, onclick: function () { abrir('chat'); } }),
          kpi('Partidas de AQWdle (7 dias)', c(k.aqwdle7), { icone: 'play', delta: delta(c(k.aqwdle7), a(k.aqwdle7)), spark: sp.aqwdle, cor: '#7FB2FF', onclick: function () { abrir('engajamento'); } })),
        h('div.mini-kpis.anima', [
          ['Cadastros', k.cadastros, 'cadastros'], ['E-mails confirmados', k.confirmados, 'cadastros'], ['Ativos (7 dias)', k.ativos7, 'cadastros'], ['Inscritos no sino', k.pushInscritos, 'push'],
          ['Contas avaliadas', k.avaliadas, 'avaliador'], ['No ranking do Avaliador', k.noRankingAv, 'rankings'], ['No ranking de badges', k.ranking, 'rankings'], ['Votos na enquete hoje', k.votosHoje, 'enquetes'],
          ['Denúncias abertas', k.denunciasAbertas, 'chat']].map(function (x) { return h('button.mini-kpi' + (x[0] === 'Denúncias abertas' && x[1] ? '.alerta' : ''), { onclick: function () { abrir(x[2]); } }, h('b', nf.format(x[1])), h('span', x[0])); })),
        grade('g21',
          cartao('Visitantes e páginas vistas', grafico([{ nome: 'visitantes', dados: d.visitantes, cor: COR.ouro }, { nome: 'páginas vistas', dados: d.paginas, cor: COR.azul }]), { sub: 'Últimos 30 dias, contador próprio do site' }),
          cartao('Ao vivo', h('div', vivo, h('p.sutil.vivo-nota', 'Atualiza sozinho a cada 30 segundos.')), { sub: 'Páginas abertas nos últimos 5 minutos', cls: 'vivo' })),
        grade('g2',
          cartao('Hoje, hora a hora', grafico([{ nome: 'hoje', dados: horas, cor: COR.laranja }, { nome: 'média dos 7 dias', dados: media, cor: COR.cinza, tracejado: true }],
            { altura: 200, rotuloX: function (x) { return x.dia + 'h'; }, rotuloDica: function (x) { return x.dia + 'h' + (+x.dia === hoje ? ' (agora)' : ''); }, totais: false }), { sub: 'Páginas vistas por hora comparadas com a média da semana' }),
          cartao('Páginas mais vistas hoje', barras(d.topHoje.map(function (x) { return { chave: x.caminho, n: +x.n }; }), { rotulo: function (x) { return link(x.chave, t[x.chave] || (x.chave === '/' ? 'Home' : slugTitulo(x.chave))); }, vazio: 'Ainda sem visitas hoje.' }))),
        grade('g2',
          cartao('Atividade recente', d.atividade.length ? h('ul.linha-tempo', d.atividade.map(function (e) {
            return h('li.anima', h('i', { style: { background: ({ cadastro: COR.verde, avaliacao: COR.laranja, avaliacao_ranking: COR.ouro, push_ativado: COR.amarelo, compartilhar: COR.roxo, conta_confirmada: COR.verde, aqwdle_vitoria: '#7FB2FF', desafio_visita: COR.rosa, enquete_voto: COR.azul })[e.tipo] || COR.cinza } }),
              h('div', h('b', ({ cadastro: 'Novo cadastro', avaliacao: 'Conta avaliada', avaliacao_ranking: 'Entrou no ranking do Avaliador', push_ativado: 'Sino ativado', compartilhar: 'Compartilhou', conta_confirmada: 'E-mail confirmado', aqwdle_vitoria: 'Venceu o AQWdle', desafio_visita: 'Chegou por link de desafio', enquete_voto: 'Votou na enquete' })[e.tipo] || nomeEvento(e.tipo)), e.dados ? h('span.sutil', ' · ' + e.dados) : null), h('time', relativo(e.criado)));
          })) : vazio('Sem atividade registrada ainda.'), { direita: h('button.ghost', { onclick: function () { abrir('engajamento'); } }, 'Ver engajamento') }),
          cartao('Últimos cadastros', tabela([
            { t: 'Usuário', v: function (u) { return h('div.usu', avatar(u.usuario), h('b', u.usuario)); } }, { t: 'Jogos', v: function (u) { return u.jogos.split(',').filter(Boolean).map(function (j) { return tag(j); }); } },
            { t: 'E-mail', v: function (u) { return +u.confirmado ? tag('confirmado', 'ok') : tag('pendente'); } },
            { t: 'Quando', v: function (u) { return relativo(u.criado); } }], d.ultimosCadastros, { vazio: 'Ninguém se cadastrou ainda.', aoClicar: function (u) { detalheUsuario(u.id); } }),
            { direita: h('button.ghost', { onclick: function () { abrir('cadastros'); } }, 'Ver todos') })));
      // Pulso ao vivo
      clearInterval(estado.pulso);
      estado.pulso = setInterval(function () {
        if (estado.aba !== 'geral' || document.hidden) return;
        api('pulso').then(function (p) { contar(onlineEl, p.online); desenharVivo(p.agora); bolhaDenuncias(p.denunciasAbertas); atualizarOnline(p.online); }).catch(function () {});
      }, 30000);
    });
  };

  // ---------- Tráfego ----------
  abas.trafego = function () {
    return api('trafego', undefined, '&dias=' + estado.dias).then(function (d) {
      var r = d.resumo.atual, ra = d.resumo.antes, t = d.titulos || {};
      var ppv = r.visitas ? r.paginas / r.visitas : 0, ppvA = ra.visitas ? ra.paginas / ra.visitas : 0;
      var rej = pct(r.rejeicao, r.visitas), rejA = pct(ra.rejeicao, ra.visitas);
      var nomePag = function (c) { return t[c] || (c === '/' ? 'Home' : slugTitulo(c)); };
      var canais = Object.keys(d.canalDia).sort(function (a, b) { return soma(Object.values(d.canalDia[b])) - soma(Object.values(d.canalDia[a])); }).slice(0, 5);
      var seriesCanal = canais.map(function (cn, i) { return { nome: cn, cor: PALETA[i], area: i === 0, dados: d.visitantes.map(function (x) { return { dia: x.dia, n: d.canalDia[cn][x.dia] || 0 }; }) }; });
      montar(
        topo('Tráfego', 'Contador próprio do site, sem cookies (o GA4 segue em paralelo). Acessos da equipe não entram.', [seletorDias(function () { abrir('trafego'); }),
          h('a.btn', { href: '/api/admin.php?acao=trafego_csv&dias=' + estado.dias }, icone('baixar', 16), 'CSV')]),
        h('div.kpis',
          kpi('Visitas', +r.visitas, { icone: 'globo', delta: delta(+r.visitas, +ra.visitas), sub: 'vs ' + estado.dias + ' dias anteriores', cor: COR.ouro }),
          kpi('Páginas vistas', +r.paginas, { icone: 'olho', delta: delta(+r.paginas, +ra.paginas), sub: 'vs ' + estado.dias + ' dias anteriores', cor: COR.azul }),
          kpi('Páginas por visita', Math.round(ppv * 10) / 10, { casas: 1, icone: 'desempenho', delta: delta(ppv, ppvA), sub: 'quanto maior, melhor', cor: COR.verde }),
          kpi('Visitas de 1 página só', rej, { casas: 1, sufixo: '%', icone: 'sair', delta: delta(rej, rejA, true), sub: 'quanto menor, melhor', cor: COR.laranja }),
          kpi('Média diária de visitas', Math.round(r.visitas / Math.max(1, Math.min(estado.dias, +r.dias || 1))), { icone: 'trafego', sub: 'nos dias com acesso', cor: COR.roxo })),
        cartao('Visitantes por dia', grafico([{ nome: 'visitantes', dados: d.visitantes, cor: COR.ouro }, { nome: 'páginas vistas', dados: d.paginas, cor: COR.azul, area: false }, { nome: 'visitantes no período anterior', dados: d.visitantesAntes, cor: COR.cinza, tracejado: true }], { altura: 260 })),
        grade('g2',
          cartao('Canais de origem', rosca(d.canais.map(function (x) { return { chave: x.chave, n: x.v }; }), { rotulo: 'visitas' }), { sub: 'Agrupados pelo site de origem e pela utm' }),
          cartao('Canais por dia', seriesCanal.length ? grafico(seriesCanal, { altura: 220 }) : vazio(), { sub: 'Os 5 canais que mais trazem visitas' })),
        grade('g2',
          cartao('Seções do site', barras(d.secoes, { extra: function (x) { return delta(+x.n, x.antes); }, cor: function (x, i) { return PALETA[i % PALETA.length]; } }), { sub: 'Páginas vistas por área, com variação vs período anterior' }),
          cartao('Quando o público chega', mapaCalor(d.calor), { sub: 'Páginas vistas por dia da semana e hora (Brasília)' })),
        grade('g2',
          cartao('Páginas de entrada', barras(d.entradas, { rotulo: function (x) { return link(x.chave, nomePag(x.chave)); }, corFixa: COR.laranja }), { sub: 'A primeira página de cada visita: o que puxa gente nova' }),
          cartao('Profundidade das visitas', colunas(d.profundidade, { cor: function (x, i) { return PALETA[i]; } }), { sub: 'Quantas páginas cada visita abre' })),
        cartao('Páginas mais vistas', tabela([
          { t: '#', num: true, v: function (x, i) { return i + 1; } },
          { t: 'Página', v: function (x) { return h('div.pag', link(x.chave, nomePag(x.chave)), h('small.sutil', x.chave)); }, ordem: function (x) { return x.chave; } },
          { t: 'Vistas', num: true, v: function (x) { return nf.format(x.n); }, ordem: function (x) { return +x.n; } },
          { t: 'Visitas', num: true, v: function (x) { return nf.format(x.v); }, ordem: function (x) { return +x.v; } },
          { t: 'Vistas/visita', num: true, v: function (x) { return nf1.format(x.n / Math.max(1, x.v)); }, ordem: function (x) { return x.n / Math.max(1, x.v); } }], d.topPaginas,
          { busca: function (x) { return x.chave + ' ' + nomePag(x.chave); }, placeholder: 'Filtrar páginas', porPagina: 15 })),
        grade('g3',
          cartao('Sites de origem', barras(d.topReferencias, { valor: function (x) { return +x.v; }, corFixa: COR.azul, vazio: 'Nenhum site trouxe visitas ainda.' })),
          cartao('Campanhas (utm)', barras(d.utm, { valor: function (x) { return +x.v; }, corFixa: COR.roxo, vazio: 'Nenhuma visita com utm no período.' })),
          cartao('Aparelhos', rosca(d.dispositivos.map(function (x) { return { chave: x.chave, n: +x.v }; }), { rotulo: 'visitas', cores: [COR.ouro, COR.azul, COR.laranja] }))),
        grade('g2',
          cartao('O que buscam na busca do site', barras(d.buscas, { corFixa: COR.verde, vazio: 'Nenhuma busca no período.' }), { sub: 'Ideias de guia saem daqui' }),
          cartao('Agora (últimos 5 minutos)', barras(d.agora.map(function (x) { return { chave: x.caminho, n: +x.v }; }), { rotulo: function (x) { return link(x.chave, nomePag(x.chave)); }, vazio: 'Ninguém no site neste momento.', semPct: true }))));
    });
  };

  // ---------- Desempenho do conteúdo ----------
  abas.desempenho = function () {
    return api('desempenho', undefined, '&dias=' + estado.dias).then(function (d) {
      var itens = d.itens.map(function (x) { x.n = +x.n; x.v = +x.v; x.n7 = +x.n7; x.n7antes = +x.n7antes; x.hoje = +x.hoje; return x; });
      var nome = function (x) { return x.titulo || slugTitulo(x.caminho); };
      var emAlta = itens.filter(function (x) { return x.n7 >= 3 && x.n7 > x.n7antes; }).sort(function (a, b) { return (b.n7 - b.n7antes) - (a.n7 - a.n7antes); }).slice(0, 8);
      var caindo = itens.filter(function (x) { return x.n7antes >= 3 && x.n7 < x.n7antes; }).sort(function (a, b) { return (a.n7 - a.n7antes) - (b.n7 - b.n7antes); }).slice(0, 8);
      var tipoTag = function (x) { return tag(x.tipo === 'noticias' ? 'notícia' : x.tipo === 'guias' ? 'guia' : 'vídeo', x.tipo === 'guias' ? 'azul' : x.tipo === 'noticias' ? 'ouro' : ''); };
      var lista = function (arr, positivo) {
        return arr.length ? h('ul.lista-mov', arr.map(function (x) { var dif = x.n7 - x.n7antes; return h('li.anima', tipoTag(x), link(x.caminho, nome(x)), h('span.delta.' + (positivo ? 'sobe' : 'desce'), (dif > 0 ? '+' : '') + nf.format(dif))); })) : vazio('Nada se mexeu o bastante ainda.');
      };
      var filtroTipo = 'todos', caixa = h('div');
      function desenhar() {
        var arr = filtroTipo === 'todos' ? itens : itens.filter(function (x) { return x.tipo === filtroTipo; });
        caixa.replaceChildren(tabela([
          { t: 'Conteúdo', v: function (x) { return h('div.pag', h('div', tipoTag(x), ' ', link(x.caminho, nome(x))), h('small.sutil', x.caminho)); }, ordem: function (x) { return nome(x); } },
          { t: 'Vistas', num: true, v: function (x) { return nf.format(x.n); }, ordem: function (x) { return x.n; } },
          { t: 'Visitas', num: true, v: function (x) { return nf.format(x.v); }, ordem: function (x) { return x.v; } },
          { t: 'Hoje', num: true, v: function (x) { return x.hoje ? nf.format(x.hoje) : '—'; }, ordem: function (x) { return x.hoje; } },
          { t: '7 dias', num: true, v: function (x) { return h('span', nf.format(x.n7), ' ', delta(x.n7, x.n7antes)); }, ordem: function (x) { return x.n7; } },
          { t: 'Entradas', num: true, v: function (x) { return nf.format(x.entradas); }, ordem: function (x) { return x.entradas; } },
          { t: 'De fora', num: true, v: function (x) { return x.entradas ? nf1.format(pct(x.externos, x.entradas)) + '%' : '—'; }, ordem: function (x) { return x.entradas ? x.externos / x.entradas : 0; } },
          { t: 'Primeira visita', v: function (x) { return diaBR(x.primeiro); }, ordem: function (x) { return x.primeiro; } }], arr,
          { busca: function (x) { return nome(x) + ' ' + x.caminho; }, placeholder: 'Filtrar notícias e guias', porPagina: 20, vazio: 'Nenhuma notícia ou guia teve visitas no período.' }));
      }
      desenhar();
      var tot = function (tp) { return soma(itens.filter(function (x) { return x.tipo === tp; }), 'n'); };
      montar(
        topo('Desempenho do conteúdo', 'Vistas de cada notícia, guia e vídeo. "Entradas" são visitas que começaram pela página; "De fora" é quanto delas veio de outro site (Google, redes, IAs).', seletorDias(function () { abrir('desempenho'); })),
        h('div.kpis',
          kpi('Vistas em notícias', tot('noticias'), { icone: 'conteudo', cor: COR.ouro, spark: d.series.noticias }),
          kpi('Vistas em guias', tot('guias'), { icone: 'avaliador', cor: COR.azul, spark: d.series.guias }),
          kpi('Vistas em vídeos', tot('videos'), { icone: 'play', cor: COR.laranja, spark: d.series.videos }),
          kpi('Páginas com visita', itens.length, { icone: 'olho', cor: COR.verde, sub: 'notícias, guias e vídeos' })),
        cartao('Vistas por tipo de conteúdo', grafico([{ nome: 'notícias', dados: d.series.noticias, cor: COR.ouro }, { nome: 'guias', dados: d.series.guias, cor: COR.azul }, { nome: 'vídeos', dados: d.series.videos, cor: COR.laranja }])),
        grade('g2',
          cartao('Em alta', lista(emAlta, true), { sub: 'Mais vistas nos últimos 7 dias do que nos 7 anteriores' }),
          cartao('Perdendo força', lista(caindo, false), { sub: 'Bons candidatos para atualizar ou divulgar de novo' })),
        cartao('Todas as páginas de conteúdo', caixa, { direita: abas2([{ id: 'todos', t: 'Tudo' }, { id: 'noticias', t: 'Notícias' }, { id: 'guias', t: 'Guias' }, { id: 'videos', t: 'Vídeos' }], 'todos', function (id) { filtroTipo = id; desenhar(); }) }));
    });
  };

  // ---------- Engajamento ----------
  abas.engajamento = function () {
    return api('engajamento', undefined, '&dias=' + estado.dias).then(function (d) {
      var escolhidos = ['avaliacao', 'compartilhar', 'cadastro', 'push_ativado'];
      var grafCaixa = h('div');
      function desenharGraf() { grafCaixa.replaceChildren(grafico(escolhidos.map(function (k, i) { return { nome: nomeEvento(k), dados: d.series[k], cor: PALETA[Object.keys(d.series).indexOf(k) % PALETA.length], area: i === 0 }; }), { altura: 250 })); }
      desenharGraf();
      var chips = h('div.chips', Object.keys(d.series).map(function (k, i) {
        var b = h('button.chip' + (escolhidos.indexOf(k) >= 0 ? '.ativo' : ''), { style: { '--c': PALETA[i % PALETA.length] }, onclick: function () {
          var j = escolhidos.indexOf(k); if (j >= 0) { if (escolhidos.length > 1) escolhidos.splice(j, 1); } else escolhidos.push(k);
          b.classList.toggle('ativo', escolhidos.indexOf(k) >= 0); desenharGraf();
        } }, h('i'), nomeEvento(k));
        return b;
      }));
      var vit = soma(d.palpites, 'n'), jogos = soma(d.series.aqwdle_jogo, 'n');
      montar(
        topo('Engajamento', 'O que o público faz no site: Avaliador, compartilhamentos, AQWdle, buscas, enquete, sino e cadastro.', [seletorDias(function () { abrir('engajamento'); }),
          h('a.btn', { href: '/api/admin.php?acao=exportar_eventos&dias=' + estado.dias }, icone('baixar', 16), 'CSV de eventos')]),
        h('div.kpis', d.tipos.slice(0, 8).map(function (x, i) { return kpi(nomeEvento(x.tipo), +x.n, { delta: delta(+x.n, x.antes), cor: PALETA[i % PALETA.length], spark: d.series[x.tipo] || null, sub: d.series[x.tipo] ? null : 'no período' }); })),
        cartao('Eventos por dia', h('div', chips, grafCaixa), { sub: 'Clique nos nomes para comparar' }),
        grade('g2',
          cartao('Funil do portal', funil(d.funil), { sub: 'Da visita ao sino ativado, no período' }),
          cartao('Compartilhamentos por canal', rosca(d.redes.map(function (x) { return { chave: x.chave.replace(/^avaliacao-?/, '') || 'card', n: +x.n }; }), { rotulo: 'compart.', vazio: 'Ninguém compartilhou no período.' }))),
        grade('g3',
          cartao('AQWdle: acertos por palpite', d.palpites.length ? colunas(d.palpites.map(function (x) { return { chave: x.chave + 'º', n: +x.n }; }), { cor: function (x, i) { return PALETA[i % PALETA.length]; } }) : vazio('Sem vitórias no período.'),
            { sub: jogos ? nf.format(jogos) + ' partidas · ' + nf1.format(pct(vit, jogos)) + '% de vitórias' : null }),
          cartao('Cliques em notificações', barras(d.pushCliques, { corFixa: COR.amarelo, rotulo: function (x) { return link(x.chave, slugTitulo(x.chave)); }, vazio: 'Ninguém clicou em notificação no período.' })),
          cartao('Todos os eventos', barras(d.tipos.map(function (x) { return { chave: nomeEvento(x.tipo), n: +x.n }; }), { corFixa: COR.azul, semPct: true }))),
        grade('g2',
          cartao('Buscas mais feitas', barras(d.buscasTop, { corFixa: COR.verde, vazio: 'Nenhuma busca no período.' }), { sub: 'Quando não há guia sobre o tema, vira pauta' }),
          cartao('Últimas buscas', d.buscasRecentes.length ? h('ul.linha-tempo.compacta', d.buscasRecentes.map(function (b) { return h('li', h('i', { style: { background: COR.verde } }), h('div', h('b', b.dados || '—')), h('time', relativo(b.criado))); })) : vazio('Nenhuma busca ainda.'))));
    });
  };

  // ---------- Avaliador ----------
  abas.avaliador = function () {
    return api('avaliador_stats', undefined, '&dias=' + estado.dias).then(function (d) {
      montar(
        topo('Avaliador de conta', 'Como as contas avaliadas se distribuem. Os rankings do Avaliador estão na aba Rankings.', [seletorDias(function () { abrir('avaliador'); }),
          h('button', { onclick: function () { abrir('rankings', 'avaliador'); } }, icone('rankings', 16), 'Ver rankings')]),
        h('div.kpis',
          kpi('Contas avaliadas', d.total, { icone: 'avaliador', cor: COR.ouro, spark: d.novas.slice(-14) }),
          kpi('No ranking', d.noRanking, { icone: 'rankings', cor: COR.laranja, sub: nf1.format(pct(d.noRanking, d.total)) + '% das avaliadas' }),
          kpi('Nota média', d.media, { casas: 1, icone: 'raio', cor: COR.azul, sub: 'itens ' + nf1.format(d.mediaItens) + ' · badges ' + nf1.format(d.mediaBadges) }),
          kpi('Avaliadas nesta semana', d.semana, { icone: 'coroa', cor: COR.verde, sub: 'contam para o desafio' }),
          kpi('Retratos prontos', d.retratos.prontos, { icone: 'olho', cor: COR.roxo, sub: d.retratos.fila + ' na fila' })),
        cartao('Avaliações por dia', grafico([{ nome: 'visitas ao avaliador (contas)', dados: d.visitas, cor: COR.laranja }, { nome: 'contas novas', dados: d.novas, cor: COR.ouro }])),
        grade('g2',
          cartao('Distribuição das notas', colunas(d.notas.map(function (n, i) { return { chave: String(i), n: n }; }), { cor: function (x, i) { return i >= 9 ? COR.laranja : i >= 7 ? COR.ouro : i >= 4 ? COR.azul : COR.cinza; } }), { sub: 'Quantas contas em cada faixa de nota (0 a 10)' }),
          cartao('Níveis das contas', colunas(d.niveis, { cor: function (x, i) { return PALETA[i]; } }))),
        cartao('Classes mais usadas nas contas avaliadas', tabela([
          { t: 'Classe', v: function (x) { return x.chave; }, ordem: function (x) { return x.chave; } },
          { t: 'Contas', num: true, v: function (x) { return nf.format(x.n); }, ordem: function (x) { return +x.n; } },
          { t: 'Nota média', num: true, v: function (x) { return nf1.format(x.media); }, ordem: function (x) { return +x.media; } }], d.classes)));
    });
  };

  // ---------- Rankings (todos juntos) ----------
  abas.rankings = function (sub) {
    return api('rankings').then(function (d) {
      var ativa = sub || estado.subRanking || 'badges';
      var area = h('div.ranking-area');
      var lista = [
        { id: 'badges', t: 'Badges', n: d.totais.badges }, { id: 'avaliador', t: 'Avaliador', n: d.totais.avaliador }, { id: 'semana', t: 'Desafio da semana', n: d.semana.length },
        { id: 'raras', t: 'Itens raros', n: d.raras.length }, { id: 'guilds', t: 'Guilds', n: d.guilds.length }, { id: 'classes', t: 'Classes', n: d.classes.length },
        { id: 'procuradas', t: 'Mais procuradas', n: d.procuradas.length }, { id: 'desafiadas', t: 'Mais desafiadas', n: d.desafiadas.length },
        { id: 'chat', t: 'Chat', n: d.falantes.length }, { id: 'aqwdle', t: 'AQWdle' }];
      var recarregar = function () { abas.rankings(estado.subRanking).catch(erroTela); };
      function acaoAv(chave, op, msg, perigo) {
        return function () { (msg ? confirmar(msg, { perigo: perigo, botao: 'Sim' }) : Promise.resolve(true)).then(function (ok) { if (!ok) return; api('avaliacao_acao', { chave: chave, op: op }).then(function () { toast('Feito.', 'ok'); recarregar(); }).catch(falhou); }); };
      }
      var charpage = function (n) { return h('a.ico-btn', { href: 'https://account.aq.com/CharPage?id=' + encodeURIComponent(n), target: '_blank', rel: 'noopener', title: 'Abrir a character page', 'aria-label': 'Character page de ' + n }, icone('externo', 15)); };
      var nomeJog = function (j, img) { return h('div.usu', avatar(j.nome, null, img || j.retrato), h('div', h('b', j.nome), j.titulo ? h('small.sutil', j.titulo) : (j.classe ? h('small.sutil', j.classe) : null))); };
      var paineis = {
        badges: function () {
          var form = h('form.linha-form', { onsubmit: function (e) {
            e.preventDefault(); var nome = form.nome.value.trim(); if (!nome) return; var b = $('button', form); b.disabled = true;
            fetch('/api/ranking.php', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nome: nome }) }).then(function (r) { return r.json().then(function (x) { if (!r.ok) throw new Error(x.erro || 'Erro'); return x; }); })
              .then(function (x) { toast(x.jogador.nome + ' entrou no ranking na posição ' + x.jogador.pos + '.', 'ok'); recarregar(); }).catch(falhou).finally(function () { b.disabled = false; });
          } }, h('input', { name: 'nome', placeholder: 'Nome do personagem (como no jogo)', maxlength: 30, required: true }), h('button.prim', { type: 'submit' }, icone('mais', 16), 'Colocar no ranking'));
          return [
            podio(d.badges.slice(0, 3), { sub: function (j) { return 'Nível ' + j.nivel + ' · ' + (j.classe || '—'); }, valor: function (j) { return nf.format(j.badges) + ' badges'; } }),
            cartao('Ranking de badges', tabela([
              { t: '#', num: true, v: function (j, i) { return medalha(i + 1); } },
              { t: 'Personagem', v: function (j) { return nomeJog(j); }, ordem: function (j) { return j.nome.toLowerCase(); } },
              { t: 'Badges', num: true, v: function (j) { return h('b', nf.format(j.badges)); }, ordem: function (j) { return +j.badges; } },
              { t: 'Lendárias', num: true, v: function (j) { return nf.format(j.lendarias); }, ordem: function (j) { return +j.lendarias; } },
              { t: 'Nível', num: true, v: function (j) { return j.nivel; }, ordem: function (j) { return +j.nivel; } },
              { t: 'Guild', v: function (j) { return j.guild; }, ordem: function (j) { return (j.guild || '').toLowerCase(); } },
              { t: 'Conferido', v: function (j) { return h('span', relativo(j.atualizado), +j.falhas ? tag(j.falhas + ' falha(s)', 'ruim') : null); }, ordem: function (j) { return j.atualizado; } },
              { t: '', v: function (j) { return h('div.acoes', charpage(j.nome),
                h('button.ico-btn', { title: 'Reconferir na character page', 'aria-label': 'Reconferir ' + j.nome, onclick: function () { api('ranking_reconferir', { id: j.id }).then(function () { toast(j.nome + ' será reconferido na próxima visita ao ranking.', 'ok'); }).catch(falhou); } }, icone('atualizar', 15)),
                h('button.ico-btn.perigo', { title: 'Tirar do ranking', 'aria-label': 'Tirar ' + j.nome, onclick: function () { confirmar('Tirar ' + j.nome + ' do ranking de badges?', { perigo: true, botao: 'Tirar' }).then(function (ok) { if (ok) api('ranking_remover', { id: j.id }).then(function () { toast('Removido.', 'ok'); recarregar(); }).catch(falhou); }); } }, icone('lixo', 15))); } }],
              d.badges, { busca: function (j) { return j.nome + ' ' + (j.guild || '') + ' ' + (j.classe || ''); }, placeholder: 'Buscar personagem, guild ou classe', porPagina: 25, vazio: 'Ninguém no ranking ainda.' }),
              { sub: 'Página pública /ranking. Cada personagem é reconferido sozinho a cada 12 horas.', direita: h('div.acoes', form,
                h('button', { onclick: function () { confirmar('Marcar todos os personagens para reconferir? Eles serão atualizados aos poucos, 2 por visita ao ranking.').then(function (ok) { if (ok) api('ranking_reconferir', { id: 0 }).then(function () { toast('Todos marcados para reconferir.', 'ok'); }).catch(falhou); }); } }, icone('atualizar', 16), 'Reconferir todos')) })];
        },
        avaliador: function () {
          return [
            podio(d.avaliador.slice(0, 3), { sub: function (j) { return j.titulo || ('Nível ' + j.nivel); }, valor: function (j) { return 'nota ' + nf1.format(j.nota); } }),
            cartao('Ranking do Avaliador', tabela([
              { t: '#', num: true, v: function (j, i) { return medalha(i + 1); } },
              { t: 'Conta', v: function (j) { return nomeJog(j); }, ordem: function (j) { return j.nome.toLowerCase(); } },
              { t: 'Nota', num: true, v: function (j) { return h('b.nota', nf1.format(j.nota)); }, ordem: function (j) { return j.nota; } },
              { t: 'Itens', num: true, v: function (j) { return j.itens === null ? '—' : nf1.format(j.itens); }, ordem: function (j) { return j.itens || 0; } },
              { t: 'Badges', num: true, v: function (j) { return nf1.format(j.badges); }, ordem: function (j) { return j.badges; } },
              { t: 'Raros', num: true, v: function (j) { return nf.format(j.raros); }, ordem: function (j) { return j.raros; } },
              { t: 'Nível', num: true, v: function (j) { return j.nivel; }, ordem: function (j) { return j.nivel; } },
              { t: 'Última visita', v: function (j) { return relativo(j.visita || j.atualizado); }, ordem: function (j) { return j.visita || ''; } },
              { t: '', v: function (j) { return h('div.acoes', h('a.ico-btn', { href: '/a/' + encodeURIComponent(j.nome), target: '_blank', title: 'Página de desafio', 'aria-label': 'Página de ' + j.nome }, icone('externo', 15)),
                h('button.ico-btn', { title: 'Reavaliar na próxima visita', 'aria-label': 'Reavaliar ' + j.nome, onclick: acaoAv(j.chave, 'reavaliar') }, icone('atualizar', 15)),
                h('button.ico-btn.perigo', { title: 'Tirar do ranking', 'aria-label': 'Tirar ' + j.nome + ' do ranking', onclick: acaoAv(j.chave, 'tirar_ranking', 'Tirar ' + j.nome + ' do ranking do Avaliador? A avaliação continua salva.', true) }, icone('lixo', 15))); } }],
              d.avaliador, { busca: function (j) { return j.nome + ' ' + (j.classe || '') + ' ' + (j.titulo || ''); }, placeholder: 'Buscar conta', porPagina: 25, vazio: 'Nenhuma conta pediu para entrar no ranking ainda.' }),
              { sub: 'Contas que pediram para entrar no ranking em /avaliar-conta. É daqui que sai o top 5 da home.' })];
        },
        semana: function () {
          return [
            h('div.semana-topo.anima', h('div', h('h2', 'Desafio da semana'), h('p.sutil', 'Semana que começou em ' + diaBR(d.inicioSemana) + ' · ' + nf.format(d.avaliadasSemana) + ' conta(s) avaliadas. Vale a conta mais lendária entre as que estão no ranking e foram avaliadas na semana.'))),
            podio(d.semana.slice(0, 3), { sub: function (j) { return j.titulo || ('Nível ' + j.nivel); }, valor: function (j) { return 'nota ' + nf1.format(j.nota); } }),
            grade('g21',
              cartao('Líderes desta semana', tabela([
                { t: '#', num: true, v: function (j, i) { return medalha(i + 1); } }, { t: 'Conta', v: function (j) { return nomeJog(j); } },
                { t: 'Nota', num: true, v: function (j) { return h('b.nota', nf1.format(j.nota)); } }, { t: 'Avaliada', v: function (j) { return relativo(j.visita); } },
                { t: '', v: function (j) { return h('button.mini.perigo', { onclick: acaoAv(j.nome.toLowerCase(), 'tirar_semana', 'Tirar ' + j.nome + ' do desafio desta semana? (Use se for conta da equipe ou abuso.) Se ela for avaliada de novo, volta.', true) }, 'Tirar da semana'); } }],
                d.semana, { vazio: 'Ninguém do ranking foi avaliado nesta semana ainda.' })),
              cartao('Campeões anteriores', d.campeoes.length ? h('ul.campeoes', d.campeoes.map(function (c) {
                return h('li.anima', h('span.campeao-ico', icone('coroa', 16)), h('div', h('b', c.nome || '—'), h('small.sutil', 'semana de ' + diaBR(c.semana) + (c.titulo ? ' · ' + c.titulo : ''))), h('b.nota', c.nota ? nf1.format(c.nota) : ''));
              })) : vazio('O primeiro campeão aparece quando a semana virar.')))];
        },
        raras: function () {
          return [
            podio(d.raras.slice(0, 3), { sub: function (j) { return 'Nota ' + nf1.format(j.nota); }, valor: function (j) { return nf.format(j.raros) + ' raros'; } }),
            cartao('Contas com mais itens raros', tabela([
              { t: '#', num: true, v: function (j, i) { return medalha(i + 1); } }, { t: 'Conta', v: function (j) { return nomeJog(j); }, ordem: function (j) { return j.nome.toLowerCase(); } },
              { t: 'Itens raros', num: true, v: function (j) { return h('b', nf.format(j.raros)); }, ordem: function (j) { return j.raros; } },
              { t: 'Itens no inventário', num: true, v: function (j) { return j.total ? nf.format(j.total) : '—'; }, ordem: function (j) { return j.total; } },
              { t: 'Nota', num: true, v: function (j) { return nf1.format(j.nota); }, ordem: function (j) { return j.nota; } },
              { t: 'No ranking', v: function (j) { return j.noRanking ? tag('sim', 'ok') : h('button.mini', { onclick: acaoAv(j.chave, 'por_ranking', 'Colocar ' + j.nome + ' no ranking do Avaliador?') }, 'Colocar'); } }],
              d.raras, { busca: function (j) { return j.nome; }, placeholder: 'Buscar conta', porPagina: 25 }), { sub: 'Todas as contas avaliadas (no ranking ou não), pela contagem de itens raros do inventário.' })];
        },
        guilds: function () {
          return [cartao('Guilds no ranking de badges', grade('g21',
            tabela([
              { t: '#', num: true, v: function (g, i) { return medalha(i + 1); } }, { t: 'Guild', v: function (g) { return h('b', g.chave); }, ordem: function (g) { return g.chave.toLowerCase(); } },
              { t: 'Membros', num: true, v: function (g) { return g.membros; }, ordem: function (g) { return +g.membros; } },
              { t: 'Badges somadas', num: true, v: function (g) { return nf.format(g.badges); }, ordem: function (g) { return +g.badges; } },
              { t: 'Melhor membro', num: true, v: function (g) { return nf.format(g.melhor); }, ordem: function (g) { return +g.melhor; } },
              { t: 'Nível médio', num: true, v: function (g) { return g.nivel; }, ordem: function (g) { return +g.nivel; } }], d.guilds, { busca: function (g) { return g.chave; }, porPagina: 20, vazio: 'Nenhuma guild ainda.' }),
            barras(d.guilds.slice(0, 10).map(function (g) { return { chave: g.chave, n: +g.badges }; }), { cor: function (x, i) { return PALETA[i % PALETA.length]; }, vazio: ' ' })), { sub: 'Bom para convidar guilds brasileiras para divulgar o portal.' })];
        },
        classes: function () {
          return [cartao('Classes mais usadas', grade('g2',
            barras(d.classes.slice(0, 15), { cor: function (x, i) { return PALETA[i % PALETA.length]; } }),
            tabela([{ t: 'Classe', v: function (c) { return c.chave; }, ordem: function (c) { return c.chave; } }, { t: 'Personagens', num: true, v: function (c) { return nf.format(c.n); }, ordem: function (c) { return +c.n; } },
              { t: 'Nota média no Avaliador', num: true, v: function (c) { return c.media ? nf1.format(c.media) : '—'; }, ordem: function (c) { return +c.media || 0; } }], d.classes, { busca: function (c) { return c.chave; }, porPagina: 15 })),
            { sub: 'Soma do ranking de badges e das contas avaliadas. Classes em alta viram pauta de guia.' })];
        },
        procuradas: function () {
          return [cartao('Contas mais procuradas no Avaliador (30 dias)', tabela([
            { t: '#', num: true, v: function (x, i) { return medalha(i + 1); } }, { t: 'Conta', v: function (x) { return h('div.usu', avatar(x.nome), h('b', x.nome)); } },
            { t: 'Avaliações', num: true, v: function (x) { return h('b', nf.format(x.n)); }, ordem: function (x) { return x.n; } }, { t: '', v: function (x) { return charpage(x.nome); } }],
            d.procuradas, { busca: function (x) { return x.nome; }, porPagina: 25, vazio: 'Ninguém usou o Avaliador nos últimos 30 dias.' }), { sub: 'Quantas vezes cada nick foi avaliado. Nick muito procurado costuma ser criador de conteúdo ou conta famosa.' })];
        },
        desafiadas: function () {
          return [cartao('Contas que mais trouxeram desafiantes', tabela([
            { t: '#', num: true, v: function (x, i) { return medalha(i + 1); } }, { t: 'Conta', v: function (x) { return h('div.usu', avatar(x.nome), h('b', x.nome)); } },
            { t: 'Visitas pelo link', num: true, v: function (x) { return h('b', nf.format(x.n)); }, ordem: function (x) { return +x.n; } },
            { t: 'Última', v: function (x) { return relativo(x.ultimo); }, ordem: function (x) { return x.ultimo; } },
            { t: '', v: function (x) { return h('a.ico-btn', { href: '/a/' + encodeURIComponent(x.nome), target: '_blank', 'aria-label': 'Página de ' + x.nome }, icone('externo', 15)); } }],
            d.desafiadas, { busca: function (x) { return x.nome; }, porPagina: 25, vazio: 'Ninguém chegou por link de desafio ainda.' }), { sub: 'Visitas que chegaram pelo link /a/NICK compartilhado. São os maiores divulgadores do portal.' })];
        },
        chat: function () {
          return [podio(d.falantes.slice(0, 3).map(function (f) { return { nome: f.usuario, n: f.n }; }), { sub: function () { return 'bate-papo'; }, valor: function (j) { return nf.format(j.n) + ' msgs'; } }),
            cartao('Quem mais conversa no chat (30 dias)', tabela([
              { t: '#', num: true, v: function (x, i) { return medalha(i + 1); } }, { t: 'Usuário', v: function (x) { return h('div.usu', avatar(x.usuario, x.cor), h('b', x.usuario), x.papel !== 'player' ? tag(x.papel, 'ouro') : null); } },
              { t: 'Mensagens', num: true, v: function (x) { return h('b', nf.format(x.n)); }, ordem: function (x) { return +x.n; } }, { t: '7 dias', num: true, v: function (x) { return nf.format(x.n7); }, ordem: function (x) { return +x.n7; } },
              { t: 'Última', v: function (x) { return relativo(x.ultimo); }, ordem: function (x) { return x.ultimo; } }],
              d.falantes, { busca: function (x) { return x.usuario; }, porPagina: 25, vazio: 'Ninguém escreveu no chat nos últimos 30 dias.', aoClicar: function (x) { detalheUsuario(x.id); } }))];
        },
        aqwdle: function () {
          var vit = soma(d.aqwdle, 'n');
          return [grade('g2',
            cartao('AQWdle: em quantos palpites acertam (30 dias)', d.aqwdle.length ? colunas(d.aqwdle.map(function (x) { return { chave: x.chave + 'º', n: +x.n }; }), { cor: function (x, i) { return PALETA[i % PALETA.length]; } }) : vazio('Sem vitórias registradas.')),
            h('div.kpis.coluna-kpis', kpi('Partidas (30 dias)', d.aqwdleJogos, { icone: 'play', cor: COR.azul }), kpi('Vitórias', vit, { icone: 'coroa', cor: COR.ouro }), kpi('Taxa de vitória', pct(vit, d.aqwdleJogos), { casas: 1, sufixo: '%', cor: COR.verde })))];
        },
      };
      function trocar(id) { estado.subRanking = id; area.replaceChildren.apply(area, paineis[id]().filter(Boolean)); escalonar(area); area.classList.remove('entra'); void area.offsetWidth; area.classList.add('entra'); }
      montar(topo('Rankings', 'Todos os rankings do portal num lugar só: badges, Avaliador, desafio da semana, itens raros, guilds, classes, procuras, desafios, chat e AQWdle.',
        h('button', { onclick: recarregar }, icone('atualizar', 16), 'Atualizar')), h('div.anima', abas2(lista, ativa, trocar)), area);
      trocar(ativa);
    });
  };

  // ---------- Conteúdo (editor no GitHub) ----------
  function markdownParaHtml(md) {
    var esc = function (t) { return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
    var url = function (u) { return /^(https?:\/\/|\/)/.test(u) ? u : '#'; };
    var inline = function (t) {
      return esc(t).replace(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g, function (_, a, u) { return '<img alt="' + a + '" src="' + url(u) + '">'; })
        .replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, function (_, a, u) { return '<a href="' + url(u) + '" target="_blank" rel="noopener">' + a + '</a>'; })
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>').replace(/`([^`]+)`/g, '<code>$1</code>');
    };
    var linhas = md.split('\n'), out = [], lista = null, tab = null, par = [];
    var fechaPar = function () { if (par.length) { out.push('<p>' + inline(par.join(' ')) + '</p>'); par = []; } };
    var fechaLista = function () { if (lista) { out.push('</' + lista + '>'); lista = null; } };
    var fechaTab = function () { if (tab) { out.push('<table>' + tab.map(function (l, i) { return '<tr>' + l.map(function (c) { return (i ? '<td>' : '<th>') + inline(c.trim()) + (i ? '</td>' : '</th>'); }).join('') + '</tr>'; }).join('') + '</table>'); tab = null; } };
    linhas.forEach(function (l) {
      var m;
      if (/^\|.*\|\s*$/.test(l)) { fechaPar(); fechaLista(); if (/^\|[\s:|-]+\|\s*$/.test(l)) return; tab = tab || []; tab.push(l.trim().slice(1, -1).split('|')); return; } else fechaTab();
      if ((m = l.match(/^(#{1,4})\s+(.*)/))) { fechaPar(); fechaLista(); out.push('<h' + (m[1].length + 1) + '>' + inline(m[2]) + '</h' + (m[1].length + 1) + '>'); }
      else if ((m = l.match(/^\s*[-*]\s+(.*)/))) { fechaPar(); if (lista !== 'ul') { fechaLista(); lista = 'ul'; out.push('<ul>'); } out.push('<li>' + inline(m[1]) + '</li>'); }
      else if ((m = l.match(/^\s*\d+\.\s+(.*)/))) { fechaPar(); if (lista !== 'ol') { fechaLista(); lista = 'ol'; out.push('<ol>'); } out.push('<li>' + inline(m[1]) + '</li>'); }
      else if ((m = l.match(/^>\s?(.*)/))) { fechaPar(); fechaLista(); out.push('<blockquote>' + inline(m[1]) + '</blockquote>'); }
      else if (!l.trim()) { fechaPar(); fechaLista(); }
      else par.push(l.trim());
    });
    fechaPar(); fechaLista(); fechaTab();
    return out.join('\n');
  }
  function lerFrontmatter(texto) {
    var m = texto.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/); var fm = {};
    if (!m) return { fm: fm, corpo: texto };
    m[1].split('\n').forEach(function (l) { var x = l.match(/^([A-Za-z]+):\s*(.*)$/); if (x) fm[x[1]] = x[2].replace(/^"(.*)"$/, '$1'); });
    return { fm: fm, corpo: m[2] };
  }
  function checagemSeo(texto, tipo) {
    var p = lerFrontmatter(texto), fm = p.fm, corpo = p.corpo;
    var palavras = (corpo.match(/[\p{L}\d]+/gu) || []).length;
    var t = (fm.titulo || '').length, ds = (fm.descricao || '').length;
    var imgs = corpo.match(/!\[[^\]]*\]\([^)]*\)/g) || [], semAlt = imgs.filter(function (i) { return /^!\[\s*\]/.test(i); }).length;
    var links = (corpo.match(/\]\(\//g) || []).length;
    return [
      { ok: t >= 30 && t <= 70, txt: 'Título com 30 a 70 caracteres', val: t + ' car.' },
      { ok: ds >= 120 && ds <= 165, txt: 'Descrição com 120 a 165 caracteres', val: ds + ' car.' },
      { ok: /##\s/.test(corpo), txt: 'Tem subtítulos (##)', val: (corpo.match(/^##\s/gm) || []).length + '' },
      { ok: palavras >= (tipo === 'guias' ? 500 : 250), txt: 'Texto com ' + (tipo === 'guias' ? '500' : '250') + '+ palavras', val: nf.format(palavras) },
      { ok: /^faq:\s*\[\s*\{|^faq:\s*\n\s*-/m.test(texto) || /^faq:\s*\[.+\]/m.test(texto) && !/^faq:\s*\[\s*\]/m.test(texto), txt: 'FAQ preenchido (as IAs citam)', val: '' },
      { ok: semAlt === 0, txt: 'Todas as imagens com legenda', val: imgs.length ? (imgs.length - semAlt) + '/' + imgs.length : 'sem imagens' },
      { ok: links >= 1, txt: 'Pelo menos 1 link interno', val: links + '' },
      { ok: !/oculto: true/.test(texto), txt: 'Visível no site', val: /oculto: true/.test(texto) ? 'oculto' : '' },
    ];
  }

  abas.conteudo = function (tipo) {
    tipo = tipo || estado.tipoConteudo || 'noticias'; estado.tipoConteudo = tipo;
    return api('conteudo_listar', undefined, '&tipo=' + tipo).then(function (d) {
      var area = h('div.editor-area', vazio('Escolha um arquivo na lista ou crie um novo.'));
      var lista = h('div.lista-arq');
      var ordem = 'data';
      function desenharLista(q) {
        var arr = d.arquivos.slice();
        if (ordem === 'vistas') arr.sort(function (a, b) { return b.vistas - a.vistas; });
        lista.replaceChildren.apply(lista, arr.filter(function (a) { return !q || a.nome.toLowerCase().indexOf(q) >= 0; }).map(function (a) {
          var b = h('button', { type: 'button', onclick: function () { abrirArq(a, b); } }, h('span', a.nome.replace(/\.md$/, '').replace(/^(\d{4}-\d{2}-\d{2})-/, '')), h('small', (a.nome.match(/^\d{4}-\d{2}-\d{2}/) ? diaBR(a.nome.slice(0, 10)) + ' · ' : '') + nf.format(a.vistas) + ' vistas/30d'));
          return b;
        }));
      }
      var busca = h('input', { type: 'search', placeholder: 'Filtrar arquivos', oninput: function () { desenharLista(this.value.toLowerCase()); } });
      function abrirArq(arq, botao) {
        $$('button', lista).forEach(function (b) { b.classList.remove('ativo'); }); if (botao) botao.classList.add('ativo');
        area.replaceChildren(h('div.sk.sk-cartao'));
        api('conteudo_obter', undefined, '&caminho=' + encodeURIComponent(arq.caminho)).then(function (a) { editor(a.caminho, a.texto, a.sha, a.historico); }).catch(function (e) { area.replaceChildren(h('p.erro', e.message)); });
      }
      function flag(texto, chave, valor) { texto = texto.replace(new RegExp('^' + chave + ': .*\\n', 'm'), ''); return valor ? texto.replace(/^---\n/, '---\n' + chave + ': true\n') : texto; }
      function editor(caminho, texto, sha, historico) {
        var ta = h('textarea.md', { spellcheck: 'true' }); ta.value = texto;
        var prev = h('div.preview.prosa');
        var seo = h('ul.seo');
        var modo = 'dividido';
        var corpoEd = h('div.ed-corpo.dividido', ta, prev);
        function atualizar() {
          var p = lerFrontmatter(ta.value);
          prev.innerHTML = (p.fm.titulo ? '<h1>' + p.fm.titulo.replace(/</g, '&lt;') + '</h1>' : '') + (p.fm.descricao ? '<p class="lead">' + p.fm.descricao.replace(/</g, '&lt;') + '</p>' : '') + markdownParaHtml(p.corpo);
          var itens = checagemSeo(ta.value, tipo), ok = itens.filter(function (x) { return x.ok; }).length;
          preencher(seo, h('li.seo-nota', h('b', ok + '/' + itens.length), ' itens de qualidade'), itens.map(function (x) { return h('li.' + (x.ok ? 'ok' : 'nao'), h('i', x.ok ? '✓' : '!'), h('span', x.txt), x.val ? h('small', x.val) : null); }));
        }
        var t; ta.addEventListener('input', function () { clearTimeout(t); t = setTimeout(atualizar, 250); });
        atualizar();
        var msg = h('input', { placeholder: 'Resumo da alteração (opcional)' });
        var oculto = /^oculto: true$/m.test(texto), destaque = /^destaque: true$/m.test(texto);
        var url = (caminho.indexOf('/guias/') > 0 ? '/guias/' : '/noticias/') + caminho.split('/').pop().replace(/\.md$/, '').replace(/^\d{4}-\d{2}-\d{2}-/, tipo === 'noticias' ? '' : '$&') + '/';
        function salvar(novoTexto, resumo) {
          return api('conteudo_salvar', { caminho: caminho, texto: novoTexto, sha: sha, mensagem: resumo }).then(function (r) { sha = r.sha; ta.value = novoTexto; atualizar(); toast('Salvo! O site atualiza sozinho em 3 a 5 minutos.', 'ok'); });
        }
        function trocarModo(m) { modo = m; corpoEd.className = 'ed-corpo ' + m; }
        area.replaceChildren(
          h('div.ed-topo', h('div', h('b', caminho.split('/').pop()), ' ', sha ? link(url, 'ver no site') : tag('novo', 'ouro'), oculto ? tag('oculto', 'ruim') : null, destaque ? tag('destaque', 'ouro') : null),
            h('div.seg', [['editar', 'Editar'], ['dividido', 'Lado a lado'], ['previa', 'Prévia']].map(function (m) { var b = h('button' + (m[0] === modo ? '.ativo' : ''), { type: 'button', onclick: function () { $$('button', b.parentNode).forEach(function (x) { x.classList.remove('ativo'); }); b.classList.add('ativo'); trocarModo(m[0]); } }, m[1]); return b; }))),
          corpoEd,
          h('div.ed-acoes', msg,
            h('button.prim', { onclick: function (e) { var b = e.currentTarget; b.disabled = true; salvar(ta.value, msg.value || null).catch(falhou).finally(function () { b.disabled = false; }); } }, 'Salvar e publicar'),
            sha ? h('button', { onclick: function () { salvar(flag(ta.value, 'oculto', !oculto), oculto ? 'mostra de novo' : 'oculta').then(function () { abrirArq({ caminho: caminho }); }).catch(falhou); } }, icone('olho', 16), oculto ? 'Mostrar no site' : 'Ocultar do site') : null,
            sha ? h('button', { onclick: function () { salvar(flag(ta.value, 'destaque', !destaque), destaque ? 'tira destaque' : 'destaca').then(function () { abrirArq({ caminho: caminho }); }).catch(falhou); } }, icone('coroa', 16), destaque ? 'Tirar destaque' : (tipo === 'noticias' ? 'Fixar como manchete' : 'Destacar')) : null,
            sha ? h('button.perigo', { onclick: function () { confirmar('Apagar ' + caminho.split('/').pop() + ' do site? Dá para recuperar pelo histórico do GitHub.', { perigo: true, botao: 'Apagar' }).then(function (ok) { if (ok) api('conteudo_apagar', { caminho: caminho, sha: sha }).then(function () { toast('Apagado.', 'ok'); abas.conteudo(tipo); }).catch(falhou); }); } }, icone('lixo', 16), 'Apagar') : null),
          grade('g2',
            cartao('Qualidade e SEO', seo, { sub: 'Confere enquanto você escreve' }),
            cartao('Histórico de alterações', historico && historico.length ? h('ul.linha-tempo.compacta', historico.map(function (c) { return h('li', h('i', { style: { background: COR.azul } }), h('div', h('a', { href: c.url, target: '_blank', rel: 'noopener' }, c.msg)), h('time', relativo(c.quando))); })) : vazio('Arquivo novo.'))),
          h('p.sutil.dica-md', 'Cabeçalho entre linhas ---: título, descrição, tags e outros campos. Depois vem o texto em Markdown: ## subtítulo, **negrito**, - lista, [texto](/link) e ![legenda](endereço da imagem).'));
      }
      function novo() {
        janela('Novo ' + (tipo === 'noticias' ? 'notícia' : 'guia'), h('div.form-col',
          campo('Título', { name: 'titulo', required: true, maxlength: 90, placeholder: tipo === 'noticias' ? 'Ex.: Evento de Natal chega ao AQW com nova classe' : 'Ex.: Como pegar a Legion Revenant no AQW' }),
          campo('Endereço da página', { name: 'slug', placeholder: 'gerado a partir do título se ficar vazio', pattern: '[a-z0-9-]*' }, 'Só letras minúsculas, números e hífens.'),
          campo('Jogo', { tag: 'select', name: 'jogo', value: 'aqw', opcoes: [['aqw', 'AQWorlds'], ['aq3d', 'AQ3D'], ['infinity', 'AQW Infinity']] })),
        [{ texto: 'Cancelar' }, { texto: 'Criar rascunho', principal: true }]).then(function (v) {
          if (!v || !v.titulo) return;
          var slug = (v.slug || v.titulo).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 90);
          var agora = new Date().toISOString(), tit = v.titulo.replace(/"/g, '\\"'), caminho, modelo;
          if (tipo === 'noticias') {
            caminho = 'src/content/noticias/' + agora.slice(0, 10) + '-' + slug + '.md';
            modelo = '---\ntitulo: "' + tit + '"\ndescricao: "Resumo de 140 a 160 caracteres com as palavras que o jogador buscaria."\ndata: "' + agora + '"\njogo: "' + v.jogo + '"\nfonteUrl: "https://www.aq.com/"\nfonteTitulo: "Título do post oficial"\ntags: ["' + v.jogo + '"]\nfaq: []\n---\n\nPrimeiro parágrafo: o que aconteceu, em qual jogo e por que importa.\n\n## Subtítulo\n\nTexto.\n\n## O que isso muda pra você\n\nDica do Ldonator.\n';
          } else {
            caminho = 'src/content/guias/' + slug + '.md';
            modelo = '---\ntitulo: "' + tit + '"\ndescricao: "Resumo de 140 a 160 caracteres."\ncategoria: "dicas"\njogo: "' + v.jogo + '"\npublicado: "' + agora + '"\natualizado: "' + agora + '"\nnivel: "Iniciante"\ntags: ["' + v.jogo + '"]\nfaq: []\nfontes: []\n---\n\nIntrodução do guia.\n\n## Passo a passo\n\n1. Primeiro passo.\n\n## Dica do Ldonator\n\nTexto.\n';
          }
          $$('button', lista).forEach(function (b) { b.classList.remove('ativo'); });
          editor(caminho, modelo, null, []);
        });
      }
      desenharLista('');
      montar(
        topo('Conteúdo', 'Edite, oculte, destaque, apague ou crie notícias e guias. Cada gravação vira um commit no GitHub e o site se atualiza sozinho.',
          [abas2([{ id: 'noticias', t: 'Notícias' }, { id: 'guias', t: 'Guias' }], tipo, function (id) { carregandoTela(); abas.conteudo(id).catch(erroTela); }),
            h('button.prim', { onclick: novo }, icone('mais', 16), 'Novo')]),
        h('div.editor.anima', h('aside.cartao.lista-lado', busca,
          h('div.lista-info', h('span.sutil', d.arquivos.length + ' arquivo(s)'), h('div.seg.mini', [['data', 'Recentes'], ['vistas', 'Mais vistos']].map(function (o) { var b = h('button' + (o[0] === ordem ? '.ativo' : ''), { type: 'button', onclick: function () { ordem = o[0]; $$('button', b.parentNode).forEach(function (x) { x.classList.remove('ativo'); }); b.classList.add('ativo'); desenharLista(busca.value.toLowerCase()); } }, o[1]); return b; }))),
          lista), area));
    });
  };

  // ---------- Cadastros ----------
  abas.cadastros = function (f) {
    f = f || estado.filtroCad || { busca: '', pagina: 1, filtro: '', ordem: 'recentes' }; estado.filtroCad = f;
    return Promise.all([api('usuarios', undefined, '&busca=' + encodeURIComponent(f.busca) + '&pagina=' + f.pagina + '&filtro=' + f.filtro + '&ordem=' + f.ordem), api('cadastros_stats', undefined, '&dias=' + estado.dias)]).then(function (r) {
      var d = r[0], st = r[1];
      var campoBusca = h('input', { type: 'search', placeholder: 'Usuário, e-mail, telefone ou nick', value: f.busca });
      var sel = h('select', [['', 'Todos'], ['pendentes', 'E-mail pendente'], ['ativos', 'Ativos (7 dias)'], ['inativos', 'Sumidos (30+ dias)'], ['equipe', 'Equipe (mod/admin)'], ['banidos', 'Suspensos'], ['aqw', 'Jogam AQW'], ['aq3d', 'Jogam AQ3D'], ['infinity', 'Jogam Infinity']].map(function (o) { return h('option', { value: o[0], selected: o[0] === f.filtro }, o[1]); }));
      var ord = h('select', [['recentes', 'Mais recentes'], ['antigos', 'Mais antigos'], ['acesso', 'Último acesso'], ['mensagens', 'Mais mensagens'], ['nome', 'Nome (A–Z)']].map(function (o) { return h('option', { value: o[0], selected: o[0] === f.ordem }, o[1]); }));
      var ir = function (mud) { carregandoTela(); abas.cadastros(Object.assign({}, f, mud)).catch(erroTela); };
      var form = h('form.filtros', { onsubmit: function (e) { e.preventDefault(); ir({ busca: campoBusca.value, filtro: sel.value, ordem: ord.value, pagina: 1 }); } },
        h('div.tab-busca', icone('busca', 16), campoBusca), sel, ord, h('button', { type: 'submit' }, 'Filtrar'));
      sel.addEventListener('change', function () { form.requestSubmit(); }); ord.addEventListener('change', function () { form.requestSubmit(); });
      var paginas = Math.ceil(d.total / 50);
      var acum = st.acumulado, serieAcum = st.serie.map(function (x) { acum += x.n; return { dia: x.dia, n: acum }; });
      montar(
        topo('Cadastros', 'Contas da comunidade. Dados pessoais só para administrar a comunidade (LGPD).', [seletorDias(function () { abrir('cadastros'); }),
          h('a.btn', { href: '/api/admin.php?acao=exportar_usuarios' }, icone('baixar', 16), 'Exportar CSV')]),
        h('div.kpis',
          kpi('Contas', st.total, { icone: 'cadastros', cor: COR.ouro, spark: st.serie.slice(-14) }),
          kpi('E-mail confirmado', pct(st.confirmados, st.total), { casas: 1, sufixo: '%', icone: 'enquetes', cor: COR.verde, sub: nf.format(st.confirmados) + ' contas' }),
          kpi('Ativos hoje', st.ativos1, { icone: 'raio', cor: COR.laranja, sub: nf.format(st.ativos7) + ' em 7 dias · ' + nf.format(st.ativos30) + ' em 30' }),
          kpi('Com nick do jogo', st.comNick, { icone: 'avaliador', cor: COR.azul, sub: nf1.format(pct(st.comNick, st.total)) + '% das contas' }),
          kpi('Com sino ativado', st.comPush, { icone: 'sino', cor: COR.amarelo, sub: 'contas logadas que ativaram' }),
          kpi('Suspensos', st.suspensos, { icone: 'alerta', cor: COR.rosa, alerta: st.suspensos > 0 })),
        grade('g21',
          cartao('Crescimento da comunidade', grafico([{ nome: 'contas (acumulado)', dados: serieAcum, cor: COR.ouro }, { nome: 'novos por dia', dados: st.serie, cor: COR.verde, area: false }, { nome: 'logins por dia', dados: st.logins, cor: COR.azul, area: false }], { altura: 220, totais: false })),
          cartao('Jogos da comunidade', rosca(st.jogos.map(function (x) { return { chave: x.chave.toUpperCase(), n: x.n }; }), { rotulo: 'marcações', cores: [COR.ouro, COR.azul, COR.laranja] }))),
        h('div.anima', form),
        cartao(null, tabela([
          { t: 'Usuário', v: function (u) { return h('div.usu', avatar(u.usuario, u.cor), h('div', h('b', u.usuario), ' ', u.papel !== 'player' ? tag(u.papel, 'ouro') : null, h('small.sutil', u.email))); } },
          { t: 'Jogos e nicks', v: function (u) { return h('div', u.jogos.split(',').filter(Boolean).map(function (j) { var n = u['nick_' + j]; return tag(j + (n ? ': ' + n : '')); })); } },
          { t: 'Situação', v: function (u) { var ban = u.banido_ate && data(u.banido_ate) > new Date(); return h('div', u.confirmado ? tag('confirmado', 'ok') : tag('pendente'), ban ? tag('suspenso', 'ruim') : null); } },
          { t: 'Msgs', num: true, v: function (u) { return nf.format(u.mensagens); } },
          { t: 'Criado', v: function (u) { return h('span', { title: dataBR(u.criado) }, relativo(u.criado)); } },
          { t: 'Último acesso', v: function (u) { return u.ultimo_acesso ? h('span', { title: dataBR(u.ultimo_acesso) }, relativo(u.ultimo_acesso)) : '—'; } },
          { t: '', v: function () { return h('span.ico-btn', icone('seta', 15)); } }], d.usuarios, { vazio: 'Nenhum cadastro encontrado.', aoClicar: function (u) { detalheUsuario(u.id); } }),
          { sub: nf.format(d.total) + ' conta(s) com esse filtro. Clique numa linha para ver tudo e agir.' }),
        paginas > 1 ? h('div.paginacao.anima', h('button', { disabled: f.pagina <= 1, onclick: function () { ir({ pagina: f.pagina - 1 }); } }, '‹ Anterior'), h('span', 'Página ' + f.pagina + ' de ' + paginas), h('button', { disabled: f.pagina >= paginas, onclick: function () { ir({ pagina: f.pagina + 1 }); } }, 'Próxima ›')) : null);
    });
  };

  // Gaveta com tudo sobre uma conta
  function detalheUsuario(id) {
    var gaveta = h('aside.gaveta', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Detalhes da conta' }, h('div.sk.sk-cartao'));
    var fundo = h('div.gaveta-fundo', gaveta);
    function fechar() { fundo.classList.add('saindo'); setTimeout(function () { fundo.remove(); }, 260); document.removeEventListener('keydown', tecla); }
    function tecla(e) { if (e.key === 'Escape') fechar(); }
    fundo.addEventListener('mousedown', function (e) { if (e.target === fundo) fechar(); });
    document.addEventListener('keydown', tecla);
    document.body.appendChild(fundo);
    requestAnimationFrame(function () { fundo.classList.add('in'); });
    function carregar() {
      api('usuario_detalhe', undefined, '&id=' + id).then(function (d) {
        var u = d.usuario, ban = u.banido_ate && data(u.banido_ate) > new Date();
        function op(dados, msg, perigo) {
          return function () { (msg ? confirmar(msg, { perigo: perigo, botao: 'Sim' }) : Promise.resolve(true)).then(function (ok) { if (!ok) return; dados.id = u.id; api('usuario_acao', dados).then(function () { toast('Feito.', 'ok'); if (dados.op === 'excluir') { fechar(); if (estado.aba === 'cadastros') abrir('cadastros'); } else carregar(); }).catch(falhou); }); };
        }
        function suspender() {
          janela('Suspender ' + u.usuario, h('div.form-col',
            campo('Por quantos dias', { tag: 'select', name: 'dias', value: '7', opcoes: [['1', '1 dia'], ['3', '3 dias'], ['7', '7 dias'], ['30', '30 dias'], ['365', '1 ano'], ['3650', 'Para sempre (10 anos)']] }),
            campo('Motivo (aparece para a pessoa)', { name: 'motivo', value: 'Desrespeito às regras do bate-papo', maxlength: 200 }),
            h('label.check', h('input', { type: 'checkbox', name: 'limparChat', checked: true }), 'Ocultar as mensagens dela das últimas 24 horas')),
          [{ texto: 'Cancelar' }, { texto: 'Suspender', principal: true, perigo: true }]).then(function (v) { if (v) op({ op: 'banir', dias: +v.dias, motivo: v.motivo, limparChat: v.limparChat })(); });
        }
        function editar() {
          var jogos = u.jogos.split(',');
          janela('Editar ' + u.usuario, h('div.form-col',
            campo('E-mail', { name: 'email', type: 'email', value: u.email, required: true }),
            campo('Telefone', { name: 'telefone', value: u.telefone || '' }),
            h('div.campo', h('span', 'Jogos'), h('div.acoes', ['aqw', 'aq3d', 'infinity'].map(function (j) { return h('label.check', h('input', { type: 'checkbox', name: 'jogos', value: j, 'data-multi': '1', checked: jogos.indexOf(j) >= 0 }), j.toUpperCase()); }))),
            campo('Nick no AQW', { name: 'nick_aqw', value: u.nick_aqw || '', maxlength: 30 }), campo('Nick no AQ3D', { name: 'nick_aq3d', value: u.nick_aq3d || '', maxlength: 30 }),
            campo('Nick no Infinity', { name: 'nick_infinity', value: u.nick_infinity || '', maxlength: 30 })),
          [{ texto: 'Cancelar' }, { texto: 'Salvar', principal: true }]).then(function (v) { if (v) op(Object.assign({ op: 'editar' }, v))(); });
        }
        var t = d.totais;
        gaveta.replaceChildren(
          h('div.gaveta-topo', h('div.usu.grande', avatar(u.usuario, u.cor), h('div', h('h2', u.usuario), h('div', u.papel !== 'player' ? tag(u.papel, 'ouro') : tag('player'), u.confirmado ? tag('e-mail confirmado', 'ok') : tag('e-mail pendente'), ban ? tag('suspenso até ' + dataBR(u.banido_ate), 'ruim') : null))),
            h('button.ico-btn', { 'aria-label': 'Fechar', onclick: fechar }, icone('fechar'))),
          h('div.gaveta-corpo',
            h('div.mini-kpis', [['Mensagens', t.mensagens], ['Ocultas', t.ocultas], ['Denúncias recebidas', t.denunciasRecebidas], ['Denúncias feitas', t.denunciasFeitas], ['Sinos', t.push]].map(function (x) { return h('div.mini-kpi', h('b', nf.format(x[1])), h('span', x[0])); })),
            h('dl.ficha',
              h('dt', 'E-mail'), h('dd', u.email), h('dt', 'Telefone'), h('dd', u.telefone || '—'),
              h('dt', 'Jogos'), h('dd', u.jogos.split(',').filter(Boolean).map(function (j) { return tag(j + (u['nick_' + j] ? ': ' + u['nick_' + j] : '')); })),
              h('dt', 'Criado'), h('dd', dataBR(u.criado)), h('dt', 'Último acesso'), h('dd', u.ultimo_acesso ? dataBR(u.ultimo_acesso) + ' (' + relativo(u.ultimo_acesso) + ')' : '—'),
              h('dt', 'Termos e idade'), h('dd', (+u.maior13 ? '13+ confirmado' : '—') + (u.aceite_termos ? ' · termos aceitos em ' + diaBR(u.aceite_termos) : '')),
              ban ? [h('dt', 'Suspensão'), h('dd', (u.ban_motivo || 'sem motivo') + ' · até ' + dataBR(u.banido_ate))] : null,
              d.ranking ? [h('dt', 'Ranking de badges'), h('dd', nf.format(d.ranking.badges) + ' badges · nível ' + d.ranking.nivel + (d.ranking.guild ? ' · ' + d.ranking.guild : ''))] : null,
              d.avaliacao ? [h('dt', 'Avaliador'), h('dd', 'nota ' + nf1.format(d.avaliacao.nota) + (+d.avaliacao.no_ranking ? ' · no ranking' : ''))] : null,
              h('dt', 'Sessões ativas'), h('dd', d.sessoes.length ? d.sessoes.length + ' (última ' + relativo(d.sessoes[0].criado) + ')' : 'nenhuma')),
            h('div.gaveta-acoes',
              h('button', { onclick: editar }, 'Editar dados'),
              !u.confirmado ? h('button', { onclick: op({ op: 'confirmar' }) }, 'Confirmar e-mail') : null,
              !u.confirmado ? h('button', { onclick: op({ op: 'reenviar' }, 'Reenviar o e-mail de confirmação para ' + u.email + '?') }, 'Reenviar confirmação') : null,
              h('button', { onclick: op({ op: 'senha' }, 'Mandar para ' + u.email + ' um link para criar uma nova senha (vale 1 hora)?') }, 'Enviar link de nova senha'),
              d.sessoes.length ? h('button', { onclick: op({ op: 'sessoes' }, 'Desconectar ' + u.usuario + ' de todos os aparelhos?') }, 'Desconectar de tudo') : null,
              t.mensagens ? h('button', { onclick: op({ op: 'limpar_chat' }, 'Ocultar todas as ' + t.mensagens + ' mensagens de ' + u.usuario + ' no chat?', true) }, 'Ocultar todas as mensagens') : null,
              ban ? h('button', { onclick: op({ op: 'desbanir' }) }, 'Tirar suspensão') : h('button.perigo', { onclick: suspender }, 'Suspender'),
              h('select', { 'aria-label': 'Mudar papel', onchange: function () { var v = this.value; this.value = ''; if (v) op({ op: 'papel', papel: v }, 'Mudar o papel de ' + u.usuario + ' para ' + v + '?')(); } },
                h('option', { value: '' }, 'Mudar papel…'), h('option', { value: 'player' }, 'player'), h('option', { value: 'mod' }, 'moderador'), h('option', { value: 'admin' }, 'admin')),
              h('button.perigo', { onclick: op({ op: 'excluir' }, 'Excluir a conta de ' + u.usuario + ' para sempre? As mensagens dela viram "[mensagem apagada]". Não dá para desfazer.', true) }, icone('lixo', 16), 'Excluir conta')),
            h('h3', 'Últimas mensagens'),
            d.mensagens.length ? h('ul.msgs', d.mensagens.map(function (m) { return h('li' + (+m.oculto ? '.oculta' : ''), h('div.msg-topo', tag('#' + m.sala), h('time', relativo(m.criado)), +m.denuncias ? tag(m.denuncias + ' denúncia(s)', 'ruim') : null, +m.oculto ? tag('oculta', 'ruim') : null), h('p', m.texto)); })) : vazio('Nenhuma mensagem no chat.'),
            d.historico.length ? [h('h3', 'Histórico de moderação'), h('ul.linha-tempo.compacta', d.historico.map(function (x) { return h('li', h('i', { style: { background: COR.laranja } }), h('div', h('b', x.acao.replace('usuario_', '')), h('span.sutil', ' por ' + (x.usuario || '—'))), h('time', relativo(x.criado))); }))] : null));
      }).catch(function (e) { gaveta.replaceChildren(h('div.gaveta-corpo', h('p.erro', e.message), h('button', { onclick: fechar }, 'Fechar'))); });
    }
    carregar();
  }

  // ---------- Chat e denúncias ----------
  abas.chat = function (f) {
    f = f || estado.filtroChat || { sala: '', busca: '', filtro: '' }; estado.filtroChat = f;
    return api('chat', undefined, '&sala=' + f.sala + '&busca=' + encodeURIComponent(f.busca) + '&filtro=' + f.filtro).then(function (d) {
      bolhaDenuncias(d.denuncias.length);
      var recarregar = function () { abas.chat(f).catch(erroTela); };
      function op(ids, o, msg, perigo) { return function () { (msg ? confirmar(msg, { perigo: perigo, botao: 'Sim' }) : Promise.resolve(true)).then(function (ok) { if (!ok) return; api('chat_acao', { ids: [].concat(ids), op: o }).then(function (r) { toast(r.n > 1 ? r.n + ' mensagens atualizadas.' : 'Feito.', 'ok'); recarregar(); }).catch(falhou); }); }; }
      var marcadas = {};
      var barraLote = h('div.lote', { hidden: true });
      function atualizarLote() {
        var ids = Object.keys(marcadas).filter(function (k) { return marcadas[k]; });
        barraLote.hidden = !ids.length;
        barraLote.replaceChildren(h('b', ids.length + ' selecionada(s)'), h('button.mini', { onclick: op(ids, 'ocultar') }, 'Ocultar'), h('button.mini', { onclick: op(ids, 'restaurar') }, 'Restaurar'), h('button.mini.perigo', { onclick: op(ids, 'apagar', 'Apagar ' + ids.length + ' mensagem(ns) para sempre?', true) }, 'Apagar'));
      }
      function suspender(uid) { detalheUsuario(uid); }
      var campoBusca = h('input', { type: 'search', placeholder: 'Buscar texto ou usuário', value: f.busca });
      var sel = h('select', ['', 'geral', 'aqw', 'aq3d', 'infinity'].map(function (x) { return h('option', { value: x, selected: x === f.sala }, x ? '#' + x : 'Todas as salas'); }));
      var filt = h('select', [['', 'Todas as mensagens'], ['denunciadas', 'Já denunciadas'], ['ocultas', 'Ocultas']].map(function (o) { return h('option', { value: o[0], selected: o[0] === f.filtro }, o[1]); }));
      var form = h('form.filtros', { onsubmit: function (e) { e.preventDefault(); carregandoTela(); abas.chat({ sala: sel.value, busca: campoBusca.value, filtro: filt.value }).catch(erroTela); } }, h('div.tab-busca', icone('busca', 16), campoBusca), sel, filt, h('button', { type: 'submit' }, 'Filtrar'));
      sel.addEventListener('change', function () { form.requestSubmit(); }); filt.addEventListener('change', function () { form.requestSubmit(); });
      var cfg = d.config;
      var regras = h('form.form-col', { onsubmit: function (e) {
        e.preventDefault(); var v = coletar(regras);
        api('chat_config', { fechado: v.fechado, mensagem: v.mensagem, palavras: v.palavras }).then(function (r) { toast('Regras salvas (' + r.palavras + ' palavra(s) bloqueadas extras).', 'ok'); recarregar(); }).catch(falhou);
      } },
        h('label.interruptor', h('input', { type: 'checkbox', name: 'fechado', checked: cfg.fechado }), h('i'), h('span', h('b', 'Fechar o chat para mensagens novas'), h('small.sutil', 'A equipe (mod e admin) continua podendo escrever.'))),
        campo('Mensagem para quem tentar escrever com o chat fechado', { name: 'mensagem', value: cfg.mensagem, maxlength: 200, placeholder: 'O bate-papo está fechado para mensagens novas no momento. Volte daqui a pouco.' }),
        campo('Palavras bloqueadas extras (uma por linha)', { tag: 'textarea', name: 'palavras', value: cfg.palavras, rows: 4, placeholder: 'golpe\nvendo conta' }, 'Somam-se à lista padrão de palavrões. Viram *** na hora de enviar.'),
        h('div', h('button.prim', { type: 'submit' }, 'Salvar regras')));
      var s = d.stats;
      montar(
        topo('Chat e denúncias', 'Mensagens com 3 denúncias somem sozinhas até você revisar. Clique no nome de alguém para ver a conta e agir.', h('button', { onclick: recarregar }, icone('atualizar', 16), 'Atualizar')),
        h('div.kpis',
          kpi('Denúncias abertas', d.denuncias.length, { icone: 'alerta', cor: COR.laranja, alerta: d.denuncias.length > 0 }),
          kpi('Mensagens hoje', s.hoje, { icone: 'chat', cor: COR.ouro }), kpi('Mensagens (7 dias)', s.semana, { icone: 'chat', cor: COR.azul, sub: s.autores7 + ' pessoa(s) escreveram' }),
          kpi('Ocultadas (7 dias)', s.ocultas7, { icone: 'olho', cor: COR.rosa }), kpi('Denúncias (7 dias)', s.denuncias7, { icone: 'alerta', cor: COR.roxo }), kpi('No chat agora', s.online, { icone: 'raio', cor: COR.verde })),
        cartao('Denúncias abertas', d.denuncias.length ? h('div.denuncias', d.denuncias.map(function (x) {
          return h('article.denuncia.anima', h('div.den-topo', h('button.link-usu', { onclick: function () { suspender(x.usuario_id); } }, avatar(x.usuario), h('b', x.usuario)), tag('#' + x.sala), h('time', relativo(x.criado)), x.oculto ? tag('oculta', 'ruim') : null, h('span.den-n', x.n + ' denúncia(s)')),
            h('blockquote', x.texto), h('p.sutil', 'Motivos: ' + (x.motivos || 'não informado')),
            h('div.acoes', h('button.mini', { onclick: op(x.mensagem_id, 'resolver') }, '✓ Está ok'), h('button.mini', { onclick: op(x.mensagem_id, 'ocultar') }, 'Ocultar'), h('button.mini.perigo', { onclick: op(x.mensagem_id, 'apagar', 'Apagar a mensagem para sempre?', true) }, 'Apagar'), h('button.mini.perigo', { onclick: function () { suspender(x.usuario_id); } }, 'Ver conta e suspender')));
        })) : vazio('Nenhuma denúncia aberta. Comunidade tranquila.'), { cls: d.denuncias.length ? 'destaque-laranja' : '' }),
        grade('g2',
          cartao('Regras do chat', regras, { sub: cfg.fechado ? 'O chat está FECHADO agora.' : 'O chat está aberto.' }),
          cartao('Mensagens por sala (14 dias)', grafico(['geral', 'aqw', 'aq3d', 'infinity'].map(function (x, i) { return { nome: '#' + x, dados: d.salas[x], cor: PALETA[i], area: i === 0 }; }), { altura: 220 }))),
        h('div.anima', form),
        cartao('Mensagens (' + d.mensagens.length + ')', h('div', barraLote, tabela([
          { t: '', v: function (m) { return h('input', { type: 'checkbox', 'aria-label': 'Selecionar', onchange: function () { marcadas[m.id] = this.checked; atualizarLote(); } }); } },
          { t: 'Quando', v: function (m) { return h('span', { title: dataBR(m.criado) }, relativo(m.criado)); } }, { t: 'Sala', v: function (m) { return tag('#' + m.sala); } },
          { t: 'Usuário', tit: true, v: function (m) { return h('button.link-usu', { onclick: function () { detalheUsuario(m.usuario_id); } }, avatar(m.usuario, m.cor), h('b', m.usuario)); } },
          { t: 'Mensagem', cls: 'msg-col', v: function (m) { return h('div', h('span' + (m.oculto ? '.riscado' : ''), m.texto), m.oculto ? tag('oculta: ' + (m.motivo_oculto || ''), 'ruim') : null, +m.denuncias ? tag(m.denuncias + ' denúncia(s)', 'ouro') : null); } },
          { t: '', v: function (m) { return h('div.acoes', m.oculto ? h('button.mini', { onclick: op(m.id, 'restaurar') }, 'Restaurar') : h('button.mini', { onclick: op(m.id, 'ocultar') }, 'Ocultar'), h('button.ico-btn.perigo', { 'aria-label': 'Apagar', title: 'Apagar', onclick: op(m.id, 'apagar', 'Apagar a mensagem para sempre?', true) }, icone('lixo', 15))); } }],
          d.mensagens, { vazio: 'Nenhuma mensagem com esse filtro.', porPagina: 40 }))));
    });
  };

  // ---------- Aviso no topo do site ----------
  abas.avisos = function () {
    return api('aviso').then(function (d) {
      var a = d.aviso || {};
      var noAr = a.texto && (!a.ate || data(a.ate) > new Date());
      var form = h('form.form-col');
      var prev = h('div.aviso-prev');
      var cores = { info: COR.azul, evento: COR.ouro, alerta: COR.laranja };
      function desenhar() {
        var v = coletar(form), c = cores[v.tipo] || COR.azul;
        prev.style.setProperty('--c', c);
        preencher(prev, h('span', v.texto || 'Escreva o aviso para ver a prévia.'), v.link ? h('a', { href: '#' }, v.botao || 'Ver mais') : null, h('i', '×'));
      }
      var ate = a.ate ? a.ate.replace(' ', 'T').slice(0, 16) : '';
      form.append(
        campo('Texto do aviso', { name: 'texto', value: a.texto || '', maxlength: 160, placeholder: 'Ex.: Evento de Natal no ar! Veja o guia completo das recompensas.' }, 'Até 160 caracteres. Aparece numa faixa no topo de todas as páginas.'),
        grade('g2', campo('Link (opcional)', { name: 'link', value: a.link || '', placeholder: '/guias/evento-de-natal/ ou https://…' }), campo('Texto do botão', { name: 'botao', value: a.botao || '', maxlength: 30, placeholder: 'Ver o guia' })),
        grade('g2', campo('Estilo', { tag: 'select', name: 'tipo', value: a.tipo || 'info', opcoes: [['info', 'Informação (azul)'], ['evento', 'Evento (dourado)'], ['alerta', 'Alerta (laranja)']] }),
          campo('Tirar do ar em (opcional)', { name: 'ate', type: 'datetime-local', value: ate })));
      form.addEventListener('input', desenhar); form.addEventListener('change', desenhar);
      desenhar();
      montar(
        topo('Aviso no site', 'Uma faixa no topo de todas as páginas para eventos, manutenção ou novidades. Quem fecha não vê de novo o mesmo aviso.'),
        h('div.estado-aviso.anima.' + (noAr ? 'on' : 'off'), h('span.pulso'), noAr ? h('span', 'No ar desde ' + dataBR(a.criado) + (a.ate ? ' até ' + dataBR(a.ate) : ', sem data para sair')) : h('span', a.texto ? 'O último aviso já saiu do ar.' : 'Nenhum aviso no ar.')),
        grade('g2',
          cartao('Escrever aviso', h('div', form, h('div.acoes', { style: { 'margin-top': '14px' } },
            h('button.prim', { onclick: function () { var v = coletar(form); api('aviso_salvar', v).then(function () { toast('Aviso publicado. Aparece no site em até 2 minutos.', 'ok'); abrir('avisos'); }).catch(falhou); } }, icone('avisos', 16), 'Publicar aviso'),
            a.texto ? h('button.perigo', { onclick: function () { confirmar('Tirar o aviso do ar?').then(function (ok) { if (ok) api('aviso_salvar', { texto: '' }).then(function () { toast('Aviso removido.', 'ok'); abrir('avisos'); }).catch(falhou); }); } }, 'Tirar do ar') : null))),
          cartao('Prévia', h('div', h('div.navegador', h('div.nav-barra', h('i'), h('i'), h('i'), h('span', 'aqwbrasil.com.br')), prev, h('div.nav-pagina', h('div'), h('div'), h('div'))),
            h('p.sutil', 'O aviso não aparece no painel admin, só no site.')))));
    });
  };

  // ---------- Enquetes ----------
  abas.enquetes = function () {
    return api('enquetes').then(function (d) {
      var banco = d.banco.map(function (e) { return { id: e.id, pergunta: e.pergunta, opcoes: e.opcoes.slice() }; });
      var editorCaixa = h('div.enq-editor');
      var sujo = false, botaoSalvar;
      function marcarSujo() { sujo = true; if (botaoSalvar) botaoSalvar.disabled = false; }
      function desenharEditor() {
        editorCaixa.replaceChildren.apply(editorCaixa, banco.map(function (e, i) {
          return h('div.enq-item.anima', h('div.enq-num', String(i + 1)),
            h('div.enq-campos',
              h('input.enq-perg', { value: e.pergunta, maxlength: 140, placeholder: 'Pergunta', 'aria-label': 'Pergunta ' + (i + 1), oninput: function () { e.pergunta = this.value; marcarSujo(); } }),
              h('div.enq-ops', e.opcoes.map(function (o, j) {
                return h('div.enq-op', h('input', { value: o, maxlength: 60, 'aria-label': 'Opção ' + (j + 1), oninput: function () { e.opcoes[j] = this.value; marcarSujo(); } }),
                  e.opcoes.length > 2 ? h('button.ico-btn', { type: 'button', 'aria-label': 'Tirar opção', onclick: function () { e.opcoes.splice(j, 1); marcarSujo(); desenharEditor(); } }, icone('fechar', 14)) : null);
              }), e.opcoes.length < 6 ? h('button.mini', { type: 'button', onclick: function () { e.opcoes.push(''); marcarSujo(); desenharEditor(); } }, '+ opção') : null)),
            h('div.enq-mover',
              h('button.ico-btn', { type: 'button', 'aria-label': 'Subir', disabled: i === 0, onclick: function () { banco.splice(i - 1, 0, banco.splice(i, 1)[0]); marcarSujo(); desenharEditor(); } }, '↑'),
              h('button.ico-btn', { type: 'button', 'aria-label': 'Descer', disabled: i === banco.length - 1, onclick: function () { banco.splice(i + 1, 0, banco.splice(i, 1)[0]); marcarSujo(); desenharEditor(); } }, '↓'),
              h('button.ico-btn.perigo', { type: 'button', 'aria-label': 'Apagar enquete', onclick: function () { banco.splice(i, 1); marcarSujo(); desenharEditor(); } }, icone('lixo', 14))));
        }));
        escalonar(editorCaixa);
      }
      desenharEditor();
      botaoSalvar = h('button.prim', { disabled: true, onclick: function () {
        confirmar('Gravar o banco com ' + banco.length + ' enquete(s) no GitHub? A ordem do rodízio pode mudar a partir de amanhã.').then(function (ok) {
          if (!ok) return; botaoSalvar.disabled = true;
          api('enquetes_salvar', { enquetes: banco, inicio: d.inicio }).then(function (r) { toast('Banco salvo (' + r.total + ' enquetes). O site atualiza em 3 a 5 minutos.', 'ok'); sujo = false; }).catch(function (e) { botaoSalvar.disabled = false; falhou(e); });
        });
      } }, 'Salvar no site');
      var hoje = d.agenda[0] ? d.banco[d.agenda[0].indice] : null;
      montar(
        topo('Enquetes', d.banco.length + ' perguntas no rodízio diário. Média de ' + nf1.format(d.mediaVotos) + ' votos por dia nos últimos 30 dias.'),
        grade('g21',
          cartao('Resultados (últimos 90 dias)', d.dias.length ? h('div.enq-resultados', d.dias.map(function (e) {
            var max = Math.max.apply(null, e.opcoes.map(function (_, i) { return e.votos[i] || 0; }).concat([0]));
            return h('div.enq.anima', h('p.sutil', diaBR(e.dia) + ' · ' + nf.format(e.total) + ' voto(s)'), h('h3', e.pergunta),
              e.opcoes.map(function (o, i) { var v = e.votos[i] || 0, p = e.total ? Math.round(v * 100 / e.total) : 0; return h('div.op' + (v === max && v ? '.lider' : ''), h('div', h('i', { style: { '--w': p + '%' } }), h('span', o)), h('span.sutil', p + '% (' + v + ')')); }));
          })) : vazio('Nenhum voto ainda.')),
          cartao('Próximos 14 dias', h('ul.agenda', d.agenda.map(function (a, i) {
            var e = d.banco[a.indice];
            return h('li.anima' + (i === 0 ? '.hoje' : ''), h('time', i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : new Date(a.dia + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })), h('span', e ? e.pergunta : '—'));
          })), { sub: hoje ? 'Hoje: ' + hoje.pergunta : null })),
        cartao('Banco de perguntas', h('div', editorCaixa, h('div.acoes', { style: { 'margin-top': '14px' } },
          h('button', { onclick: function () { banco.push({ id: '', pergunta: '', opcoes: ['', ''] }); marcarSujo(); desenharEditor(); var ult = editorCaixa.lastChild; if (ult) { ult.scrollIntoView({ behavior: 'smooth', block: 'center' }); $('input', ult).focus(); } } }, icone('mais', 16), 'Nova enquete'), botaoSalvar)),
          { sub: 'Edite, reordene ou crie perguntas. Ao salvar, o arquivo public/dados/enquetes.json é gravado no GitHub.' }));
    });
  };

  // ---------- Notificações push ----------
  abas.push = function () {
    return api('push_stats').then(function (d) {
      var form = h('form.form-col');
      var prev = h('div.notif-prev');
      function desenhar() { var v = coletar(form); prev.replaceChildren(h('img', { src: '/icone-192.png', alt: '', width: 40, height: 40 }), h('div', h('b', v.titulo || 'Título da notificação'), h('p', v.corpo || 'Texto curto que aparece embaixo.'), h('small', 'aqwbrasil.com.br'))); }
      form.append(
        campo('Título', { name: 'titulo', maxlength: 120, required: true, placeholder: 'Ex.: Evento novo no AQW hoje!' }),
        campo('Texto', { name: 'corpo', maxlength: 180, required: true, placeholder: 'Ex.: Veja como pegar todas as recompensas antes que acabe.' }),
        grade('g2', campo('Link (do site)', { name: 'url', value: '/', required: true }), campo('Imagem grande (opcional, https)', { name: 'imagem', placeholder: 'https://aqwbrasil.com.br/…jpg' })),
        campo('Para quem', { tag: 'select', name: 'publico', value: 'teste', opcoes: [['teste', 'Só para mim (teste)'], ['todos', 'Todos os inscritos (' + d.inscritos + ')'], ['noticias', 'Quem quer notícias (' + d.prefs.noticias + ')'], ['guias', 'Quem quer guias (' + d.prefs.guias + ')'], ['videos', 'Quem quer vídeos (' + d.prefs.videos + ')']] }));
      form.addEventListener('input', desenhar); desenhar();
      var botao = h('button.prim', { onclick: function () {
        var v = coletar(form); if (!v.titulo || !v.corpo) return toast('Preencha título e texto.', 'erro');
        (v.publico === 'teste' ? Promise.resolve(true) : confirmar('Enviar a notificação agora para ' + $('option:checked', form).textContent.toLowerCase() + '? Não dá para desfazer.', { botao: 'Enviar' })).then(function (ok) {
          if (!ok) return; botao.disabled = true;
          api('push_enviar', v).then(function (r) { toast('Enviado para ' + r.enviados + ' navegador(es)' + (r.falhas ? ' (' + r.falhas + ' falha(s))' : '') + '.', 'ok'); if (v.publico !== 'teste') abrir('push'); }).catch(falhou).finally(function () { botao.disabled = false; });
        });
      } }, icone('sino', 16), 'Enviar');
      var totalEnv = soma(d.envios, 'enviados'), totalCliq = soma(d.envios, 'cliques');
      montar(
        topo('Notificações push', 'Notícias, guias e vídeos novos são avisados sozinhos pelo cron a cada 10 minutos. Aqui você manda avisos especiais.'),
        !d.biblioteca ? h('div.alertas.anima', h('div.alerta-item.alto', icone('alerta', 16), h('span', 'A biblioteca de envio não está instalada no servidor. Rode o robô "Bibliotecas PHP" em Robôs.'))) : null,
        h('div.kpis',
          kpi('Inscritos', d.inscritos, { icone: 'sino', cor: COR.ouro, spark: d.serie.slice(-14) }), kpi('Recebendo', d.ativos, { icone: 'raio', cor: COR.verde, sub: 'sem falhas de entrega' }),
          kpi('Logados com sino', d.logados, { icone: 'cadastros', cor: COR.azul }), kpi('Cliques (30 dias)', soma(d.cliques, 'n'), { icone: 'olho', cor: COR.laranja, spark: d.cliques.slice(-14) }),
          kpi('Taxa de clique', pct(totalCliq, totalEnv), { casas: 1, sufixo: '%', icone: 'desempenho', cor: COR.roxo, sub: 'nos últimos envios' }), kpi('Seus navegadores', d.meus, { icone: 'globo', cor: COR.cinza, sub: d.meus ? 'pode testar' : 'ative o sino no site' })),
        grade('g2',
          cartao('Enviar notificação', h('div', form, h('div.acoes', { style: { 'margin-top': '14px' } }, botao))),
          cartao('Prévia', h('div', h('div.notif-tela', prev), h('h3', { style: { 'margin-top': '18px' } }, 'Quem quer receber o quê'),
            barras([{ chave: 'Notícias', n: d.prefs.noticias }, { chave: 'Guias', n: d.prefs.guias }, { chave: 'Vídeos', n: d.prefs.videos }], { total: d.inscritos, cor: function (x, i) { return PALETA[i]; } })))),
        cartao('Inscrições, saídas e cliques (30 dias)', grafico([{ nome: 'novos inscritos', dados: d.serie, cor: COR.verde }, { nome: 'saíram', dados: d.saidas, cor: COR.rosa, area: false }, { nome: 'cliques', dados: d.cliques, cor: COR.laranja, area: false }], { altura: 220 })),
        cartao('Últimos envios', tabela([
          { t: 'Quando', v: function (x) { return h('span', { title: dataBR(x.criado) }, relativo(x.criado)); }, ordem: function (x) { return x.criado; } }, { t: 'Tipo', v: function (x) { return tag(x.tipo, x.tipo === 'manual' ? 'ouro' : ''); } },
          { t: 'Título', v: function (x) { return link(x.url, x.titulo); } }, { t: 'Entregues', num: true, v: function (x) { return nf.format(x.enviados); }, ordem: function (x) { return +x.enviados; } },
          { t: 'Falhas', num: true, v: function (x) { return nf.format(x.falhas); }, ordem: function (x) { return +x.falhas; } }, { t: 'Cliques', num: true, v: function (x) { return nf.format(x.cliques); }, ordem: function (x) { return +x.cliques; } },
          { t: 'Taxa', num: true, v: function (x) { return x.enviados ? nf1.format(pct(x.cliques, x.enviados)) + '%' : '—'; }, ordem: function (x) { return x.enviados ? x.cliques / x.enviados : 0; } }], d.envios, { vazio: 'Nenhum envio ainda.', porPagina: 15 })));
    });
  };

  // ---------- Robôs ----------
  var ROBOS = [['robo.yml', 'Notícias e vídeos', 'Busca notícias e vídeos novos e publica o site'], ['guias.yml', 'Guias', 'Escreve guias a partir da fila de pautas'], ['capas.yml', 'Capas e imagens', 'Gera as capas das matérias'],
    ['aqwdle.yml', 'Base do AQWdle', 'Atualiza os itens do jogo diário'], ['raridade.yml', 'Raridade dos itens', 'Atualiza a base que dá a nota do Avaliador'], ['retratos.yml', 'Retratos', 'Desenha os retratos das contas avaliadas'],
    ['relogio.yml', 'Relógio', 'Religa os agendamentos'], ['php-deps.yml', 'Bibliotecas PHP', 'Instala web-push e PHPMailer no servidor']];
  abas.robos = function () {
    return Promise.all([api('robos'), api('fila_guias').catch(function () { return null; })]).then(function (r) {
      var d = r[0], fila = r[1];
      function rodar(wf, nome) { return function (e) { var b = e.currentTarget; b.disabled = true; api('robos_rodar', { workflow: wf }).then(function () { toast(nome + ' disparado. Atualize em 1 minuto.', 'ok'); }).catch(falhou).finally(function () { setTimeout(function () { b.disabled = false; }, 4000); }); }; }
      var porArq = {}; d.robos.forEach(function (x) { porArq[x.arquivo] = x; });
      var estadoRobo = function (u) { if (!u) return ['sem execuções', 'neutro']; if (u.status !== 'completed') return ['rodando agora', 'rodando']; return u.resultado === 'success' ? ['ok', 'ok'] : u.resultado === 'cancelled' || u.resultado === 'skipped' ? [u.resultado === 'cancelled' ? 'cancelado' : 'pulado', 'neutro'] : ['falhou', 'ruim']; };
      var dur = function (sg) { return sg < 60 ? sg + ' s' : Math.round(sg / 60) + ' min'; };
      var outros = d.robos.filter(function (x) { return !ROBOS.some(function (r) { return r[0] === x.arquivo; }); });
      montar(
        topo('Robôs', 'O portal roda sozinho com robôs no GitHub Actions. Aqui você vê a saúde de cada um e dispara na hora.', [h('button', { onclick: function () { abrir('robos'); } }, icone('atualizar', 16), 'Atualizar'),
          h('button', { onclick: function (e) { var b = e.currentTarget; b.disabled = true; api('rodar_cron', {}).then(function (x) { toast('Cron rodou: ' + ((x.resultado && x.resultado.novos) || 0) + ' novidade(s) avisadas.', 'ok'); }).catch(falhou).finally(function () { b.disabled = false; }); } }, icone('sino', 16), 'Rodar cron das notificações')]),
        h('div.robos', ROBOS.map(function (rb) {
          var x = porArq[rb[0]], u = x && x.ultima, st = estadoRobo(u), taxa = x ? Math.round(x.ok * 100 / x.total) : null;
          return h('article.robo.anima.' + st[1], h('div.robo-topo', h('span.robo-ico', icone('robos', 20)), h('div', h('h3', rb[1]), h('small.sutil', rb[2])), h('span.robo-estado', h('i'), st[0])),
            h('dl.robo-dados', h('div', h('dt', 'Última'), h('dd', u ? h('a', { href: u.url, target: '_blank', rel: 'noopener' }, relativo(u.criado)) : '—')),
              h('div', h('dt', 'Sucesso'), h('dd', taxa === null ? '—' : taxa + '%')), h('div', h('dt', 'Duração média'), h('dd', x ? dur(x.duracao) : '—'))),
            taxa !== null ? h('div.robo-barra', h('i', { style: { '--w': taxa + '%' } })) : null,
            h('button', { onclick: rodar(rb[0], rb[1]) }, icone('play', 14), 'Rodar agora'));
        })),
        outros.length ? cartao('Outros robôs', barras(outros.map(function (x) { return { chave: x.nome, n: x.total, ok: x.ok }; }), { semPct: true, extra: function (x) { return tag(Math.round(x.ok * 100 / x.n) + '% ok', x.ok === x.n ? 'ok' : ''); }, corFixa: COR.azul }), { sub: 'Testes e sondas: só leitura' }) : null,
        cartao('Últimas execuções', tabela([
          { t: 'Robô', v: function (x) { return h('b', x.nome); }, ordem: function (x) { return x.nome; } }, { t: 'Gatilho', v: function (x) { return tag(({ schedule: 'agendado', push: 'commit', workflow_dispatch: 'manual', repository_dispatch: 'externo' })[x.evento] || x.evento); } },
          { t: 'Resultado', v: function (x) { var st = estadoRobo(x); return h('span.estado-ponto.' + st[1], h('i'), st[0]); } },
          { t: 'Quando', v: function (x) { return h('span', { title: dataBR(x.criado) }, relativo(x.criado)); }, ordem: function (x) { return x.criado; } },
          { t: 'Duração', num: true, v: function (x) { return x.status === 'completed' ? dur(Math.max(0, Math.round((new Date(x.fim) - new Date(x.inicio)) / 1000))) : '…'; } },
          { t: 'Commit', cls: 'msg-col', v: function (x) { return h('small.sutil', x.commit || ''); } },
          { t: '', v: function (x) { return h('a.ico-btn', { href: x.url, target: '_blank', rel: 'noopener', 'aria-label': 'Abrir no GitHub' }, icone('externo', 15)); } }], d.execucoes, { porPagina: 15 })),
        fila ? grade('g2',
          cartao('Fila de pautas de guias', tabela([{ t: 'Tema', v: function (x) { return h('div', h('b', x.tema || x.id), x.palavraChave ? h('small.sutil', ' · ' + x.palavraChave) : null); } }, { t: 'Jogo', v: function (x) { return tag(x.jogo || '—'); } }, { t: 'Tipo', v: function (x) { return x.tipo || '—'; } }],
            fila.fila, { vazio: 'Fila vazia: o robô de guias vai escolher sozinho.', porPagina: 10, busca: function (x) { return (x.tema || '') + ' ' + (x.palavraChave || ''); } }), { sub: 'Arquivo robo/guias-fila.json' }),
          cartao('Sinais de busca (Search Console)', tabela([{ t: 'Consulta', v: function (x) { return x.q; } }, { t: 'Impressões', num: true, v: function (x) { return nf.format(x.impressoes); }, ordem: function (x) { return +x.impressoes; } }, { t: 'Posição', num: true, v: function (x) { return nf1.format(x.posicao); }, ordem: function (x) { return -x.posicao; } }],
            fila.sinais.consultas, { porPagina: 10 }), { sub: fila.sinais.periodo ? 'Período: ' + fila.sinais.periodo : null })) : null);
    });
  };

  // ---------- Configurações ----------
  abas.config = function (busca) {
    busca = busca || '';
    return api('config', undefined, busca ? '&log=' + encodeURIComponent(busca) : '').then(function (d) {
      var tk = h('input', { type: 'password', placeholder: 'github_pat_…', autocomplete: 'off' });
      var maxKb = Math.max.apply(null, d.tabelas.map(function (t) { return +t.kb; }).concat([1]));
      function manut(op, texto, dias) { return function () { confirmar(texto, { perigo: true, botao: 'Limpar' }).then(function (ok) { if (ok) api('manutencao', { op: op, dias: dias }).then(function (r) { toast(nf.format(r.removidos) + ' registro(s) removidos.', 'ok'); abrir('config'); }).catch(falhou); }); }; }
      var buscaLog = h('input', { type: 'search', placeholder: 'Filtrar ações (ex.: usuario, conteudo, push)', value: busca });
      var ret = d.retencao;
      montar(
        topo('Configurações', 'Integrações, saúde do sistema, manutenção e registro de tudo o que foi feito no painel.'),
        grade('g2',
          cartao('Token do GitHub', h('div',
            h('p', d.githubToken ? tag('configurado: ' + d.githubToken, 'ok') : tag('não configurado', 'ruim')),
            h('p.sutil', 'Liga a gestão de conteúdo, enquetes e robôs. Crie em github.com → Settings → Developer settings → Fine-grained tokens, só para afpxmarketing/aqwbrasil, com Contents e Actions em Read and write. Fica guardado só no servidor.'),
            h('form.linha-form', { onsubmit: function (e) { e.preventDefault(); api('config_github', { token: tk.value }).then(function () { toast('Token salvo e testado.', 'ok'); abrir('config'); }).catch(falhou); } }, tk, h('button.prim', { type: 'submit' }, 'Salvar')))),
          cartao('Sistema', h('div', h('ul.status-lista',
            [['E-mail (confirmação e senha)', d.emailConfigurado, d.emailConfigurado ? d.emailRemetente : 'usando envio simples do servidor'], ['Notificações push', d.pushConfigurado, d.pushConfigurado ? 'chaves configuradas' : 'sem chaves'],
              ['Bibliotecas PHP', d.bibliotecas, d.bibliotecas ? 'instaladas' : 'faltando'], ['Cron das notificações', d.cronUltimo && (Date.now() - data(d.cronUltimo)) < 3600e3, d.cronUltimo ? 'último ' + relativo(d.cronUltimo) : 'nunca rodou']].map(function (x) {
              return h('li', h('span.estado-ponto.' + (x[1] ? 'ok' : 'ruim'), h('i')), h('b', x[0]), h('small.sutil', x[2]));
            }), h('li', h('span.estado-ponto.neutro', h('i')), h('b', 'Versões'), h('small.sutil', 'PHP ' + d.php + ' · banco ' + d.mysql + ' · esquema ' + d.schema))),
            h('div.acoes', h('button', { onclick: function () { api('testar_email', {}).then(function () { toast('E-mail de teste enviado para você.', 'ok'); }).catch(falhou); } }, 'Enviar e-mail de teste'))))),
        grade('g2',
          cartao('Banco de dados', d.tabelas.length ? h('div.barras', d.tabelas.map(function (t) {
            return h('div.barra.anima', h('div.barra-rot', h('span', t.nome)), h('div.barra-trilho', h('i', { style: { '--w': Math.max(1.5, t.kb * 100 / maxKb) + '%', background: COR.azul } })), h('div.barra-val', h('b', t.kb >= 1024 ? nf1.format(t.kb / 1024) + ' MB' : nf.format(t.kb) + ' KB'), h('small', '~' + nf.format(t.linhas) + ' linhas')));
          })) : vazio('Sem acesso ao tamanho das tabelas.'), { sub: 'Tamanho de cada tabela (dados + índices)' }),
          cartao('Manutenção e exportação', h('div.form-col',
            h('ul.status-lista',
              h('li', h('b', 'Acessos guardados desde'), h('small.sutil', diaBR(ret.acessosMaisAntigo))), h('li', h('b', 'Eventos guardados desde'), h('small.sutil', diaBR(ret.eventosMaisAntigo))),
              h('li', h('b', 'Sessões vencidas'), h('small.sutil', nf.format(ret.sessoesVencidas))), h('li', h('b', 'Inscrições de push quebradas'), h('small.sutil', nf.format(ret.pushComFalha)))),
            h('div.acoes',
              h('button', { onclick: manut('sessoes', 'Apagar as sessões vencidas?') }, 'Limpar sessões vencidas'),
              h('button', { onclick: manut('push', 'Apagar as inscrições de push que falharam 5 vezes seguidas?') }, 'Limpar push quebrados'),
              h('button', { onclick: manut('limites', 'Apagar os contadores antigos de limite de uso?') }, 'Limpar limites antigos'),
              h('button.perigo', { onclick: manut('acessos', 'Apagar os acessos com mais de 400 dias? Os gráficos de mais de 1 ano ficam vazios.', 400) }, 'Acessos +400 dias'),
              h('button.perigo', { onclick: manut('eventos', 'Apagar os eventos com mais de 400 dias?', 400) }, 'Eventos +400 dias')),
            h('div.acoes',
              h('a.btn', { href: '/api/admin.php?acao=exportar_usuarios' }, icone('baixar', 16), 'Cadastros (CSV)'), h('a.btn', { href: '/api/admin.php?acao=trafego_csv&dias=365' }, icone('baixar', 16), 'Tráfego 1 ano (CSV)'),
              h('a.btn', { href: '/api/admin.php?acao=exportar_eventos&dias=90' }, icone('baixar', 16), 'Eventos 90 dias (CSV)'))))),
        cartao('Registro de ações do painel', h('div',
          h('form.filtros', { onsubmit: function (e) { e.preventDefault(); abas.config(buscaLog.value).catch(erroTela); } }, h('div.tab-busca', icone('busca', 16), buscaLog), h('button', { type: 'submit' }, 'Filtrar')),
          tabela([{ t: 'Quando', v: function (x) { return h('span', { title: dataBR(x.criado) }, relativo(x.criado)); } }, { t: 'Quem', v: function (x) { return x.usuario; } }, { t: 'Ação', v: function (x) { return tag(x.acao); } }, { t: 'Alvo', cls: 'msg-col', v: function (x) { return x.alvo; } }], d.log, { vazio: 'Nada registrado com esse filtro.', porPagina: 20 }))));
    });
  };

  // =====================================================================
  // NAVEGAÇÃO, PALETA DE COMANDOS E ACESSO
  // =====================================================================
  var MENU = [
    { grupo: 'Painel', itens: [['geral', 'Visão geral']] },
    { grupo: 'Dados', itens: [['trafego', 'Tráfego'], ['desempenho', 'Desempenho do conteúdo'], ['engajamento', 'Engajamento'], ['avaliador', 'Avaliador']] },
    { grupo: 'Rankings', itens: [['rankings', 'Rankings']] },
    { grupo: 'Gestão', itens: [['conteudo', 'Conteúdo'], ['cadastros', 'Cadastros'], ['chat', 'Chat e denúncias'], ['avisos', 'Aviso no site'], ['enquetes', 'Enquetes'], ['push', 'Notificações']] },
    { grupo: 'Sistema', itens: [['robos', 'Robôs'], ['config', 'Configurações']] },
  ];
  var NOMES = {}; MENU.forEach(function (g) { g.itens.forEach(function (i) { NOMES[i[0]] = i[1]; }); });

  function montarMenu() {
    var nav = $('[data-menu]');
    nav.replaceChildren.apply(nav, MENU.map(function (g) {
      return h('div.menu-grupo', h('p.menu-rot', g.grupo), g.itens.map(function (i) {
        return h('button.menu-item', { type: 'button', 'data-aba': i[0], title: i[1], onclick: function () { abrir(i[0]); fecharMenuMovel(); } }, icone(i[0], 18), h('span', i[1]), i[0] === 'chat' ? h('span.bolha', { 'data-bolha-den': '', hidden: true }) : null);
      }));
    }));
    // Barra inferior do celular: as abas mais usadas ficam no polegar; o resto fica em "Mais".
    var barra = $('[data-barra-inferior]');
    if (barra) barra.replaceChildren.apply(barra, BARRA.map(function (i) {
      return h('button.barra-item', { type: 'button', 'data-aba': i[0], onclick: function () { fecharMenuMovel(); abrir(i[0]); } }, icone(i[0], 20), h('span', i[1]));
    }).concat([h('button.barra-item', { type: 'button', 'data-barra-mais': '', 'aria-label': 'Mais seções', onclick: function () { document.body.classList.toggle('menu-aberto'); } },
      icone('menu', 20), h('span', 'Mais'), h('i.barra-ponto', { 'data-ponto-den': '', hidden: true }))]));
  }
  var BARRA = [['geral', 'Início'], ['trafego', 'Tráfego'], ['avaliador', 'Avaliador'], ['rankings', 'Rankings']];
  function bolhaDenuncias(n) { var b = $('[data-bolha-den]'), p = $('[data-ponto-den]'); if (p) p.hidden = !n; if (!b) return; b.hidden = !n; b.textContent = n; }
  function atualizarOnline(n) { var el = $('[data-online]'); if (el) el.textContent = nf.format(n); }
  function fecharMenuMovel() { document.body.classList.remove('menu-aberto'); }

  function abrir(nome, sub) {
    if (!abas[nome]) nome = 'geral';
    estado.aba = nome;
    $$('[data-aba]').forEach(function (b) { if (b.dataset.aba === nome) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    $('[data-titulo]').textContent = NOMES[nome] || '';
    document.title = (NOMES[nome] || 'Painel') + ' | Painel AQWBRASIL';
    history.replaceState(null, '', '#' + nome);
    carregandoTela();
    window.scrollTo({ top: 0, behavior: reduzir ? 'auto' : 'smooth' });
    var p = nome === 'rankings' ? abas.rankings(sub) : abas[nome]();
    p.catch(function (e) { if (e.status === 403 || e.status === 401) return iniciar(); erroTela(e); });
  }

  // Paleta de comandos (Ctrl+K): abas, ações e busca de contas/personagens
  function paleta() {
    if ($('.paleta-fundo')) return;
    var campoP = h('input', { type: 'search', placeholder: 'Ir para uma aba, fazer uma ação ou buscar conta/personagem…', 'aria-label': 'Comando' });
    var lista = h('ul.paleta-lista', { role: 'listbox' });
    var fundo = h('div.paleta-fundo', h('div.paleta', { role: 'dialog', 'aria-label': 'Paleta de comandos' }, h('div.paleta-busca', icone('busca', 18), campoP, h('kbd', 'Esc')), lista));
    var sel = 0, itens = [];
    var ACOES = [
      { t: 'Escrever aviso no site', ico: 'avisos', fn: function () { abrir('avisos'); } },
      { t: 'Enviar notificação push', ico: 'push', fn: function () { abrir('push'); } },
      { t: 'Nova notícia', ico: 'conteudo', fn: function () { estado.tipoConteudo = 'noticias'; abrir('conteudo'); } },
      { t: 'Novo guia', ico: 'conteudo', fn: function () { estado.tipoConteudo = 'guias'; abrir('conteudo'); } },
      { t: 'Ver denúncias do chat', ico: 'chat', fn: function () { abrir('chat'); } },
      { t: 'Ranking do Avaliador', ico: 'rankings', fn: function () { abrir('rankings', 'avaliador'); } },
      { t: 'Desafio da semana', ico: 'rankings', fn: function () { abrir('rankings', 'semana'); } },
      { t: 'Rodar robô de notícias', ico: 'robos', fn: function () { api('robos_rodar', { workflow: 'robo.yml' }).then(function () { toast('Robô de notícias disparado.', 'ok'); }).catch(falhou); } },
      { t: 'Exportar cadastros (CSV)', ico: 'baixar', fn: function () { location.href = '/api/admin.php?acao=exportar_usuarios'; } },
      { t: 'Abrir o site', ico: 'externo', fn: function () { window.open('/', '_blank'); } },
    ];
    function fechar() { fundo.classList.add('saindo'); setTimeout(function () { fundo.remove(); }, 180); }
    function desenhar(extra) {
      var q = campoP.value.trim().toLowerCase();
      var base = Object.keys(NOMES).map(function (k) { return { t: NOMES[k], sub: 'Aba', ico: k, fn: function () { abrir(k); } }; }).concat(ACOES.map(function (a) { return Object.assign({ sub: 'Ação' }, a); }));
      itens = base.filter(function (i) { return !q || i.t.toLowerCase().indexOf(q) >= 0; }).concat(extra || []);
      sel = Math.min(sel, Math.max(0, itens.length - 1));
      lista.replaceChildren.apply(lista, itens.length ? itens.map(function (i, k) {
        return h('li' + (k === sel ? '.sel' : ''), { role: 'option', onmousedown: function (e) { e.preventDefault(); fechar(); i.fn(); }, onmousemove: function () { if (sel !== k) { sel = k; marcar(); } } }, icone(i.ico, 16), h('span', i.t), h('small', i.sub));
      }) : [h('li.vazio-p', 'Nada encontrado.')]);
    }
    function marcar() { $$('li', lista).forEach(function (li, k) { li.classList.toggle('sel', k === sel); }); var a = $('li.sel', lista); if (a) a.scrollIntoView({ block: 'nearest' }); }
    var t;
    campoP.addEventListener('input', function () {
      sel = 0; desenhar();
      clearTimeout(t); var q = campoP.value.trim();
      if (q.length >= 2) t = setTimeout(function () {
        api('buscar', undefined, '&q=' + encodeURIComponent(q)).then(function (r) {
          if (campoP.value.trim() !== q) return;
          desenhar(r.usuarios.map(function (u) { return { t: u.usuario + ' · ' + u.email, sub: 'Conta' + (u.papel !== 'player' ? ' (' + u.papel + ')' : ''), ico: 'cadastros', fn: function () { detalheUsuario(u.id); } }; })
            .concat(r.personagens.map(function (p) { return { t: p.nome + ' · nota ' + nf1.format(p.nota), sub: +p.no_ranking ? 'No ranking do Avaliador' : 'Conta avaliada', ico: 'avaliador', fn: function () { window.open('/a/' + encodeURIComponent(p.nome), '_blank'); } }; })));
        }).catch(function () {});
      }, 250);
    });
    campoP.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(itens.length - 1, sel + 1); marcar(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); marcar(); }
      else if (e.key === 'Enter') { e.preventDefault(); var i = itens[sel]; if (i) { fechar(); i.fn(); } }
      else if (e.key === 'Escape') fechar();
    });
    fundo.addEventListener('mousedown', function (e) { if (e.target === fundo) fechar(); });
    document.body.appendChild(fundo);
    desenhar();
    requestAnimationFrame(function () { fundo.classList.add('in'); campoP.focus(); });
  }

  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!$('[data-painel]').hidden) paleta(); }
    else if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement.tagName) && !$('[data-painel]').hidden && !$('.modal-fundo,.gaveta-fundo')) { e.preventDefault(); paleta(); }
  });

  function iniciar() {
    fetch('/api/admin.php?acao=status', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (st) {
      var setup = new URLSearchParams(location.search).get('setup');
      if (st.admin) {
        estado.usuario = st.usuario;
        $('[data-acesso]').hidden = true; $('[data-painel]').hidden = false;
        $('[data-quem]').replaceChildren(avatar(st.usuario), h('div', h('b', st.usuario), h('small', 'admin')));
        montarMenu();
        var aba = location.hash.slice(1); abrir(abas[aba] ? aba : 'geral');
        api('pulso').then(function (p) { atualizarOnline(p.online); bolhaDenuncias(p.denunciasAbertas); }).catch(function () {});
        setInterval(function () { if (document.hidden || estado.aba === 'geral') return; api('pulso').then(function (p) { atualizarOnline(p.online); bolhaDenuncias(p.denunciasAbertas); }).catch(function () {}); }, 60000);
        return;
      }
      $('[data-acesso]').hidden = false; $('[data-painel]').hidden = true;
      $('[data-setup]').hidden = !(setup && !st.existeAdmin);
      $('[data-login]').hidden = !!(setup && !st.existeAdmin);
      if (st.logado && !st.admin) $('[data-login] .erro').textContent = 'Sua conta (' + st.usuario + ') não é admin.';
    }).catch(function () { document.body.textContent = 'O painel não carregou. Tente de novo em instantes.'; });
  }
  $('[data-login]').addEventListener('submit', function (e) {
    e.preventDefault(); var f = e.target, b = $('button', f); b.disabled = true;
    conta('entrar', { login: f.login.value, senha: f.senha.value }).then(iniciar).catch(function (er) { $('.erro', f).textContent = er.message; f.classList.remove('treme'); void f.offsetWidth; f.classList.add('treme'); }).finally(function () { b.disabled = false; });
  });
  $('[data-setup]').addEventListener('submit', function (e) {
    e.preventDefault(); var f = e.target;
    api('setup', { token: new URLSearchParams(location.search).get('setup'), usuario: f.usuario.value, email: f.email.value, senha: f.senha.value })
      .then(function () { history.replaceState(null, '', '/admin/'); iniciar(); }).catch(function (er) { $('.erro', f).textContent = er.message; });
  });
  window.addEventListener('hashchange', function () { var a = location.hash.slice(1); if (abas[a] && a !== estado.aba && !$('[data-painel]').hidden) abrir(a); });
  $('[data-abrir-paleta]').addEventListener('click', paleta);
  $('[data-atualizar]').addEventListener('click', function () { abrir(estado.aba, estado.subRanking); });
  $('[data-menu-movel]').addEventListener('click', function () { document.body.classList.toggle('menu-aberto'); });
  $('[data-recolher]').addEventListener('click', function () { document.body.classList.toggle('menu-recolhido'); localStorage.setItem('adm_recolhido', document.body.classList.contains('menu-recolhido') ? '1' : ''); });
  if (localStorage.getItem('adm_recolhido') === '1') document.body.classList.add('menu-recolhido');
  $('[data-sair]').addEventListener('click', function () { conta('sair').then(function () { location.reload(); }).catch(function () { location.reload(); }); });
  $('[data-fundo-menu]').addEventListener('click', fecharMenuMovel);
  iniciar();
})();
