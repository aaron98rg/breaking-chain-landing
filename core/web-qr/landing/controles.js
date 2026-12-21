(function () {
  'use strict';

  var ETIQ = ['', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];

  function dos(n) { return (n < 10 ? '0' : '') + n; }
  function isoDe(f) { return f.getFullYear() + '-' + dos(f.getMonth() + 1) + '-' + dos(f.getDate()); }
  function semana(f) { return f.getDay() || 7; }
  function minutos(h) { var p = String(h).split(':'); return Number(p[0]) * 60 + Number(p[1]); }
  function hhmm(m) { return dos(Math.floor(m / 60)) + ':' + dos(m % 60); }

  function dias(hoy, n, cal) {
    var salida = [];
    for (var i = 0; i < n; i++) {
      var f = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + i);
      var iso = isoDe(f);
      var cerrado = false;
      if (cal) {
        cerrado = (cal.cerrados || []).indexOf(iso) !== -1 ||
          (cal.laborables || []).indexOf(semana(f)) === -1;
      }
      salida.push({ iso: iso, dia: ETIQ[semana(f)], numero: f.getDate(), cerrado: cerrado });
    }
    return salida;
  }

  function horas(iso, cal, defecto, paso, ahora) {
    var p = iso.split('-');
    var dia = semana(new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
    var franjas = cal && cal.franjas && cal.franjas[String(dia)];
    if (!(franjas && franjas.length)) franjas = defecto || [];
    var llenas = (cal && cal.completas && cal.completas[iso]) || [];
    var salida = [];
    var minimo = ahora && isoDe(ahora) === iso ? ahora.getHours() * 60 + ahora.getMinutes() : -1;
    franjas.forEach(function (fr) {
      var fin = minutos(fr[1]);
      for (var m = minutos(fr[0]); m + paso <= fin; m += paso) {
        if (m <= minimo) continue;
        var h = hhmm(m);
        salida.push({ hora: h, completa: llenas.indexOf(h) !== -1 });
      }
    });
    return salida;
  }

  function el(tag, attrs) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'texto') e.textContent = attrs[k]; else e.setAttribute(k, attrs[k]);
    });
    return e;
  }

  function emitir(nativo, valor) {
    nativo.value = valor;
    nativo.dispatchEvent(new window.Event('input', { bubbles: true }));
    nativo.dispatchEvent(new window.Event('change', { bubbles: true }));
  }

  function itemsDe(contenedor, ctx) {
    var tipo = contenedor.__tipo;
    if (tipo === 'tira-dias') {
      return (ctx.dias || []).map(function (d) {
        return { valor: d.iso, texto: d.dia + ' ' + d.numero, deshabilitado: d.cerrado, clase: 'dia' };
      });
    }
    if (tipo === 'tira-horas') {
      return (ctx.horas || []).map(function (h) {
        return { valor: h.hora, texto: h.hora, deshabilitado: h.completa, clase: 'hora' };
      });
    }
    return (ctx.opciones || []).map(function (o) {
      var det = ctx.detalles && ctx.detalles[o];
      return { valor: o, texto: o, detalle: det, clase: tipo };
    });
  }

  function grupo(contenedor, nativo, campo, ctx) {
    var g = el('div', { 'class': 'control-grupo', role: 'radiogroup' });
    if (campo && campo.label) g.setAttribute('aria-label', campo.label);
    contenedor.insertBefore(g, contenedor.firstChild);
    var botones = [];

    function habilitados() {
      return botones.filter(function (b) { return b.getAttribute('aria-disabled') !== 'true'; });
    }

    function reflejar() {
      var valor = nativo.value;
      var activo = null;
      botones.forEach(function (b) {
        var on = b.getAttribute('data-valor') === valor && b.getAttribute('aria-disabled') !== 'true';
        b.setAttribute('aria-checked', on ? 'true' : 'false');
        if (on) activo = b;
      });
      var libres = habilitados();
      var foco = activo || libres[0];
      botones.forEach(function (b) { b.tabIndex = b === foco ? 0 : -1; });
    }

    function elegir(b) {
      if (b.getAttribute('aria-disabled') === 'true') return;
      emitir(nativo, b.getAttribute('data-valor'));
      reflejar();
    }

    function pintar(items) {
      g.textContent = '';
      botones = items.map(function (it) {
        var b = el('button', { type: 'button', role: 'radio', 'aria-checked': 'false', 'data-valor': it.valor, 'class': 'opcion opcion-' + it.clase });
        if (it.deshabilitado) b.setAttribute('aria-disabled', 'true');
        b.appendChild(el('span', { 'class': 'opcion-texto', texto: it.texto }));
        if (it.detalle) b.appendChild(el('span', { 'class': 'opcion-detalle', texto: it.detalle }));
        b.addEventListener('click', function () { elegir(b); });
        b.addEventListener('keydown', function (e) {
          var dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0);
          if (!dir) return;
          var libres = habilitados();
          var i = libres.indexOf(b);
          if (i === -1) return;
          var sig = libres[(i + dir + libres.length) % libres.length];
          e.preventDefault();
          elegir(sig);
          sig.focus();
        });
        g.appendChild(b);
        return b;
      });
      reflejar();
    }

    nativo.addEventListener('input', reflejar);
    contenedor.__pintar = pintar;
    pintar(itemsDe(contenedor, ctx));
  }

  function contador(contenedor, nativo, campo) {
    var min = Number(nativo.getAttribute('min') || (campo && campo.min) || 1);
    var max = Number(nativo.getAttribute('max') || (campo && campo.max) || 99);
    function mover(d) {
      var v = Number(nativo.value);
      if (isNaN(v)) v = d > 0 ? min - 1 : max + 1;
      var n = Math.min(max, Math.max(min, v + d));
      emitir(nativo, String(n));
    }
    var menos = el('button', { type: 'button', 'class': 'contador-boton', 'aria-label': 'Menos', texto: '−' });
    var mas = el('button', { type: 'button', 'class': 'contador-boton', 'aria-label': 'Más', texto: '+' });
    menos.addEventListener('click', function () { mover(-1); });
    mas.addEventListener('click', function () { mover(1); });
    contenedor.insertBefore(menos, nativo);
    contenedor.appendChild(mas);
  }

  function capa(control, nativo, campo, ctx) {
    ctx = ctx || {};
    var cont = el('div', { 'class': 'control-' + control });
    cont.__tipo = control;
    cont.__ctx = ctx;
    var padre = nativo.parentNode;
    if (padre) padre.insertBefore(cont, nativo);
    cont.appendChild(nativo);

    if (control === 'contador') {
      contador(cont, nativo, campo);
      return cont;
    }

    if (control === 'valoracion-deslizable') {
      var estrellas = nativo.classList.contains('estrellas') ? nativo : nativo.querySelector('.estrellas');
      var efectos = window.AutomatikEfectos;
      if (estrellas) {
        estrellas.classList.add('control-valoracion-deslizable');
        if (efectos && efectos.lupaValoracion) {
          efectos.lupaValoracion(estrellas, function (n) {
            var radio = estrellas.querySelector('input[type="radio"][value="' + n + '"]');
            if (!radio) return;
            radio.checked = true;
            radio.dispatchEvent(new window.Event('change', { bubbles: true }));
          });
        }
      }
      return cont;
    }

    nativo.hidden = true;
    grupo(cont, nativo, campo, ctx);

    if (control === 'tira-dias') {
      var otra = el('button', { type: 'button', 'class': 'opcion opcion-otra', texto: 'Otra fecha' });
      otra.addEventListener('click', function () { nativo.hidden = false; nativo.focus(); });
      cont.appendChild(otra);
    }
    if (control === 'tira-horas' && !(ctx.horas && ctx.horas.length)) nativo.hidden = false;
    return cont;
  }

  function refrescar(capaEl, items) {
    if (!capaEl || !capaEl.__pintar) return;
    var ctx = capaEl.__ctx;
    if (capaEl.__tipo === 'tira-dias') ctx.dias = items;
    else if (capaEl.__tipo === 'tira-horas') {
      ctx.horas = items;
      var nativo = capaEl.querySelector('input,select');
      if (nativo) nativo.hidden = !!(items && items.length);
    } else ctx.opciones = items;
    var previos = Array.prototype.map.call(capaEl.querySelectorAll('[role="radio"]'), function (x) { return x.getAttribute('data-valor'); });
    capaEl.__pintar(itemsDe(capaEl, ctx));
    var campo = capaEl.querySelector('input,select');
    if (campo && campo.value && previos.indexOf(campo.value) !== -1 && !capaEl.querySelector('[aria-checked="true"]') && capaEl.querySelector('[role="radio"]')) emitir(campo, '');
  }

  window.AutomatikControles = { dias: dias, horas: horas, capa: capa, refrescar: refrescar };
})();
