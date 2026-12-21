(function () {
  'use strict';

  var SVG = '<svg class="linky" viewBox="0 0 320 340" focusable="false" aria-hidden="true">' +
    '<g class="l-sombra"><ellipse cx="160" cy="320" rx="74" ry="8"/></g><g class="l-salto"><g class="l-todo"><g class="l-antena"><path class="l-tallo" d="M160 78 V44"/><rect class="l-punta" x="149" y="22" width="22" height="22" rx="4"/></g><g class="l-pies"><rect x="106" y="286" width="40" height="20" rx="6"/><rect x="174" y="286" width="40" height="20" rx="6"/></g><g class="l-brazo i"><rect x="40" y="174" width="30" height="62" rx="10"/></g><g class="l-brazo d"><rect x="250" y="174" width="30" height="62" rx="10"/></g><rect class="l-cuerpo" x="58" y="74" width="204" height="218" rx="52"/><rect class="l-visor" x="84" y="122" width="152" height="76" rx="22"/><g class="l-cara"><g class="l-ojos"><rect class="l-ojo" x="108" y="142" width="32" height="36" rx="12"/><rect class="l-ojo" x="180" y="142" width="32" height="36" rx="12"/><g class="l-pupilas"><rect class="l-pupila" x="116" y="152" width="16" height="20" rx="6"/><rect class="l-pupila" x="188" y="152" width="16" height="20" rx="6"/><rect class="l-brillo" x="125" y="155" width="4" height="4" rx="1"/><rect class="l-brillo" x="197" y="155" width="4" height="4" rx="1"/></g><g class="l-parpados"><rect x="106" y="140" width="36" height="40" rx="12"/><rect x="178" y="140" width="36" height="40" rx="12"/></g></g><g class="l-feliz"><path d="M110 166 l14 -12 l14 12"/><path d="M182 166 l14 -12 l14 12"/></g><path class="l-boca" d="M146 228 h28"/><path class="l-boca-abierta" d="M144 222 h32 v4 a12 12 0 0 1 -12 12 h-8 a12 12 0 0 1 -12 -12 z"/></g></g></g></svg>';

  var quieto = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var instancias = [];

  function limitar(v) { return Math.max(-1, Math.min(1, v)); }

  function crear(contenedor, opciones) {
    if (!contenedor) return null;
    opciones = opciones || {};
    contenedor.innerHTML = SVG;
    var svg = contenedor.querySelector('svg');
    var pupilas = svg.querySelector('.l-pupilas');
    var bocadillo = opciones.bocadillo || null;
    var frases = opciones.frases || [];
    var indice = 0;
    var temporizadores = {};

    function estado(nombre, ms) {
      clearTimeout(temporizadores[nombre]);
      svg.setAttribute('data-' + nombre, '');
      if (ms) temporizadores[nombre] = setTimeout(function () { svg.removeAttribute('data-' + nombre); }, ms);
    }

    function quitar(nombre) {
      clearTimeout(temporizadores[nombre]);
      svg.removeAttribute('data-' + nombre);
    }

    function mirar(x, y) {
      var r = svg.getBoundingClientRect();
      if (!r.width) return;
      var dx = limitar((x - (r.left + r.width / 2)) / (r.width * 1.5));
      var dy = limitar((y - (r.top + r.height * 0.45)) / (r.height * 1.5));
      pupilas.style.transform = 'translate(' + (dx * 7).toFixed(1) + 'px,' + (dy * 6).toFixed(1) + 'px)';
    }

    function centrar() { pupilas.style.transform = ''; }

    function decir(texto, ms) {
      if (!bocadillo) return;
      bocadillo.textContent = texto;
      bocadillo.setAttribute('data-visible', '');
      clearTimeout(temporizadores.bocadillo);
      temporizadores.bocadillo = setTimeout(function () { bocadillo.removeAttribute('data-visible'); }, ms || 2600);
    }

    function chispas(n) {
      if (quieto) return;
      for (var i = 0; i < (n || 3); i++) {
        var c = document.createElement('span');
        c.className = 'chispa';
        c.setAttribute('aria-hidden', 'true');
        c.style.setProperty('--x', String(Math.round((Math.random() - 0.5) * 140)) + 'px');
        c.style.setProperty('--r', String(Math.round(90 + Math.random() * 180)) + 'deg');
        c.style.animationDelay = (i * 90) + 'ms';
        contenedor.appendChild(c);
        setTimeout(function (nodo) { return function () { nodo.remove(); }; }(c), 1300 + i * 90);
      }
    }

    function celebrar(texto) {
      estado('feliz', 1400);
      estado('contento', 1400);
      estado('salta', 560);
      chispas(5);
      if (texto) decir(texto);
    }

    function lamentar(texto) {
      quitar('feliz');
      estado('triste', 1800);
      if (texto) decir(texto);
    }

    function tocar() {
      celebrar(frases.length ? frases[indice++ % frases.length] : '');
    }

    var api = { svg: svg, mirar: mirar, centrar: centrar, decir: decir, celebrar: celebrar, lamentar: lamentar, estado: estado, quitar: quitar, tocar: tocar };

    if (opciones.interactivo) {
      contenedor.addEventListener('click', tocar);
      contenedor.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          tocar();
        }
      });
      contenedor.addEventListener('pointerenter', function (ev) { if (ev.pointerType !== 'touch') estado('saluda', 900); });
    }

    if (!quieto && opciones.animar !== false) {
      svg.setAttribute('data-vivo', '');
      var parpadear = function () {
        estado('parpadeo', 170);
        temporizadores.ciclo = setTimeout(parpadear, 2400 + Math.random() * 3400);
      };
      temporizadores.ciclo = setTimeout(parpadear, 1200 + Math.random() * 1500);
    }

    instancias.push(api);
    return api;
  }

  var pendiente = null;
  function seguir(ev) {
    if (quieto) return;
    var x = ev.clientX;
    var y = ev.clientY;
    if (pendiente) return;
    pendiente = window.requestAnimationFrame(function () {
      pendiente = null;
      instancias.forEach(function (l) { l.mirar(x, y); });
    });
  }

  window.addEventListener('pointermove', seguir, { passive: true });
  window.addEventListener('pointerdown', seguir, { passive: true });

  window.Linky = { crear: crear, quieto: quieto };
})();
