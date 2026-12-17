// Scripts gerais do AQWBRASIL: contador de acessos, botão da conta e notificações push.
(function () {
  'use strict';
  var api = function (url, dados) {
    return fetch(url, dados === undefined ? { credentials: 'same-origin' } : {
      method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-aqwbr': '1' }, body: JSON.stringify(dados),
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) { var e = new Error(d.erro || 'Erro'); e.dados = d; e.status = r.status; throw e; } return d; }); });
  };
  window.aqwbrApi = api;

  // ---------- Contador de acessos (sem cookies) ----------
  // Acesso interno (quem abriu o /admin/ neste navegador) não entra nas contas do portal nem do GA4.
  var interno = false;
  try { interno = localStorage.getItem('aqwbr_interno') === '1'; } catch (e) {}
  // Mesmo evento no GA4 (via gtag), para o funil aparecer lá também.
  window.aqwbrGa = function (tipo, dados) {
    try { if (window.gtag) window.gtag('event', tipo, dados == null ? {} : { detalhe: String(dados).slice(0, 100) }); } catch (e) {}
  };
  window.aqwbrEvento = function (tipo, dados) {
    window.aqwbrGa(tipo, dados);
    if (interno) return;
    try { navigator.sendBeacon('/api/hit.php', new Blob([JSON.stringify({ e: tipo, d: dados })], { type: 'application/json' })); } catch (e) {}
  };
  try {
    var q = new URLSearchParams(location.search);
    var utm = q.get('utm_source') ? [q.get('utm_source'), q.get('utm_medium'), q.get('utm_campaign')].filter(Boolean).join('/') : '';
    var corpo = JSON.stringify({ p: location.pathname, r: document.referrer, u: utm });
    if (!interno && !/^\/(admin|api)\b/.test(location.pathname)) navigator.sendBeacon('/api/hit.php', new Blob([corpo], { type: 'application/json' }));
    if (q.get('utm_source') === 'push') window.aqwbrEvento('push_clique', location.pathname);
  } catch (e) {}

  // ---------- Botão da conta ----------
  var conta = document.querySelector('[data-conta-botao]');
  if (conta && /(^|;\s*)aqwbr_logado=1/.test(document.cookie)) {
    api('/api/conta.php?acao=eu').then(function (d) {
      if (!d.usuario) return;
      conta.href = '/conta/';
      conta.title = 'Minha conta (' + d.usuario.usuario + ')';
      conta.setAttribute('aria-label', 'Minha conta, ' + d.usuario.usuario);
      conta.classList.add('logado');
      conta.style.setProperty('--cor-conta', d.usuario.cor);
      conta.replaceChildren(document.createTextNode(d.usuario.usuario.charAt(0).toUpperCase()));
      window.aqwbrUsuario = d.usuario;
      document.dispatchEvent(new CustomEvent('aqwbr:usuario', { detail: d.usuario }));
    }).catch(function () {});
  }

  // ---------- Notificações push ----------
  var botao = document.querySelector('[data-push-botao]');
  var painel = document.querySelector('[data-push-painel]');
  if (!botao || !painel || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return;
  botao.hidden = false;
  var status = painel.querySelector('[data-push-status]');
  var ativar = painel.querySelector('[data-push-ativar]');
  var desativar = painel.querySelector('[data-push-desativar]');
  var ponto = botao.querySelector('[data-push-ponto]');
  var registro = navigator.serviceWorker.register('/sw.js');

  function b64(s) { var p = '='.repeat((4 - s.length % 4) % 4); var r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); var a = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) a[i] = r.charCodeAt(i); return a; }
  function prefs() { return Array.prototype.map.call(painel.querySelectorAll('.push-prefs input:checked'), function (i) { return i.value; }); }
  function estado() {
    return registro.then(function (r) { return r.pushManager.getSubscription(); }).then(function (s) {
      var ligado = !!s && Notification.permission === 'granted';
      botao.classList.toggle('ativo', ligado);
      ponto.hidden = ligado || localStorage.getItem('aqwbr:push-visto') === '1';
      ativar.textContent = ligado ? 'Salvar preferências' : 'Ativar notificações';
      desativar.hidden = !ligado;
      if (Notification.permission === 'denied') status.textContent = 'As notificações estão bloqueadas no navegador. Libere nas configurações do site (cadeado na barra de endereço).';
      return s;
    });
  }
  function abrir() {
    painel.hidden = !painel.hidden;
    botao.setAttribute('aria-expanded', String(!painel.hidden));
    try { localStorage.setItem('aqwbr:push-visto', '1'); } catch (e) {}
    ponto.hidden = true;
  }
  botao.addEventListener('click', function (e) { e.stopPropagation(); abrir(); });
  document.addEventListener('click', function (e) { if (!painel.hidden && !painel.contains(e.target)) painel.hidden = true; });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') painel.hidden = true; });

  ativar.addEventListener('click', function () {
    if (!prefs().length) { status.textContent = 'Marque pelo menos um tipo de novidade.'; return; }
    ativar.disabled = true; status.textContent = 'Ativando…';
    Notification.requestPermission().then(function (p) {
      if (p !== 'granted') throw new Error('Você não liberou as notificações no navegador.');
      return Promise.all([registro, api('/api/push.php?acao=chave')]);
    }).then(function (r) {
      return r[0].pushManager.getSubscription().then(function (s) { return s || r[0].pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(r[1].chave) }); });
    }).then(function (s) {
      return api('/api/push.php?acao=inscrever', { subscription: s.toJSON(), prefs: prefs() }).then(function (d) { window.aqwbrGa('push_ativado'); return d; });
    }).then(function () {
      status.textContent = 'Pronto! Você vai receber as novidades do AQWBRASIL.';
      return estado();
    }).catch(function (e) { status.textContent = e.message || 'Não foi possível ativar agora.'; })
      .finally(function () { ativar.disabled = false; });
  });
  desativar.addEventListener('click', function () {
    registro.then(function (r) { return r.pushManager.getSubscription(); }).then(function (s) {
      if (!s) return;
      return api('/api/push.php?acao=cancelar', { endpoint: s.endpoint }).then(function () { return s.unsubscribe(); });
    }).then(function () { status.textContent = 'Notificações desativadas.'; return estado(); });
  });
  estado();
})();
