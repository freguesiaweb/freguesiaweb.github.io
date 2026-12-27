// Interações da página da Urucum (só da demonstração por enquanto). Sem biblioteca.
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
      if (op.muda) op.muda(el);
      grupo.classList.toggle('tem-foco', !!el && (mouse || !!op.sempreRecua));
    }
    if (mouse) itens.forEach(function (i) {
      i.addEventListener('mouseenter', function () { clearTimeout(t); t = setTimeout(function () { poe(i); }, op.espera || 0); });
      i.addEventListener('mouseleave', function () { clearTimeout(t); t = setTimeout(function () { poe(null); }, 60); });
    });
    itens.forEach(function (i) {
      i.addEventListener('focusin', function (e) { if (e.target.matches(':focus-visible')) poe(i); });
      i.addEventListener('focusout', function () { if (!mouse || !i.matches(':hover')) poe(null); });
    });
    if (!mouse && op.toque && 'IntersectionObserver' in window) {
      // celular: acende quem cruza a faixa do meio da tela
      var ob = new IntersectionObserver(function (es) { es.forEach(function (e) { e.target.classList.toggle('foco', e.isIntersecting); }); }, { rootMargin: '-42% 0px -42% 0px' });
      itens.forEach(function (i) { ob.observe(i); });
    }
  }

  /* ---------- equipe: a página escurece e a pessoa vem para a frente ---------- */
  var veu = document.createElement('div'); veu.className = 'veu'; document.body.appendChild(veu);
  var gente = $$('.pessoa-u'), descida;
  destaque($('.gente'), gente, { toque: true, espera: 140, muda: function (el) {
    var usa = !!el && (mouse || el.contains(document.activeElement));
    veu.classList.toggle('on', usa);
    clearTimeout(descida);
    if (usa) gente.forEach(function (g) { g.classList.toggle('frente', g === el); });
    else descida = setTimeout(function () { gente.forEach(function (g) { g.classList.remove('frente'); }); }, 380); // só desce depois que o véu sumiu
  } });
  // rolou a página com o mouse parado: solta o destaque
  addEventListener('scroll', function () { if (veu.classList.contains('on') && mouse && !$('.pessoa-u:hover') && !$('.pessoa-u :focus-visible')) { veu.classList.remove('on'); gente.forEach(function (g) { g.classList.remove('foco', 'frente'); }); } }, { passive: true });

  destaque($('.passos'), $$('.passo'), { toque: true });
  destaque($('.casa__combina'), $$('.casa__combina li'), { toque: true });
  destaque($('.gallery'), $$('.gallery__item'));

  /* ---------- dúvidas: abrem ao passar o mouse, uma de cada vez ---------- */
  var CURVA = 'cubic-bezier(0.23, 1, 0.32, 1)', faqs = $$('.faq details');
  function abre(d) { d._fecha && d._fecha.cancel(); d._fecha = null; if (d.open) return; d.open = true; if (calmo) return; var r = $('.resp', d), h = r.offsetHeight; r.animate([{ height: '0px', opacity: 0 }, { height: h + 'px', opacity: 1 }], { duration: 340, easing: CURVA }); }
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
  var hist = $('.casa__txt'), pls = [];
  if (hist) {
    $$('p', hist).forEach(function (p) { p.innerHTML = p.textContent.split(' ').map(function (w) { return '<span class="pl apagada">' + w + '</span>'; }).join(' '); });
    pls = $$('.pl', hist);
  }
  /* ---------- topo: a foto acompanha o mouse; no fecho, o botão atrai o mouse ---------- */
  var foto = $('.topo-u__foto img'), topo = $('.topo-u'), pend = false;
  function rola() {
    pend = false;
    if (pls.length) { var r = hist.getBoundingClientRect(), n = Math.round((innerHeight * .86 - r.top) / (r.height + innerHeight * .22) * pls.length); pls.forEach(function (w, k) { w.classList.toggle('apagada', k >= n); }); }
  }
  addEventListener('scroll', function () { if (!pend) { pend = true; requestAnimationFrame(rola); } }, { passive: true }); rola();
  if (!mouse) return;
  topo.addEventListener('mousemove', function (e) { foto.style.translate = ((.5 - e.clientX / innerWidth) * 18).toFixed(1) + 'px ' + ((.5 - e.clientY / innerHeight) * 10).toFixed(1) + 'px'; });
  topo.addEventListener('mouseleave', function () { foto.style.translate = ''; });
  var cx = $('.fecho-demo'), bg = cx && $('.btn', cx);
  if (bg) {
    cx.addEventListener('mousemove', function (e) { var r = bg.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2; bg.style.translate = Math.hypot(x, y) < 220 ? (x * .14).toFixed(1) + 'px ' + (y * .2).toFixed(1) + 'px' : ''; });
    cx.addEventListener('mouseleave', function () { bg.style.translate = ''; });
  }
})();
