(function () {
  'use strict';

  var SVG = '<svg class="linky" viewBox="0 0 320 340" focusable="false" aria-hidden="true">' +
    '<g class="l-sombra"><ellipse cx="160" cy="320" rx="78" ry="9"/></g>' +
    '<g class="l-salto"><g class="l-todo">' +
    '<g class="l-antena"><path class="l-tallo" d="M160 76 C160 58 166 48 176 40"/><rect class="l-punta" x="168" y="22" width="22" height="22" rx="7"/></g>' +
    '<g class="l-pies"><rect x="104" y="282" width="42" height="26" rx="13"/><rect x="174" y="282" width="42" height="26" rx="13"/></g>' +
    '<g class="l-brazo i"><rect x="38" y="176" width="36" height="58" rx="18"/></g>' +
    '<g class="l-brazo d"><rect x="246" y="176" width="36" height="58" rx="18"/></g>' +
    '<rect class="l-cuerpo" x="56" y="70" width="208" height="222" rx="98"/>' +
    '<ellipse class="l-panza" cx="160" cy="244" rx="60" ry="36"/>' +
    '<g class="l-cara">' +
    '<ellipse class="l-mejilla" cx="96" cy="200" rx="16" ry="10"/><ellipse class="l-mejilla" cx="224" cy="200" rx="16" ry="10"/>' +
    '<g class="l-ojos">' +
    '<ellipse class="l-ojo" cx="124" cy="160" rx="23" ry="28"/><ellipse class="l-ojo" cx="196" cy="160" rx="23" ry="28"/>' +
    '<g class="l-pupilas"><circle class="l-pupila" cx="124" cy="164" r="14"/><circle class="l-pupila" cx="196" cy="164" r="14"/>' +
    '<circle class="l-brillo" cx="130" cy="156" r="5"/><circle class="l-brillo" cx="202" cy="156" r="5"/><circle class="l-brillo s" cx="119" cy="171" r="2.5"/><circle class="l-brillo s" cx="191" cy="171" r="2.5"/></g>' +
    '<g class="l-parpados"><rect x="97" y="128" width="54" height="64" rx="26"/><rect x="169" y="128" width="54" height="64" rx="26"/></g>' +
    '</g>' +
    '<g class="l-feliz"><path d="M104 166 q20 -24 40 0"/><path d="M176 166 q20 -24 40 0"/></g>' +
    '<path class="l-boca" d="M147 204 q13 12 26 0"/>' +
    '<path class="l-boca-abierta" d="M144 200 q16 26 32 0 z"/>' +
    '</g></g></g></svg>';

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

    function corazones(n) {
      if (quieto) return;
      for (var i = 0; i < (n || 3); i++) {
        var c = document.createElement('span');
        c.className = 'corazon';
        c.setAttribute('aria-hidden', 'true');
        c.style.setProperty('--x', String(Math.round((Math.random() - 0.5) * 120)) + 'px');
        c.style.setProperty('--r', String(Math.round((Math.random() - 0.5) * 40)) + 'deg');
        c.style.animationDelay = (i * 90) + 'ms';
        contenedor.appendChild(c);
        setTimeout(function (nodo) { return function () { nodo.remove(); }; }(c), 1300 + i * 90);
      }
    }

    function celebrar(texto) {
      estado('feliz', 1400);
      estado('contento', 1400);
      estado('salta', 560);
      corazones(4);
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
