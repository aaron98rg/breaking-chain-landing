(function () {
  'use strict';

  var M = window.AutomatikMovimiento;
  var A = window.AutomatikAgenda;
  var E = window.AutomatikEnvio;
  var NOMBRE_PLANTILLA = /^[a-z][a-z-]{2,30}$/;
  var HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
  var ESPECIALES = { Personas: 1, Fecha: 1, Hora: 1, Servicio: 1 };
  var GOOGLE = /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/[^\s"'<>]*)?$/i;
  var TIPOS_ESQUEMA = { texto: 'text', email: 'email', telefono: 'tel', fecha: 'date', hora: 'time', numero: 'number', select: 'select', textarea: 'textarea', checkbox: 'checkbox', valoracion: 'rating' };
  var CANONICOS = { nombre: 'Nombre', email: 'Email', telefono: 'Telefono', fecha: 'Fecha', hora: 'Hora', personas: 'Personas', servicio: 'Servicio', notas: 'Notas', valoracion: 'Valoracion', comentario: 'Comentario', privado: 'Privado' };
  var AUTOCOMPLETAR = { nombre: 'name', email: 'email', telefono: 'tel' };
  var TEMA = { bg: '--t-bg', surface: '--t-surface', ink: '--t-ink', accent: '--t-accent' };
  var FUENTE = /^[A-Za-z0-9 -]{1,60}$/;
  var PILA = ', system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  var NOTAS = ['Toca para valorar', 'Mejorable', 'Regular', 'Bien', 'Muy bien', '¡Genial!'];
  var ESTRELLA = 'M12 2.8l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 16.8l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z';
  var FLECHA = 'M7 17L17 7M9 7h8v8';
  var CANDADO = 'M7 11V8a5 5 0 0 1 10 0v3M5.5 11h13v9.5h-13z';
  var MENSAJES = {
    ok: 'Reserva enviada',
    okResena: 'Gracias por contárnoslo',
    red: 'No se pudo enviar. Revisa la conexión e inténtalo de nuevo.',
    sinConfig: 'La página no está configurada todavía.',
    invalido: 'Revisa los campos marcados.',
    requerido: 'Completa este campo.',
    elige: 'Elige una opción.',
    email: 'Escribe un email válido.',
    tel: 'Escribe un teléfono válido.',
    numero: 'Escribe un número válido.',
    formato: 'Revisa el formato.',
    cerrado: 'Ese día no hay citas disponibles.',
    fueraHorario: 'Esa hora está fuera del horario.',
    completa: 'Esa hora ya está completa. Elige otra.',
    sinHoras: 'No quedan horas este día. Prueba otro.',
    estrellas: 'Elige de 1 a 5 estrellas.',
    mejorar: 'Cuéntanos qué podemos mejorar',
    privadoNota: 'Tu mensaje solo lo lee el equipo. No se publica.',
    google: 'Publicar también en Google',
    demo: 'Vista de demostración: no se ha enviado nada.'
  };

  var config = {};
  var plantilla = {};
  var previa = /[?&]vista_previa=1(&|$)/.test(window.location.search) && window.parent !== window;
  var ids = { reservas: E.nuevoId(), resenas: E.nuevoId() };
  var enviando = {};
  var calendarios = {};
  var diasActuales = [];
  var tipoTicket = 'reservas';

  function el(tag, props, hijos) {
    var nodo = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      var v = props[k];
      if (k === 'texto') nodo.textContent = v;
      else if (k === 'clase') nodo.className = v;
      else if (v === true) nodo.setAttribute(k, '');
      else if (v !== false && v !== null && v !== undefined) nodo.setAttribute(k, String(v));
    });
    (hijos || []).forEach(function (h) { if (h) nodo.appendChild(h); });
    return nodo;
  }

  function mezclar(a, b) {
    var r = {};
    [a, b].forEach(function (o) { Object.keys(o || {}).forEach(function (k) { r[k] = o[k]; }); });
    return r;
  }

  function cerca(n, sel) { return n && n.closest ? n.closest(sel) : null; }

  function cada(lista, fn) { Array.prototype.forEach.call(lista, fn); }
  function letras(s) { return typeof Array.from === 'function' ? Array.from(s) : String(s).split(''); }
  function hoyIso() { return A.isoDe(new Date()); }
  function minutos(h) { var p = String(h).split(':'); return Number(p[0]) * 60 + Number(p[1] || 0); }
  function semana(iso) { var p = iso.split('-'); return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).getDay() || 7; }
  function texto(v, max) { return typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : ''; }

  function pedirJson(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json();
    });
  }

  function sufijo() {
    return /^[a-f0-9]{6,16}$/.test(config.version || '') ? '?v=' + config.version : '';
  }

  function luminancia(hex) {
    var c = [1, 3, 5].map(function (i) {
      var v = parseInt(hex.substr(i, 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }

  function largo(hex) { return hex.length === 4 ? hex.replace(/[0-9a-f]/gi, '$&$&') : hex; }

  function aplicarMarca() {
    var raiz = document.documentElement;
    var b = config.branding || {};
    var t = config.theme || {};
    Object.keys(TEMA).forEach(function (k) { if (HEX.test(t[k] || '')) raiz.style.setProperty(TEMA[k], largo(t[k])); });
    var acento = HEX.test(t.accent || '') ? t.accent : HEX.test(b.color_acento || '') ? b.color_acento : '';
    if (acento) {
      acento = largo(acento);
      raiz.style.setProperty('--t-accent', acento);
      var l = luminancia(acento);
      raiz.style.setProperty('--t-on-accent', (l + 0.05) / 0.05 >= 1.05 / (l + 0.05) ? '#111111' : '#FFFFFF');
    }
    if (/^([0-9]|[1-3][0-9]|40)px$/.test(t.radius || '')) raiz.style.setProperty('--t-radius', t.radius);
    if (FUENTE.test(t.font_display || '')) raiz.style.setProperty('--t-font-display', '"' + t.font_display + '"' + PILA);
    if (FUENTE.test(t.font_body || '')) raiz.style.setProperty('--t-font-body', '"' + t.font_body + '"' + PILA);
    var anim = t.animacion;
    if (anim === 'reducida' || anim === 'ninguna') raiz.setAttribute('data-animacion', anim);
    if (config.familia === 'cartel' || config.familia === 'consola') raiz.setAttribute('data-familia', config.familia);
  }

  function monograma() {
    var m = document.getElementById('monograma');
    var logo = config.branding && config.branding.logo;
    if (typeof logo === 'string' && /^[a-z0-9][a-z0-9._\/-]*\.(png|jpe?g|svg|webp)$/i.test(logo) && logo.indexOf('..') < 0) {
      m.appendChild(el('img', { src: logo, alt: '' }));
      return;
    }
    var palabras = String(config.nombre || '').trim().split(/\s+/).filter(Boolean).slice(0, 2);
    m.textContent = palabras.map(function (p) { return letras(p)[0]; }).join('').toUpperCase();
  }

  function calDe(iso) {
    var mes = iso.slice(0, 7);
    return Object.prototype.hasOwnProperty.call(calendarios, mes) ? calendarios[mes] : (config.calendar || null);
  }

  function pasoDe(cal) { return Number(cal && (cal.duracion || cal.duracion_cita_min)) || 30; }

  function cargarMes(iso) {
    if (!config.disponibilidad_url) return Promise.resolve(calDe(iso));
    return A.cargar(config.disponibilidad_url, iso).then(function (d) {
      if (d) calendarios[iso.slice(0, 7)] = d;
      return calDe(iso);
    });
  }

  function estadoCalendario(cal) {
    var franjas = cal && cal.franjas;
    if (!franjas || typeof franjas !== 'object' || !Object.keys(franjas).length) return null;
    var ahora = new Date();
    var m = ahora.getHours() * 60 + ahora.getMinutes();
    var lab = cal.laborables || cal.dias_laborables || [1, 2, 3, 4, 5, 6, 7];
    var cerrados = cal.cerrados || [];
    var lista = A.dias(null, ahora, 8);
    for (var i = 0; i < lista.length; i++) {
      var iso = lista[i].iso;
      var fr = franjas[String(semana(iso))];
      if (cerrados.indexOf(iso) >= 0 || lab.indexOf(semana(iso)) < 0 || !Array.isArray(fr) || !fr.length) continue;
      for (var j = 0; j < fr.length; j++) {
        if (i > 0) return { abierto: false, texto: 'Cerrado · abre ' + (i === 1 ? 'mañana' : lista[i].dia) + ' ' + fr[j][0] };
        if (m >= minutos(fr[j][0]) && m < minutos(fr[j][1])) return { abierto: true, texto: 'Abierto · cierra ' + fr[j][1] };
        if (m < minutos(fr[j][0])) return { abierto: false, texto: 'Cerrado · abre hoy ' + fr[j][0] };
      }
    }
    return null;
  }

  function pintarEstado() {
    var libre = texto(config.texts && config.texts.estado, 60);
    var e = libre ? { abierto: true, texto: libre } : estadoCalendario(calDe(hoyIso()));
    var nodo = document.getElementById('estado');
    if (!e) { nodo.hidden = true; return; }
    document.getElementById('estado-texto').textContent = e.texto;
    nodo.setAttribute('data-abierto', e.abierto ? 'si' : 'no');
    nodo.hidden = false;
  }

  function pintarHorario() {
    var cal = config.calendar;
    var fr = cal && cal.franjas;
    if (!fr || typeof fr !== 'object' || !Object.keys(fr).length) return;
    var lab = cal.laborables || cal.dias_laborables || [1, 2, 3, 4, 5, 6, 7];
    var nombres = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
    var hoy = new Date().getDay() || 7;
    var lista = el('dl', { clase: 'horario', 'aria-label': 'Horario' });
    for (var d = 1; d <= 7; d++) {
      var f = Array.isArray(fr[String(d)]) && lab.indexOf(d) >= 0 ? fr[String(d)] : [];
      lista.appendChild(el('div', { clase: 'horario-dia', 'data-hoy': d === hoy ? 'si' : null }, [
        el('dt', { texto: nombres[d] }),
        el('dd', { texto: f.length ? f.map(function (x) { return x[0] + '–' + x[1]; }).join(' · ') : 'cerrado' })
      ]));
    }
    document.querySelector('.intro').appendChild(lista);
  }

  function pintarCabecera() {
    var nombre = String(config.nombre || '').trim();
    var h = document.getElementById('negocio');
    h.textContent = nombre;
    var n = letras(nombre).length;
    h.setAttribute('data-largo', n <= 12 ? 'corto' : n <= 24 ? 'medio' : 'largo');
    if (nombre) document.title = nombre;
    monograma();
    pintarEstado();
    pintarHorario();
    var t = config.texts || {};
    var titular = texto(t.titular, 80) || plantilla.titular || '';
    var partes = titular.split('\n');
    var tit = document.getElementById('titular');
    tit.appendChild(el('span', { texto: partes[0] || '' }));
    if (partes.length > 1) tit.appendChild(el('span', { clase: 'titular-acento', texto: partes.slice(1).join(' ') }));
    document.getElementById('lema').textContent = texto(t.lema, 140) || plantilla.lema || '';
    var etiqueta = document.getElementById('etiqueta');
    etiqueta.textContent = texto(t.etiqueta, 40);
    etiqueta.hidden = !etiqueta.textContent;
    var visibles = config.sections || {};
    if (/^(\.\.\/)?[a-z0-9-]+\/$/.test(config.comercial_url || '') && visibles.firma !== false) {
      document.querySelector('#firma a').setAttribute('href', config.comercial_url);
      document.getElementById('firma').hidden = false;
    }
  }

  function grupo(nombre, etiqueta, clase, obligatorio) {
    var id = 'k-' + nombre;
    var radios = el('div', { clase: 'opciones ' + clase, role: 'radiogroup', 'aria-labelledby': id, 'aria-required': obligatorio ? 'true' : null, 'data-campo': nombre });
    var g = el('div', { clase: 'grupo', 'data-grupo': nombre }, [
      el('div', { clase: 'grupo-k' }, [el('span', { id: id, texto: etiqueta }), el('b', { clase: 'grupo-v', 'aria-hidden': 'true' })]),
      radios
    ]);
    g.radios = radios;
    return g;
  }

  function errorDe(contenedor) {
    var p = contenedor.querySelector('.campo-error');
    if (!p) {
      p = el('p', { clase: 'campo-error', 'aria-live': 'polite' });
      contenedor.appendChild(p);
    }
    return p;
  }

  function opcion(valor, contenido, props) {
    var b = el('button', mezclar({ type: 'button', role: 'radio', clase: 'opcion', 'data-valor': valor, 'aria-checked': 'false', tabindex: '-1' }, props));
    if (typeof contenido === 'string') b.textContent = contenido;
    else contenido.forEach(function (c) { b.appendChild(c); });
    return b;
  }

  function habilitados(radios) {
    return Array.prototype.filter.call(radios.querySelectorAll('[role=radio]'), function (b) { return b.getAttribute('aria-disabled') !== 'true'; });
  }

  function marcar(radios, boton) {
    cada(radios.querySelectorAll('[role=radio]'), function (b) {
      var si = b === boton;
      b.setAttribute('aria-checked', si ? 'true' : 'false');
      b.setAttribute('tabindex', si ? '0' : '-1');
    });
    if (!boton) {
      var h = habilitados(radios)[0];
      if (h) h.setAttribute('tabindex', '0');
    }
    if (radios.querySelector('.mv-pildora')) moverPildora(radios, boton);
  }

  function moverPildora(cont, activo) {
    var p = cont.querySelector('.mv-pildora');
    if (!activo) { cont.removeAttribute('data-elegido'); return; }
    if (!cont.hasAttribute('data-elegido')) {
      p.style.transition = 'none';
      M.indicador(cont, activo);
      void p.offsetWidth;
      p.style.transition = '';
      cont.setAttribute('data-elegido', '');
      return;
    }
    M.indicador(cont, activo);
  }

  function radiosVivos(radios, alElegir) {
    radios.addEventListener('click', function (ev) {
      var b = cerca(ev.target, '[role=radio]');
      if (!b || !radios.contains(b) || b.getAttribute('aria-disabled') === 'true') return;
      marcar(radios, b);
      alElegir(b.getAttribute('data-valor'), b);
    });
    radios.addEventListener('keydown', function (ev) {
      var delta = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key];
      var lista = habilitados(radios);
      if (!lista.length) return;
      var actual = lista.indexOf(cerca(ev.target, '[role=radio]'));
      var destino;
      if (delta) destino = lista[(actual + delta + lista.length) % lista.length];
      else if (ev.key === 'Home') destino = lista[0];
      else if (ev.key === 'End') destino = lista[lista.length - 1];
      if (!destino) return;
      ev.preventDefault();
      marcar(radios, destino);
      destino.focus();
      alElegir(destino.getAttribute('data-valor'), destino, true);
    });
  }

  function valorGrupo(form, nombre, v) {
    var g = form.querySelector('[data-grupo="' + nombre + '"]');
    if (g) g.querySelector('.grupo-v').textContent = v || '';
  }

  function grupoPersonas(form, campo) {
    var g = grupo('Personas', campo.label || 'Personas', 'opciones-personas', campo.required);
    ['1', '2', '3', '4', '5', '6+'].forEach(function (v) {
      g.radios.appendChild(opcion(v, v, { 'aria-label': v === '6+' ? '6 o más personas' : v + (v === '1' ? ' persona' : ' personas') }));
    });
    var input = el('input', { type: 'number', name: 'Personas', min: '1', max: '20', inputmode: 'numeric', clase: 'personas-mas', 'aria-label': 'Número de personas', required: campo.required, hidden: true });
    g.appendChild(input);
    radiosVivos(g.radios, function (v, b, teclado) {
      if (v === '6+') {
        input.min = '6';
        input.value = '6';
        input.hidden = false;
        if (!teclado) input.focus();
      } else {
        input.min = '1';
        input.value = v;
        input.hidden = true;
      }
      cambio(form, input);
    });
    input.addEventListener('input', function () { cambio(form, input); });
    input.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Escape') return;
      var b = g.radios.querySelector('[data-valor="5"]');
      b.click();
      b.focus();
    });
    if (campo.value && Number(campo.value) <= 5) marcarValor(g.radios, String(campo.value), input);
    marcar(g.radios, g.radios.querySelector('[aria-checked=true]'));
    return g;
  }

  function marcarValor(radios, v, input) {
    var b = radios.querySelector('[data-valor="' + v + '"]');
    if (b) { marcar(radios, b); input.value = v; }
  }

  function grupoFecha(form, campo) {
    var g = grupo('Fecha', campo.label || 'Día', 'opciones-dias', true);
    g.appendChild(el('input', { type: 'hidden', name: 'Fecha' }));
    radiosVivos(g.radios, function (v) {
      form.elements.Fecha.value = v;
      cambio(form, form.elements.Fecha);
      cargarMes(v).then(function () { pintarHoras(form); });
    });
    return g;
  }

  function etiquetaDia(iso) {
    for (var i = 0; i < diasActuales.length; i++) {
      if (diasActuales[i].iso === iso) return i === 0 ? 'hoy' : i === 1 ? 'mañana' : diasActuales[i].dia + ' ' + diasActuales[i].num;
    }
    return iso;
  }

  function pintarDias(form) {
    var g = form.querySelector('.opciones[data-campo=Fecha]');
    if (!g) return;
    var ahora = new Date();
    var hoy = hoyIso();
    var mes = hoy.slice(0, 7);
    var base = A.dias(calDe(hoy), ahora, 14);
    var otro = null;
    diasActuales = base.map(function (d) {
      if (d.iso.slice(0, 7) === mes) return d;
      if (!otro) otro = A.dias(calDe(d.iso), ahora, 14);
      return otro[base.indexOf(d)];
    });
    var previo = form.elements.Fecha.value;
    g.innerHTML = '';
    diasActuales.forEach(function (d, i) {
      g.appendChild(opcion(d.iso, [
        el('span', { clase: 'dia-nombre', texto: i === 0 ? 'hoy' : d.dia }),
        el('b', { clase: 'dia-num', texto: String(d.num) }),
        el('span', { clase: 'dia-mes', texto: d.mes })
      ], { 'aria-label': (i === 0 ? 'hoy, ' : i === 1 ? 'mañana, ' : '') + d.dia + ' ' + d.num + ' ' + d.mes, 'aria-disabled': d.disponible ? null : 'true' }));
    });
    var elegido = g.querySelector('[data-valor="' + previo + '"]:not([aria-disabled])') || habilitados(g)[0] || null;
    marcar(g, elegido);
    form.elements.Fecha.value = elegido ? elegido.getAttribute('data-valor') : '';
    valorGrupo(form, 'Fecha', elegido ? etiquetaDia(form.elements.Fecha.value) : '');
    pintarHoras(form);
  }

  function grupoHora(form, campo) {
    var g = grupo('Hora', campo.label || 'Hora', 'opciones-horas', campo.required);
    g.radios.appendChild(el('span', { clase: 'mv-pildora', 'aria-hidden': 'true' }));
    var input = el('input', { type: 'time', name: 'Hora', id: 'f-reservas-Hora', required: campo.required, step: '900' });
    var nativa = el('div', { clase: 'campo campo-hora' }, [input, el('label', { for: 'f-reservas-Hora', texto: 'Elige la hora' })]);
    g.appendChild(nativa);
    g.appendChild(el('p', { clase: 'opciones-vacio', hidden: true, texto: MENSAJES.sinHoras }));
    radiosVivos(g.radios, function (v) {
      input.value = v;
      cambio(form, input);
    });
    input.addEventListener('input', function () { cambio(form, input); });
    input.addEventListener('change', function () { cambio(form, input); });
    return g;
  }

  function pintarHoras(form) {
    var g = form.querySelector('.opciones[data-campo=Hora]');
    if (!g) return;
    var cont = g.parentNode;
    var input = form.elements.Hora;
    var iso = form.elements.Fecha ? form.elements.Fecha.value : '';
    var cal = iso ? calDe(iso) : null;
    var hs = cal ? A.horas(cal, iso, new Date(), pasoDe(cal)) : null;
    var previo = input.value;
    cada(g.querySelectorAll('[role=radio]'), function (b) { b.parentNode.removeChild(b); });
    cont.querySelector('.campo-hora').hidden = !!hs;
    g.hidden = !hs;
    cont.querySelector('.opciones-vacio').hidden = !hs || hs.length > 0;
    if (!hs) {
      g.removeAttribute('data-elegido');
      cambio(form, input);
      return;
    }
    hs.forEach(function (h) { g.appendChild(opcion(h, h)); });
    var elegido = g.querySelector('[data-valor="' + previo + '"]');
    input.value = elegido ? previo : '';
    g.removeAttribute('data-elegido');
    marcar(g, elegido);
    cambio(form, input);
  }

  function servicios() {
    var s = config.sector && config.sector.servicios;
    return (Array.isArray(s) ? s : []).map(function (x) { return typeof x === 'string' ? x : x && x.nombre; }).filter(function (x) { return typeof x === 'string' && x.trim(); });
  }

  function grupoServicio(form, etiqueta, lista, campo, nombre) {
    nombre = nombre || 'Servicio';
    var g = grupo(nombre, etiqueta, 'opciones-servicio', campo.required);
    var input = el('input', { type: 'hidden', name: nombre });
    if (campo.required) input.setAttribute('data-requerido', '');
    g.appendChild(input);
    lista.forEach(function (s) { g.radios.appendChild(opcion(s, s)); });
    marcar(g.radios, null);
    radiosVivos(g.radios, function (v) {
      input.value = v;
      cambio(form, input);
      if (nombre !== 'Servicio') valorGrupo(form, nombre, v);
    });
    return g;
  }

  function googleUrl() {
    var u = typeof config.google_review_url === 'string' ? config.google_review_url.trim() : '';
    return GOOGLE.test(u) ? u : '';
  }

  function enlaceGoogle(clase) {
    return el('a', { clase: 'enlace-google ' + clase, href: googleUrl(), target: '_blank', rel: 'noopener noreferrer' }, [
      el('span', { texto: MENSAJES.google }),
      svg('enlace-icono', FLECHA)
    ]);
  }

  function grupoEstrellas(form, campo) {
    var g = grupo('Valoracion', campo.label || 'Valoración', 'estrellas', campo.required);
    var input = el('input', { type: 'hidden', name: 'Valoracion', 'data-requerido': true });
    for (var n = 1; n <= 5; n++) {
      g.radios.appendChild(opcion(String(n), [svg('estrella-svg', ESTRELLA)], { clase: 'estrella', style: '--i:' + (n - 1), 'aria-label': n + (n === 1 ? ' estrella' : ' estrellas') + ' · ' + NOTAS[n] }));
    }
    g.appendChild(el('p', { clase: 'estrellas-texto', 'aria-hidden': 'true', 'data-vacio': '', texto: NOTAS[0] }));
    g.appendChild(input);
    marcar(g.radios, null);
    radiosVivos(g.radios, function (v) {
      input.value = v;
      cambio(form, input);
      valorGrupo(form, 'Valoracion', v + '/5');
      pintarEstrellas(g.radios, Number(v), true);
      ramaResena(form);
    });
    g.radios.addEventListener('pointerover', function (ev) {
      var b = cerca(ev.target, '[role=radio]');
      if (b) pintarEstrellas(g.radios, Number(b.getAttribute('data-valor')));
    });
    g.radios.addEventListener('pointerleave', function () { pintarEstrellas(g.radios, Number(input.value) || 0); });
    return g;
  }

  function pintarEstrellas(radios, n, pop) {
    cada(radios.querySelectorAll('[role=radio]'), function (b, i) {
      if (i < n) b.setAttribute('data-llena', '');
      else b.removeAttribute('data-llena');
    });
    var t = radios.parentNode.querySelector('.estrellas-texto');
    t.textContent = NOTAS[n] || NOTAS[0];
    if (n) t.removeAttribute('data-vacio');
    else t.setAttribute('data-vacio', '');
    if (!pop || M.quieto()) return;
    radios.classList.remove('estrellas-pop');
    void radios.offsetWidth;
    radios.classList.add('estrellas-pop');
  }

  function ramas(form, def) {
    var nombre = String(config.nombre || '').trim();
    var cont = el('div', { clase: 'rama' });
    if (googleUrl()) {
      cont.appendChild(el('div', { clase: 'rama-google', hidden: true }, [
        el('p', { clase: 'rama-k', texto: 'Un favor' }),
        el('p', { clase: 'rama-t', texto: 'Envía tu reseña aquí y, si te apetece, publícala también en Google. A un negocio local le ayuda mucho.' }),
        enlaceGoogle('rama-enlace')
      ]));
    }
    var privada = el('div', { clase: 'rama-privada', hidden: true }, [
      el('p', { clase: 'rama-k' }, [svg('rama-icono', CANDADO), el('span', { texto: 'Buzón privado' })]),
      el('p', { clase: 'rama-t', texto: 'Sentimos que no fuera redonda. Cuéntanoslo: solo lo lee el equipo' + (nombre ? ' de ' + nombre : '') + ' y no se publica.' })
    ]);
    if (def.campos.some(function (c) { return c.name === 'Privado'; })) privada.appendChild(el('input', { type: 'checkbox', name: 'Privado', value: 'Si', hidden: true, tabindex: '-1', 'aria-hidden': 'true' }));
    cont.appendChild(privada);
    return cont;
  }

  function ramaEstado(form) {
    var cont = form.querySelector('.rama');
    var n = Number(form.elements.Valoracion.value) || 0;
    var privada = cont.querySelector('.rama-privada');
    var com = form.elements.Comentario;
    var guardado = !!(com && com.value.trim() && privada.contains(com));
    return { cont: cont, privada: privada, google: n >= 1 ? cont.querySelector('.rama-google') : null, privado: (n >= 1 && n <= 3) || guardado };
  }

  function visibleRama(e, c) { return c === e.google || (c === e.privada && e.privado); }

  function estadoRama(form) {
    var e = ramaEstado(form);
    cada(e.cont.children, function (c) { c.hidden = !visibleRama(e, c); });
    if (form.elements.Privado) form.elements.Privado.checked = e.privado;
    var com = form.elements.Comentario;
    if (!com) return;
    var campo = cerca(com, '.campo');
    var datos = form.querySelector('.datos');
    var foco = document.activeElement === com;
    if (e.privado && campo.parentNode !== e.privada) e.privada.appendChild(campo);
    if (!e.privado && campo.parentNode !== datos) datos.insertBefore(campo, datos.children[form.posComentario] || null);
    if (foco && document.activeElement !== com) com.focus();
    com.required = form.comentarioRequerido;
    campo.querySelector('label').textContent = (e.privado ? MENSAJES.mejorar : form.etiquetaComentario) + (com.required ? '' : ' · opcional');
    if (!com.value) mostrar(com, '');
  }

  function ramaResena(form, inmediato) {
    if (!form.querySelector('.rama')) return;
    var e = ramaEstado(form);
    var entra = null, sale = null;
    cada(e.cont.children, function (c) {
      var ver = visibleRama(e, c);
      if (ver && c.hidden) entra = c;
      if (!ver && !c.hidden) sale = c;
    });
    var aplicar = function () { estadoRama(form); progreso(); };
    if (inmediato || (!entra && !sale)) return aplicar();
    var vistas = document.getElementById('vistas');
    M.crossfade(sale, entra, function () { M.altura(vistas, aplicar); });
  }

  function campoTexto(tipo, c) {
    var id = 'f-' + tipo + '-' + c.name;
    var props = {
      name: c.name,
      id: id,
      required: c.required === true,
      autocomplete: c.autocomplete || null,
      maxlength: c.maxlength || null,
      placeholder: c.placeholder || ' ',
      'aria-describedby': id + '-e',
      'data-patron': c.patron || null,
      autocapitalize: c.autocapitalize || null,
      enterkeyhint: c.enterkeyhint || null
    };
    if (c.type === 'checkbox') {
      return el('label', { clase: 'campo-casilla', 'data-campo': c.name }, [
        el('input', { type: 'checkbox', name: c.name, value: 'Si', id: id, required: c.required === true }),
        el('span', { texto: c.label || c.name })
      ]);
    }
    var control;
    if (c.type === 'textarea') control = el('textarea', mezclar({ rows: '3' }, props));
    else control = el('input', mezclar({ type: /^(tel|email|number|date|time)$/.test(c.type) ? c.type : 'text', inputmode: c.type === 'tel' ? 'tel' : c.type === 'number' ? 'numeric' : null, min: c.min, max: c.max }, props));
    var p = el('p', { clase: 'campo-error', id: id + '-e', 'aria-live': 'polite' });
    return el('div', { clase: 'campo', 'data-campo': c.name }, [
      control,
      el('label', { for: id, texto: (c.label || c.name) + (c.required ? '' : ' · opcional') }),
      svg('campo-check', 'M5 12.5l4.5 4.5L19 7.5'),
      p
    ]);
  }

  function svg(clase, d) {
    var ns = 'http://www.w3.org/2000/svg';
    var s = document.createElementNS(ns, 'svg');
    s.setAttribute('class', clase);
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    s.appendChild(p);
    return s;
  }

  function trampa() {
    return el('div', { clase: 'trampa', 'aria-hidden': 'true' }, [
      el('label', { texto: 'Web' }, [el('input', { type: 'text', name: 'Web', tabindex: '-1', autocomplete: 'off' })])
    ]);
  }

  function botonEnviar(textoBoton) {
    var b = el('button', { type: 'submit', clase: 'enviar' }, [
      el('span', { clase: 'enviar-texto', texto: textoBoton }),
      el('span', { clase: 'enviar-carga', 'aria-hidden': 'true' }, [el('i'), el('i'), el('i')])
    ]);
    b.setAttribute('data-base', textoBoton);
    return b;
  }

  function crearFormulario(tipo) {
    var def = plantilla[tipo];
    var form = el('form', { id: 'form-' + tipo, clase: 'vista', 'data-tipo': tipo, novalidate: true });
    var porNombre = {};
    def.campos.forEach(function (c) { porNombre[c.name] = c; });
    var conEstrellas = tipo === 'resenas' && porNombre.Valoracion && porNombre.Valoracion.type === 'rating';
    if (tipo === 'resenas' && def.pregunta) form.appendChild(el('p', { clase: 'pregunta', texto: def.pregunta }));
    if (conEstrellas) {
      form.appendChild(grupoEstrellas(form, porNombre.Valoracion));
      form.appendChild(ramas(form, def));
    }
    if (tipo === 'reservas') {
      if (porNombre.Personas && def.personas !== false) form.appendChild(grupoPersonas(form, porNombre.Personas));
      if (porNombre.Fecha) form.appendChild(grupoFecha(form, porNombre.Fecha));
      if (porNombre.Hora) form.appendChild(grupoHora(form, porNombre.Hora));
      var lista = servicios();
      if (!lista.length && porNombre.Servicio && Array.isArray(porNombre.Servicio.opciones)) lista = porNombre.Servicio.opciones;
      var porSector = def.servicio_por_sector || {};
      var etiquetaServicio = porNombre.Servicio && porNombre.Servicio.propio ? porNombre.Servicio.label : Object.prototype.hasOwnProperty.call(porSector, config.tenant_template) ? porSector[config.tenant_template] : def.servicio;
      if (porNombre.Servicio && etiquetaServicio && lista.length) form.appendChild(grupoServicio(form, etiquetaServicio, lista, porNombre.Servicio));
    }
    var datos = el('div', { clase: 'datos' });
    def.campos.forEach(function (c) {
      if (tipo === 'reservas' && ESPECIALES[c.name]) return;
      if (c.type === 'select') {
        if (Array.isArray(c.opciones) && c.opciones.length) datos.appendChild(grupoServicio(form, c.label || c.name, c.opciones, c, c.name));
        return;
      }
      if (c.type === 'rating') return;
      if (conEstrellas && c.name === 'Privado') return;
      if (conEstrellas && c.name === 'Comentario') {
        form.posComentario = datos.children.length;
        form.comentarioRequerido = c.required === true;
        form.etiquetaComentario = c.label || c.name;
      }
      datos.appendChild(campoTexto(tipo, c));
    });
    form.appendChild(datos);
    form.appendChild(trampa());
    form.appendChild(el('p', { clase: 'form-estado', 'aria-live': 'polite' }));
    form.appendChild(botonEnviar(def.boton || (tipo === 'reservas' ? 'Reservar' : 'Enviar')));
    form.addEventListener('input', function (ev) {
      if (ev.target.name && !ESPECIALES[ev.target.name]) cambio(form, ev.target);
      if (ev.target.name === 'Comentario' && !ev.target.value.trim()) ramaResena(form);
    });
    form.addEventListener('change', function (ev) { if (ev.target.type === 'checkbox') cambio(form, ev.target); });
    form.addEventListener('focusout', function (ev) {
      var t = ev.target;
      if (t.name && !ESPECIALES[t.name] && t.value) mostrar(t, comprobarCampo(t));
    });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      enviar(form);
    });
    return form;
  }

  function contenedorDe(control) {
    return cerca(control, '.grupo') || cerca(control, '.campo') || cerca(control, '.campo-casilla');
  }

  function controles(form) {
    return Array.prototype.filter.call(form.elements, function (e) { return e.name && e.name !== 'Web' && e.type !== 'submit' && e.type !== 'button'; });
  }

  function requerido(e) { return e.required || e.hasAttribute('data-requerido') || (e.type === 'hidden' && e.name === 'Fecha'); }

  function comprobarCampo(e) {
    var v = e.type === 'checkbox' ? (e.checked ? 'Si' : '') : String(e.value || '').trim();
    var grupoOpc = ESPECIALES[e.name] && e.form && e.form.getAttribute('data-tipo') === 'reservas';
    if (!v && e.name === 'Valoracion' && requerido(e)) return MENSAJES.estrellas;
    if (!v) return requerido(e) ? (grupoOpc && !(e.name === 'Hora' && e.type === 'time' && !(cerca(e, '.campo-hora') || {}).hidden) ? MENSAJES.elige : MENSAJES.requerido) : '';
    if (e.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return MENSAJES.email;
    if (e.type === 'tel' && !/^\+?[\d\s().-]{9,20}$/.test(v)) return MENSAJES.tel;
    var patron = e.getAttribute && e.getAttribute('data-patron');
    if (patron) {
      try { if (!new RegExp('^(?:' + patron + ')$').test(v)) return MENSAJES.formato; } catch (x) {}
    }
    if (e.type === 'number') {
      var n = Number(v);
      if (!isFinite(n) || (e.min !== '' && n < Number(e.min)) || (e.max !== '' && n > Number(e.max))) return MENSAJES.numero;
    }
    return '';
  }

  function mostrar(e, mensaje) {
    var c = contenedorDe(e);
    if (!c) return;
    var p = errorDe(c);
    if (mensaje) {
      c.setAttribute('data-estado', 'error');
      e.setAttribute('aria-invalid', 'true');
      p.textContent = mensaje;
      return;
    }
    e.removeAttribute('aria-invalid');
    p.textContent = '';
    var v = e.type === 'checkbox' ? e.checked : String(e.value || '').trim();
    if (v) c.setAttribute('data-estado', 'ok');
    else c.removeAttribute('data-estado');
  }

  function cambio(form, e) {
    var c = contenedorDe(e);
    if (c && c.getAttribute('data-estado') === 'error') mostrar(e, comprobarCampo(e));
    else if (c && !comprobarCampo(e)) mostrar(e, '');
    else if (c && c.getAttribute('data-estado') === 'ok') c.removeAttribute('data-estado');
    if (ESPECIALES[e.name]) valorGrupo(form, e.name, e.name === 'Fecha' ? (e.value ? etiquetaDia(e.value) : '') : e.value);
    resumen(form);
    progreso();
  }

  function leer(form) {
    var v = {};
    cada(form.elements, function (e) {
      if (!e.name) return;
      v[e.name] = e.type === 'checkbox' ? (e.checked ? 'Si' : '') : String(e.value || '').trim();
    });
    return v;
  }

  function resumen(form) {
    var b = form.querySelector('button.enviar');
    var t = b.getAttribute('data-base');
    if (form.getAttribute('data-tipo') === 'reservas') {
      var v = leer(form);
      if (v.Personas) t += ' para ' + v.Personas;
      var cuando = [];
      if (v.Fecha && v.Fecha !== hoyIso()) cuando.push(etiquetaDia(v.Fecha));
      if (v.Hora) cuando.push(v.Hora);
      if (cuando.length) t += ' · ' + cuando.join(' ');
    }
    b.querySelector('.enviar-texto').textContent = t;
  }

  function formActivo() {
    return document.querySelector('form.vista:not([hidden])');
  }

  function progreso() {
    var barra = document.querySelector('.cab-progreso > i');
    var form = formActivo();
    if (!barra) return;
    var req = form ? controles(form).filter(requerido) : [];
    var ok = req.filter(function (e) { return !comprobarCampo(e); }).length;
    barra.style.transform = 'scaleX(' + (req.length ? Math.round((ok / req.length) * 1000) / 1000 : 0) + ')';
  }

  function enfocar(e) {
    var c = contenedorDe(e);
    var radios = c && c.querySelector('.opciones:not([hidden])');
    var destino = radios ? (radios.querySelector('[aria-checked=true]') || habilitados(radios)[0] || radios) : e;
    if (destino === radios) radios.setAttribute('tabindex', '-1');
    if (destino.focus) destino.focus();
    if (c && c.scrollIntoView && !M.quieto()) c.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  function estadoForm(form, t) { form.querySelector('.form-estado').textContent = t || ''; }

  function sacudir(form) {
    if (M.quieto()) return;
    form.classList.remove('sacude');
    void form.offsetWidth;
    form.classList.add('sacude');
    setTimeout(function () { form.classList.remove('sacude'); }, 400 * M.factor());
  }

  function errores(form, lista) {
    var vistas = document.getElementById('vistas');
    M.altura(vistas, function () {
      lista.forEach(function (x) { mostrar(x[0], x[1]); });
      estadoForm(form, lista.length > 1 ? MENSAJES.invalido : '');
    });
    sacudir(form);
    enfocar(lista[0][0]);
  }

  function validar(form) {
    var lista = [];
    controles(form).forEach(function (e) {
      var m = comprobarCampo(e);
      if (m) lista.push([e, m]);
      else mostrar(e, '');
    });
    return lista;
  }

  function cargando(form, si) {
    var b = form.querySelector('button.enviar');
    b.disabled = si;
    if (si) b.setAttribute('aria-busy', 'true');
    else b.removeAttribute('aria-busy');
  }

  function textoResumen(form, v) {
    var n = Number(v.Valoracion) || 0;
    if (n) return (v.Nombre ? v.Nombre + ' · ' : '') + n + '/5 · ' + NOTAS[n];
    if (form.getAttribute('data-tipo') !== 'reservas') return v.Nombre ? 'Gracias, ' + v.Nombre + '.' : 'Lo hemos recibido.';
    var partes = [];
    if (v.Personas) partes.push(v.Personas + (v.Personas === '1' ? ' persona' : ' personas'));
    if (v.Fecha) partes.push(etiquetaDia(v.Fecha));
    if (v.Hora) partes.push(v.Hora);
    if (v.Servicio) partes.push(v.Servicio);
    return (v.Nombre ? v.Nombre + ' · ' : '') + partes.join(' · ');
  }

  function exito(form, id, v, res) {
    var tipo = form.getAttribute('data-tipo');
    var t = document.getElementById('ticket');
    var demo = config.demo === true || previa;
    tipoTicket = tipo;
    t.querySelector('.ticket-titulo').textContent = tipo === 'reservas' ? MENSAJES.ok : MENSAJES.okResena;
    t.querySelector('.ticket-resumen').textContent = textoResumen(form, v);
    t.querySelector('.ticket-ref').textContent = id.slice(0, 6).toUpperCase();
    var cupon = t.querySelector('.ticket-cupon');
    var codigo = res && res.resultado && typeof res.resultado.cupon === 'string' ? res.resultado.cupon.trim().slice(0, 40) : '';
    cupon.textContent = '';
    if (codigo) {
      cupon.appendChild(el('span', { clase: 'ticket-cupon-k', texto: 'Tu cupón para la próxima visita' }));
      cupon.appendChild(el('b', { clase: 'ticket-cupon-codigo', texto: codigo }));
    }
    cupon.hidden = !codigo;
    var previo = t.querySelector('.ticket-google');
    if (previo) previo.parentNode.removeChild(previo);
    var nota = Number(v.Valoracion) || 0;
    if (tipo === 'resenas' && nota >= 4 && googleUrl()) t.querySelector('.ticket-pie').insertBefore(enlaceGoogle('ticket-google'), t.querySelector('.ticket-nota'));
    t.querySelector('.ticket-nota').textContent = demo ? MENSAJES.demo : tipo === 'reservas' ? 'Te confirmamos por teléfono o email.' : v.Privado === 'Si' ? MENSAJES.privadoNota : '';
    t.querySelector('.ticket-otra').textContent = tipo === 'reservas' ? 'Otra reserva' : 'Volver';
    mostrarVista(t, function () { reiniciar(form); }).then(function () { t.focus(); });
  }

  function reiniciar(form) {
    form.reset();
    cada(form.querySelectorAll('input[type=hidden]'), function (i) { i.value = ''; });
    cada(form.querySelectorAll('[data-estado]'), function (c) { c.removeAttribute('data-estado'); });
    cada(form.querySelectorAll('.campo-error'), function (p) { p.textContent = ''; });
    cada(form.querySelectorAll('[aria-invalid]'), function (n) { n.removeAttribute('aria-invalid'); });
    cada(form.querySelectorAll('.opciones'), function (g) { if (g.getAttribute('data-campo') !== 'Hora') marcar(g, null); });
    if (form.elements.Personas) form.elements.Personas.hidden = true;
    estadoForm(form, '');
    cada(form.querySelectorAll('.grupo-v'), function (b) { b.textContent = ''; });
    var est = form.querySelector('.estrellas');
    if (est) {
      pintarEstrellas(est, 0);
      ramaResena(form, true);
    }
    if (form.elements.Fecha) {
      form.elements.Fecha.value = '';
      pintarDias(form);
    }
    resumen(form);
  }

  function marcarDisponibilidad(form, motivo) {
    var e = form.elements[motivo === 'cerrado' ? 'Fecha' : 'Hora'] || form.elements.Fecha;
    if (!e) return estadoForm(form, MENSAJES[motivo]);
    errores(form, [[e, MENSAJES[motivo]]]);
  }

  function enviar(form) {
    var tipo = form.getAttribute('data-tipo');
    if (enviando[tipo]) return;
    var v = leer(form);
    if (v.Web) return exito(form, E.nuevoId(), v);
    var malos = validar(form);
    if (malos.length) return errores(form, malos);
    estadoForm(form, '');
    enviando[tipo] = true;
    cargando(form, true);
    var fin = function () { enviando[tipo] = false; cargando(form, false); };
    var comprobacion = tipo === 'reservas' && v.Fecha ? cargarMes(v.Fecha).then(function (cal) { return cal ? A.comprobar(cal, v) : ''; }) : Promise.resolve('');
    comprobacion.then(function (motivo) {
      if (motivo) { fin(); return marcarDisponibilidad(form, motivo); }
      var id = ids[tipo];
      if (config.demo === true || previa) {
        ids[tipo] = E.nuevoId();
        fin();
        return exito(form, id, v);
      }
      var url = E.url(config);
      if (!url) { fin(); return estadoForm(form, MENSAJES.sinConfig); }
      return E.enviar(url, E.payload(config, tipo, plantilla[tipo], v, id), 15000).then(function (res) {
        ids[tipo] = E.nuevoId();
        fin();
        exito(form, id, v, res);
      }, function (err) {
        fin();
        if (!err || err.message !== 'completa') return estadoForm(form, MENSAJES.red);
        A.limpiar();
        calendarios = {};
        return cargarMes(v.Fecha).then(function () {
          pintarHoras(form);
          var h = form.elements.Hora;
          var b = h && form.querySelector('.opciones[data-campo=Hora] [data-valor="' + v.Hora + '"]');
          if (b) { marcar(b.parentNode, null); h.value = ''; }
          marcarDisponibilidad(form, 'completa');
        });
      });
    });
  }

  function vistasTodas() { return document.querySelectorAll('#vistas > .vista, #vistas > .ticket'); }

  function mostrarVista(entrante, antes) {
    var saliente = null;
    cada(vistasTodas(), function (v) { if (!v.hidden && v !== entrante) saliente = v; });
    var vistas = document.getElementById('vistas');
    return M.crossfade(saliente, entrante, function () {
      M.altura(vistas, function () {
        cada(vistasTodas(), function (v) { v.hidden = v !== entrante; });
        if (antes) antes();
      });
      progreso();
    });
  }

  function activarTab(tipo) {
    var seg = document.getElementById('segmentado');
    var tab = document.getElementById('tab-' + tipo);
    cada(seg.querySelectorAll('[role=tab]'), function (t) {
      var si = t === tab;
      t.setAttribute('aria-selected', si ? 'true' : 'false');
      t.setAttribute('tabindex', si ? '0' : '-1');
    });
    moverPildora(seg, tab);
    var form = document.getElementById('form-' + tipo);
    if (!form.hidden) return Promise.resolve();
    return mostrarVista(form);
  }

  function segmentado(tipos) {
    var seg = document.getElementById('segmentado');
    if (tipos.length < 2) { seg.hidden = true; return; }
    tipos.forEach(function (tipo) {
      var t = el('button', { type: 'button', role: 'tab', id: 'tab-' + tipo, clase: 'segmento', 'aria-controls': 'form-' + tipo, 'aria-selected': 'false', tabindex: '-1', texto: plantilla[tipo].etiqueta || tipo });
      t.addEventListener('click', function () { activarTab(tipo); });
      t.addEventListener('keydown', function (ev) {
        var d = { ArrowRight: 1, ArrowLeft: -1 }[ev.key];
        if (!d) return;
        ev.preventDefault();
        var otro = tipos[(tipos.indexOf(tipo) + d + tipos.length) % tipos.length];
        activarTab(otro);
        document.getElementById('tab-' + otro).focus();
      });
      seg.appendChild(t);
      var f = document.getElementById('form-' + tipo);
      f.setAttribute('role', 'tabpanel');
      f.setAttribute('aria-labelledby', 'tab-' + tipo);
    });
  }

  function spotlight() {
    var t = document.getElementById('tarjeta');
    if (M.quieto() || !(window.matchMedia && window.matchMedia('(pointer: fine)').matches)) return;
    var raf = 0, x = 0, y = 0;
    t.addEventListener('pointermove', function (ev) {
      x = ev.clientX;
      y = ev.clientY;
      if (raf) return;
      raf = window.requestAnimationFrame(function () {
        raf = 0;
        var r = t.getBoundingClientRect();
        t.style.setProperty('--mx', (x - r.left) + 'px');
        t.style.setProperty('--my', (y - r.top) + 'px');
        t.setAttribute('data-luz', '');
      });
    });
    t.addEventListener('pointerleave', function () { t.removeAttribute('data-luz'); });
  }

  function vivo() {
    var cab = document.getElementById('cab');
    var marcarScroll = function () {
      if (window.scrollY > 8) cab.setAttribute('data-scroll', '');
      else cab.removeAttribute('data-scroll');
    };
    window.addEventListener('scroll', marcarScroll, { passive: true });
    marcarScroll();
    window.addEventListener('resize', function () {
      cada(document.querySelectorAll('[data-elegido]'), function (g) {
        var a = g.querySelector('[aria-checked=true], [aria-selected=true]');
        if (a) M.indicador(g, a);
      });
    });
    cada(document.querySelectorAll('.opciones-personas, .opciones-servicio'), function (f) { M.lupa(f, '.opcion'); });
    cada(document.querySelectorAll('.estrellas'), function (f) { M.lupa(f, '.estrella'); });
    spotlight();
    document.getElementById('ticket').querySelector('.ticket-otra').addEventListener('click', function () {
      var form = document.getElementById('form-' + tipoTicket);
      mostrarVista(form).then(function () {
        var primero = form.querySelector('[role=radio][tabindex="0"], input:not([type=hidden]), textarea');
        if (primero) primero.focus();
      });
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && !document.getElementById('ticket').hidden) document.getElementById('ticket').querySelector('.ticket-otra').click();
    });
  }

  function entrada() {
    var nodos = [document.querySelector('.cab-fila'), document.getElementById('titular'), document.getElementById('lema'), document.getElementById('segmentado')];
    var form = formActivo();
    if (form) cada(form.children, function (c) { if (!c.classList.contains('trampa') && !c.classList.contains('form-estado')) nodos.push(c); });
    M.escalonar(nodos.filter(function (n) { return n && !n.hidden; }), 40);
  }

  function renderizar() {
    pintarCabecera();
    var visibles = config.sections || {};
    var tipos = ['reservas', 'resenas'].filter(function (t) { return visibles[t] !== false && plantilla[t] && Array.isArray(plantilla[t].campos); });
    var vistas = document.getElementById('vistas');
    var ticket = document.getElementById('ticket');
    tipos.forEach(function (tipo, i) {
      var f = crearFormulario(tipo);
      f.hidden = i > 0;
      vistas.insertBefore(f, ticket);
    });
    segmentado(tipos);
    var reservas = document.getElementById('form-reservas');
    if (reservas) pintarDias(reservas);
    cada(document.querySelectorAll('form.vista'), resumen);
    var inicial = tipos.indexOf(window.location.hash.replace('#', '')) > 0 ? window.location.hash.replace('#', '') : tipos[0];
    if (tipos.length > 1) {
      document.getElementById('tab-' + inicial).setAttribute('aria-selected', 'true');
      document.getElementById('tab-' + inicial).setAttribute('tabindex', '0');
      cada(document.querySelectorAll('form.vista'), function (f) { f.hidden = f.id !== 'form-' + inicial; });
    }
    progreso();
    vivo();
    entrada();
    if (window.requestAnimationFrame) window.requestAnimationFrame(function () {
      var tab = document.getElementById('tab-' + inicial);
      if (tab) moverPildora(document.getElementById('segmentado'), tab);
    });
    if (reservas && config.disponibilidad_url) {
      var hoy = hoyIso();
      var ultimo = diasActuales.length ? diasActuales[diasActuales.length - 1].iso : hoy;
      Promise.all([cargarMes(hoy), ultimo.slice(0, 7) !== hoy.slice(0, 7) ? cargarMes(ultimo) : null]).then(function () {
        pintarDias(reservas);
        pintarEstado();
      });
    }
  }

  function campoDesdeEsquema(c) {
    var canonico = CANONICOS[c.id];
    var v = c.validacion || {};
    return {
      name: canonico || c.id,
      label: c.etiqueta,
      type: TIPOS_ESQUEMA[c.tipo] || 'text',
      required: c.obligatorio === true,
      placeholder: c.placeholder || null,
      opciones: c.opciones,
      opciones_config: c.id === 'servicio' ? 'servicios' : null,
      min: v.min,
      max: v.max,
      maxlength: v.maxlength,
      patron: v.patron,
      autocomplete: AUTOCOMPLETAR[c.id] || null,
      payload_label: c.id === 'privado' ? 'Mensaje privado' : canonico ? null : c.etiqueta,
      propio: true
    };
  }

  function aplicarPropios() {
    var t = config.texts || {};
    ['reservas', 'resenas'].forEach(function (tipo) {
      var def = plantilla[tipo];
      if (!def) return;
      var lista = config.forms && config.forms[tipo];
      if (config.addons && config.addons.formularios_dinamicos && Array.isArray(lista) && lista.length) def = mezclar(def, { campos: lista.filter(function (c) { return c && typeof c.id === 'string'; }).map(campoDesdeEsquema) });
      var boton = texto(t['boton_' + tipo], 40);
      if (boton) def = mezclar(def, { boton: boton });
      plantilla[tipo] = def;
    });
  }

  function obtenerConfig() {
    if (!previa) return pedirJson('config.json');
    return new Promise(function (resolver) {
      window.addEventListener('message', function recibir(ev) {
        if (ev.source !== window.parent || ev.origin !== window.location.origin || !ev.data || ev.data.tipo !== 'automatik-vista-previa' || typeof ev.data.config !== 'object') return;
        window.removeEventListener('message', recibir);
        resolver(mezclar(ev.data.config, { demo: true, exec_url: '', secret: '', disponibilidad_url: '' }));
      });
      window.parent.postMessage({ tipo: 'automatik-vista-previa-lista' }, window.location.origin);
    });
  }

  function errorGlobal(t) {
    var p = document.getElementById('error-global');
    p.textContent = t;
    p.hidden = false;
  }

  function iniciar() {
    obtenerConfig()
      .then(function (c) {
        config = c && typeof c === 'object' ? c : {};
        aplicarMarca();
        var nombre = NOMBRE_PLANTILLA.test(config.template || '') ? config.template : 'mesa';
        document.getElementById('css-plantilla').setAttribute('href', 'templates/' + nombre + '/template.css' + sufijo());
        return pedirJson('templates/' + nombre + '/template.json' + sufijo());
      })
      .then(function (p) {
        plantilla = p || {};
        aplicarPropios();
        var raiz = document.documentElement;
        if (!raiz.hasAttribute('data-familia') && (plantilla.familia === 'cartel' || plantilla.familia === 'consola')) raiz.setAttribute('data-familia', plantilla.familia);
        renderizar();
      })
      .catch(function () { errorGlobal(MENSAJES.sinConfig); })
      .then(function () {
        document.documentElement.setAttribute('data-listo', '');
        var bg = window.getComputedStyle ? window.getComputedStyle(document.documentElement).getPropertyValue('--t-bg').trim() : '';
        if (bg) document.querySelector('meta[name="theme-color"]').setAttribute('content', bg);
      });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
