(function () {
  'use strict';

  var EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
  var activos = [];

  function quieto() {
    var d = document.documentElement;
    if (d.hasAttribute('data-animacion')) return true;
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function factor() {
    return /[?&]motion=slow(&|$)/.test(window.location.search) ? 1 / 0.35 : 1;
  }

  function mq(q) {
    return !!(window.matchMedia && window.matchMedia(q).matches);
  }

  function limpiar(el) {
    if (!el) return;
    el.classList.remove('mv-sale');
    el.classList.remove('mv-entra');
    el.style.removeProperty('--mv-f');
  }

  function crossfade(saliente, entrante, cambio) {
    if (quieto() || !entrante) {
      cambio();
      return Promise.resolve();
    }
    var clave = entrante.parentNode || document.body;
    var previo = null;
    for (var i = 0; i < activos.length; i++) if (activos[i].clave === clave) previo = activos[i];
    if (previo) previo.fin();
    var f = factor();
    return new Promise(function (resolve) {
      var hecho = false, ejecutado = false, t = null;
      var reg = { clave: clave, fin: fin };
      function correr() {
        if (ejecutado) return;
        ejecutado = true;
        cambio();
      }
      function fin() {
        if (hecho) return;
        hecho = true;
        clearTimeout(t);
        correr();
        limpiar(saliente);
        limpiar(entrante);
        var k = activos.indexOf(reg);
        if (k >= 0) activos.splice(k, 1);
        resolve();
      }
      activos.push(reg);
      function entra() {
        if (hecho) return;
        correr();
        limpiar(saliente);
        entrante.style.setProperty('--mv-f', String(f));
        entrante.classList.add('mv-entra');
        t = setTimeout(fin, 280 * f);
      }
      if (saliente) {
        saliente.style.setProperty('--mv-f', String(f));
        saliente.classList.add('mv-sale');
        t = setTimeout(entra, 160 * f);
      } else {
        entra();
      }
    });
  }

  function indicador(grupo, activo) {
    var p = grupo.querySelector('.mv-pildora');
    if (!p || !activo) return;
    var g = grupo.getBoundingClientRect();
    var a = activo.getBoundingClientRect();
    p.style.width = a.width + 'px';
    p.style.height = a.height + 'px';
    p.style.transform = 'translate(' + (a.left - g.left) + 'px,' + (a.top - g.top) + 'px)';
  }

  var alturas = [];

  function altura(contenedor, cambio) {
    if (quieto()) {
      cambio();
      return Promise.resolve();
    }
    var antes = contenedor.getBoundingClientRect().height;
    for (var i = alturas.length - 1; i >= 0; i--) if (alturas[i].c === contenedor) alturas[i].fin();
    cambio();
    var despues = contenedor.getBoundingClientRect().height;
    if (antes === despues) return Promise.resolve();
    var f = factor();
    return new Promise(function (resolve) {
      var hecho = false, t = null;
      var reg = { c: contenedor, fin: fin };
      function fin() {
        if (hecho) return;
        hecho = true;
        clearTimeout(t);
        contenedor.removeEventListener('transitionend', fuera);
        contenedor.style.height = '';
        contenedor.style.transition = '';
        contenedor.style.overflow = '';
        var k = alturas.indexOf(reg);
        if (k >= 0) alturas.splice(k, 1);
        resolve();
      }
      alturas.push(reg);
      contenedor.style.transition = 'none';
      contenedor.style.overflow = 'hidden';
      contenedor.style.height = antes + 'px';
      void contenedor.offsetHeight;
      contenedor.style.transition = 'height ' + (320 * f) + 'ms ' + EASE;
      contenedor.style.height = despues + 'px';
      function fuera(e) {
        if (e.target === contenedor && e.propertyName === 'height') fin();
      }
      contenedor.addEventListener('transitionend', fuera);
      t = setTimeout(fin, 320 * f + 60);
    });
  }

  function lupa(fila, selector) {
    if (quieto()) return function () {};
    function items() {
      return Array.prototype.slice.call(fila.querySelectorAll(selector));
    }
    function marcar(on) {
      var l = items();
      for (var i = 0; i < l.length; i++) {
        if (on) l[i].classList.add('mv-lupa-item');
        else {
          l[i].classList.remove('mv-lupa-item');
          l[i].style.removeProperty('--mv-escala');
        }
      }
    }
    marcar(true);
    if (mq('(pointer: coarse)')) {
      var down = function (e) {
        var n = e.target && e.target.closest ? e.target.closest(selector) : null;
        if (!n || !fila.contains(n)) return;
        n.classList.add('mv-pulsa');
        setTimeout(function () { n.classList.remove('mv-pulsa'); }, 220 * factor());
      };
      fila.addEventListener('pointerdown', down);
      return function () { fila.removeEventListener('pointerdown', down); marcar(false); };
    }
    var raf = 0, x = 0, y = 0;
    function pintar() {
      raf = 0;
      var l = items();
      for (var i = 0; i < l.length; i++) {
        var r = l[i].getBoundingClientRect();
        var dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height / 2);
        var d = Math.sqrt(dx * dx + dy * dy);
        var e = d >= 120 ? 1 : 1 + 0.18 * (1 - d / 120);
        l[i].style.setProperty('--mv-escala', e.toFixed(3));
      }
    }
    function mover(e) {
      x = e.clientX;
      y = e.clientY;
      if (!raf) raf = window.requestAnimationFrame(pintar);
    }
    function salir() {
      if (raf) window.cancelAnimationFrame(raf);
      raf = 0;
      var l = items();
      for (var i = 0; i < l.length; i++) l[i].style.setProperty('--mv-escala', '1');
    }
    fila.addEventListener('pointermove', mover);
    fila.addEventListener('pointerleave', salir);
    return function () {
      fila.removeEventListener('pointermove', mover);
      fila.removeEventListener('pointerleave', salir);
      salir();
      marcar(false);
    };
  }

  function escalonar(nodos, paso) {
    if (quieto()) return;
    for (var i = 0; i < nodos.length; i++) {
      nodos[i].style.setProperty('--mv-i', (i * paso) + 'ms');
      nodos[i].classList.add('mv-revela');
    }
  }

  document.documentElement.style.setProperty('--mv-f', String(factor()));

  window.AutomatikMovimiento = {
    quieto: quieto,
    factor: factor,
    crossfade: crossfade,
    indicador: indicador,
    altura: altura,
    lupa: lupa,
    escalonar: escalonar
  };
})();
