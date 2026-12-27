// Interações do site (sem biblioteca). O mesmo arquivo vale para a demonstração e para o modelo de Beleza: mudou aqui, copie lá.
// Mouse: destaque ao passar. Teclado: ao focar. Celular: o item do meio da tela. Quem pede menos movimento não recebe animação.
(function () {
  var calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var mouse = matchMedia('(hover: hover) and (pointer: fine)').matches;
  function $$(s, c) { return [].slice.call((c || document).querySelectorAll(s)); }
  function $(s, c) { return (c || document).querySelector(s); }

  /* ---------- um item em destaque, os outros recuam ---------- */
  function destaque(grupo, itens, op) {
    if (!grupo || !itens.length) return;
    op = op || {};
    var t;
    function poe(el) {
      clearTimeout(t);
      itens.forEach(function (i) { i.classList.toggle('foco', i === el); });
      grupo.classList.toggle('tem-foco', !!el && itens.length > 1);
      if (op.muda) op.muda(el);
    }
    // a pequena espera evita piscar quando o mouse só atravessa ou passa pelo vão entre dois itens
    function marca(el, ms) { clearTimeout(t); t = setTimeout(function () { poe(el); }, ms); }
    if (mouse) itens.forEach(function (i) {
      i.addEventListener('mouseenter', function () { marca(i, op.espera || 70); });
      i.addEventListener('mouseleave', function () { marca(null, 160); });
    });
    itens.forEach(function (i) {
      i.addEventListener('focusin', function (e) { if (e.target.matches(':focus-visible')) poe(i); });
      i.addEventListener('focusout', function () { if (!mouse || !i.matches(':hover')) marca(null, 60); });
    });
    if (!mouse && op.toque && 'IntersectionObserver' in window) {
      // celular: acende quem cruza a faixa do meio da tela
      var ob = new IntersectionObserver(function (es) { es.forEach(function (e) { e.target.classList.toggle('foco', e.isIntersecting); }); }, { rootMargin: '-42% 0px -42% 0px' });
      itens.forEach(function (i) { ob.observe(i); });
    }
    return poe;
  }

  /* ---------- equipe: a página escurece um pouco e a pessoa ganha a moldura ---------- */
  var gente = $('.gente');
  function ligaEquipe() {
    var pessoas = $$('.pessoa-u, .pessoa', gente), desce;
    if (!pessoas.length) return false;
    var veu = document.createElement('div'); veu.className = 'veu'; document.body.appendChild(veu);
    var poe = destaque(gente, pessoas, { toque: true, espera: 150, muda: function (el) {
      clearTimeout(desce);
      if (el) gente.classList.add('acima');
      else desce = setTimeout(function () { gente.classList.remove('acima'); }, 950); // só volta de camada depois que o véu sumiu
      veu.classList.toggle('on', !!el);
    } });
    // rolou com o mouse parado e a pessoa saiu de baixo dele: solta o destaque
    addEventListener('scroll', function () { if (mouse && veu.classList.contains('on') && !pessoas.some(function (p) { return p.matches(':hover') || p.contains(document.activeElement); })) poe(null); }, { passive: true });
    return true;
  }
  // no modelo, a equipe chega da planilha depois que a página abriu
  if (gente && !ligaEquipe()) new MutationObserver(function (m, ob) { if (ligaEquipe()) ob.disconnect(); }).observe(gente, { childList: true });

  destaque($('.passos'), $$('.passo'), { toque: true });
  destaque($('.casa__combina'), $$('.casa__combina li'), { toque: true });
  destaque($('.gallery'), $$('.gallery__item'));

  /* ---------- dúvidas: abrem ao passar o mouse, uma de cada vez ---------- */
  var CURVA = 'cubic-bezier(0.23, 1, 0.32, 1)', faqs = $$('.faq details');
  // a resposta precisa de uma caixa em volta para abrir com altura animada
  faqs.forEach(function (d) { if ($('.resp', d)) return; var c = document.createElement('div'); c.className = 'resp'; $$(':scope > :not(summary)', d).forEach(function (e) { c.appendChild(e); }); d.appendChild(c); });
  function abre(d) { if (d._fecha) { d._fecha.cancel(); d._fecha = null; } if (d.open) return; d.open = true; if (calmo) return; var r = $('.resp', d), h = r.offsetHeight; r.animate([{ height: '0px', opacity: 0 }, { height: h + 'px', opacity: 1 }], { duration: 340, easing: CURVA }); }
  function fecha(d) { if (!d.open || d._fecha) return; if (calmo) { d.open = false; return; } var r = $('.resp', d), h = r.offsetHeight; d._fecha = r.animate([{ height: h + 'px', opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 260, easing: CURVA }); d._fecha.onfinish = function () { d.open = false; d._fecha = null; }; }
  function so(d) { faqs.forEach(function (o) { if (o !== d) fecha(o); }); abre(d); }
  faqs.forEach(function (d) {
    $('summary', d).addEventListener('click', function (e) { e.preventDefault(); if (d.open && !d._fecha) fecha(d); else so(d); });
    if (mouse) d.addEventListener('mouseenter', function () { so(d); });
  });
  // guarda o espaço da resposta mais longa: abrir uma pergunta não empurra o resto da página
  function reserva() {
    var f = $('.faq'); if (!f || faqs.some(function (d) { return d.open; })) return;
    f.style.minHeight = ''; var base = f.offsetHeight, mais = 0;
    faqs.forEach(function (d) { d.open = true; mais = Math.max(mais, $('.resp', d).offsetHeight); d.open = false; });
    f.style.minHeight = base + mais + 'px';
  }
  if (mouse) { (document.fonts && document.fonts.ready || Promise.resolve()).then(reserva); addEventListener('resize', reserva); }

  if (calmo) return;

  /* ---------- história: as palavras acendem com a rolagem ---------- */
  var hist = $('.casa__txt'), pls = [], pend = false;
  if (hist) {
    $$('p', hist).forEach(function (p) {
      var ws = p.textContent.split(' '); p.textContent = '';
      ws.forEach(function (w, k) { if (k) p.appendChild(document.createTextNode(' ')); var s = document.createElement('span'); s.className = 'pl apagada'; s.textContent = w; p.appendChild(s); });
    });
    pls = $$('.pl', hist);
  }
  function rola() {
    pend = false;
    if (pls.length) { var r = hist.getBoundingClientRect(), n = Math.round((innerHeight * .86 - r.top) / (r.height + innerHeight * .22) * pls.length); pls.forEach(function (w, k) { w.classList.toggle('apagada', k >= n); }); }
  }
  addEventListener('scroll', function () { if (!pend) { pend = true; requestAnimationFrame(rola); } }, { passive: true }); rola();
  if (!mouse) return;

  /* ---------- topo: a foto acompanha o mouse; no fecho, o botão atrai o mouse ---------- */
  var topo = $('.topo-u, .topo'), foto = topo && $('.topo-u__foto img, .topo__foto img', topo);
  if (foto) {
    topo.addEventListener('mousemove', function (e) { foto.style.translate = ((.5 - e.clientX / innerWidth) * 16).toFixed(1) + 'px ' + ((.5 - e.clientY / innerHeight) * 9).toFixed(1) + 'px'; });
    topo.addEventListener('mouseleave', function () { foto.style.translate = ''; });
  }
  var cx = $('.fecho-demo'), bg = cx && $('.btn', cx);
  if (bg) {
    cx.addEventListener('mousemove', function (e) { var r = bg.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2; bg.style.translate = Math.hypot(x, y) < 220 ? (x * .14).toFixed(1) + 'px ' + (y * .2).toFixed(1) + 'px' : ''; });
    cx.addEventListener('mouseleave', function () { bg.style.translate = ''; });
  }
})();
