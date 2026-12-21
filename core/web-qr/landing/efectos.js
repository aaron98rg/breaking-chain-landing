(function () {
  'use strict';

  var actual = null;

  function quieto() {
    var mm = window.matchMedia;
    if (typeof mm === 'function' && mm.call(window, '(prefers-reduced-motion: reduce)').matches) return true;
    var a = document.documentElement.getAttribute('data-animacion');
    return a === 'reducida' || a === 'ninguna';
  }

  function nombrar(nombres, valor) {
    Object.keys(nombres || {}).forEach(function (k) {
      if (nombres[k]) nombres[k].style.viewTransitionName = valor === null ? '' : k;
    });
  }

  function transicion(cambio, nombres) {
    if (typeof document.startViewTransition !== 'function' || quieto()) {
      cambio();
      return Promise.resolve();
    }
    if (actual) {
      try { actual.skipTransition(); } catch (e) {}
    }
    nombrar(nombres);
    var t;
    try {
      t = document.startViewTransition(cambio);
    } catch (e) {
      nombrar(nombres, null);
      cambio();
      return Promise.resolve();
    }
    actual = t;
    var limpiar = function () {
      nombrar(nombres, null);
      if (actual === t) actual = null;
    };
    return Promise.resolve(t.finished).then(limpiar, limpiar);
  }

  function lupa(tira) {
    if (!tira || quieto()) return;
    if (window.CSS && typeof window.CSS.supports === 'function' && window.CSS.supports('animation-timeline: view()')) {
      tira.classList.add('lupa-css');
      return;
    }
    var pendiente = false;
    function pintar() {
      pendiente = false;
      var r = tira.getBoundingClientRect();
      var centro = r.left + r.width / 2;
      Array.prototype.forEach.call(tira.children, function (it) {
        var b = it.getBoundingClientRect();
        var d = Math.abs(b.left + b.width / 2 - centro);
        var k = Math.max(0, 1 - d / (b.width * 2.5));
        it.style.setProperty('--escala', String(1 + 0.22 * k));
      });
    }
    tira.addEventListener('scroll', function () {
      if (pendiente) return;
      pendiente = true;
      window.requestAnimationFrame(pintar);
    }, { passive: true });
  }

  function lupaValoracion(estrellas, alElegir) {
    if (!estrellas) return;
    var items = function () { return Array.prototype.filter.call(estrellas.children, function (n) { return n.tagName !== 'INPUT'; }); };
    var valor = function (it, i) {
      var radio = it.previousElementSibling;
      return radio && radio.tagName === 'INPUT' && radio.value ? Number(radio.value) : i + 1;
    };
    var centroX = function (it) { var b = it.getBoundingClientRect(); return b.left + b.width / 2; };
    function cercana(x) {
      var mejor = -1;
      var dm = Infinity;
      items().forEach(function (it, i) {
        var d = Math.abs(centroX(it) - x);
        if (d < dm) { dm = d; mejor = i; }
      });
      return mejor;
    }
    function escalar(x) {
      var lista = items();
      var c = cercana(x);
      var xc = c < 0 ? 0 : centroX(lista[c]);
      var ancho = c < 0 ? 1 : lista[c].getBoundingClientRect().width || 1;
      lista.forEach(function (it, i) {
        var e = 1;
        if (i === c) e = 1.45;
        else if (Math.abs(centroX(it) - xc) <= ancho * 1.5) e = 1.15;
        it.style.setProperty('--escala', String(e));
      });
    }
    function limpiar() {
      items().forEach(function (it) { it.style.removeProperty('--escala'); });
    }
    function elegir(x) {
      var c = cercana(x);
      if (c >= 0 && alElegir) alElegir(valor(items()[c], c));
    }
    var arrastrando = false;
    estrellas.addEventListener('pointermove', function (ev) {
      if (arrastrando) elegir(ev.clientX);
      if (!quieto()) escalar(ev.clientX);
    });
    estrellas.addEventListener('pointerdown', function (ev) {
      arrastrando = true;
      elegir(ev.clientX);
    });
    var fin = function () { arrastrando = false; };
    estrellas.addEventListener('pointerup', fin);
    estrellas.addEventListener('pointercancel', fin);
    estrellas.addEventListener('pointerleave', function () { arrastrando = false; limpiar(); });
  }

  window.AutomatikEfectos = window.AutomatikEfectos || {};
  window.AutomatikEfectos.quieto = quieto;
  window.AutomatikEfectos.transicion = transicion;
  window.AutomatikEfectos.lupa = lupa;
  window.AutomatikEfectos.lupaValoracion = lupaValoracion;
})();
