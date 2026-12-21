(function () {
  'use strict';

  var CONFIG_URL = 'config.json';
  var NOMBRE_PLANTILLA = /^[a-z][a-z-]{2,30}$/;
  var MENSAJES = {
    ok: '¡Enviado! Gracias.',
    duplicado: 'Ya habíamos recibido este envío.',
    invalido: 'Revisa los campos marcados.',
    red: 'No se pudo enviar. Inténtalo de nuevo.',
    sinConfig: 'La página no está configurada todavía.',
    demo: 'Demo: en tu página, este envío llegaría a tu hoja y a tu email.',
    cerrado: 'Ese día no hay citas disponibles.',
    fueraHorario: 'Esa hora está fuera del horario.',
    completa: 'Esa hora ya está completa. Elige otra.'
  };
  var TIPOS_ESQUEMA = { texto: 'text', email: 'email', telefono: 'tel', fecha: 'date', hora: 'time', numero: 'number', select: 'select', textarea: 'textarea', checkbox: 'checkbox', valoracion: 'rating' };
  var NOMBRES_CANONICOS = { nombre: 'Nombre', email: 'Email', telefono: 'Telefono', fecha: 'Fecha', hora: 'Hora', personas: 'Personas', servicio: 'Servicio', notas: 'Notas', valoracion: 'Valoracion', comentario: 'Comentario', privado: 'Privado' };
  var TIPO_CONTROL = { contador: 'number', 'tira-dias': 'date', 'tira-horas': 'time', chips: 'select-one', tarjetas: 'select-one', 'valoracion-deslizable': 'rating' };
  var AUTOCOMPLETAR = { nombre: 'name', email: 'email', telefono: 'tel' };
  var disponibilidad = { meses: {}, estatica: null };
  var TIPOS_PAYLOAD = {
    text: 'INPUT_TEXT',
    email: 'INPUT_EMAIL',
    tel: 'INPUT_PHONE_NUMBER',
    date: 'INPUT_DATE',
    time: 'INPUT_TIME',
    number: 'INPUT_NUMBER',
    select: 'DROPDOWN',
    textarea: 'TEXTAREA',
    rating: 'RATING',
    checkbox: 'CHECKBOX'
  };
  var VARIABLES = {
    color_fondo: '--c-fondo',
    color_primario: '--c-primario',
    color_acento: '--c-acento',
    color_tinta: '--c-tinta',
    color_papel: '--c-superficie'
  };

  var config = null;
  var plantilla = null;
  var PREFIJO = /[?&]test=1(&|$)/.test(window.location.search) ? 'test-' : '';
  var ids = { reservas: nuevoId(), resenas: nuevoId() };

  function nuevoId() {
    var base;
    if (window.crypto && typeof window.crypto.randomUUID === 'function') base = window.crypto.randomUUID();
    else base = 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
    return PREFIJO + base;
  }

  function esMarcador(valor) {
    return !valor || /^(REEMPLAZAR|CHANGE_ME|TU_|<)/i.test(String(valor));
  }

  function el(tag, props, hijos) {
    var nodo = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      if (k === 'texto') nodo.textContent = props[k];
      else if (k === 'clase') nodo.className = props[k];
      else if (props[k] === true) nodo.setAttribute(k, '');
      else if (props[k] !== false && props[k] !== null && props[k] !== undefined) nodo.setAttribute(k, String(props[k]));
    });
    (hijos || []).forEach(function (h) { nodo.appendChild(h); });
    return nodo;
  }

  function isoDe(f) {
    return f.getFullYear() + '-' + String(f.getMonth() + 1).padStart(2, '0') + '-' + String(f.getDate()).padStart(2, '0');
  }

  function pedirJson(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json();
    });
  }

  function aplicarTema(theme) {
    var raiz = document.documentElement;
    var t = theme || {};
    var colores = { bg: ['--c-fondo'], surface: ['--c-superficie'], ink: ['--c-tinta'], accent: ['--c-acento', '--accent'] };
    Object.keys(colores).forEach(function (k) {
      if (/^#[0-9a-fA-F]{3,8}$/.test(t[k] || '')) colores[k].forEach(function (v) { raiz.style.setProperty(v, t[k]); });
    });
    if (/^([0-9]|[1-3][0-9]|40)px$/.test(t.radius || '')) ['--radius', '--r-campo', '--r-boton'].forEach(function (v) { raiz.style.setProperty(v, t.radius); });
    if (/^[A-Za-z0-9 -]{1,60}$/.test(t.font_display || '')) raiz.style.setProperty('--f-titulo', '"' + t.font_display + '", var(--fb-sans)');
    if (/^[A-Za-z0-9 -]{1,60}$/.test(t.font_body || '')) raiz.style.setProperty('--f-texto', '"' + t.font_body + '", var(--fb-sans)');
    if (t.animacion === 'reducida' || t.animacion === 'ninguna') raiz.setAttribute('data-animacion', t.animacion);
  }

  function camposDesdeEsquema(lista) {
    return lista.map(function (c) {
      var canonico = NOMBRES_CANONICOS[c.id];
      var v = c.validacion || {};
      return {
        name: canonico || c.id,
        label: c.etiqueta,
        type: TIPOS_ESQUEMA[c.tipo] || 'text',
        required: c.obligatorio === true,
        placeholder: c.placeholder || null,
        opciones: c.opciones,
        min: v.min,
        max: v.max,
        maxlength: v.maxlength,
        patron: v.patron,
        autocomplete: AUTOCOMPLETAR[c.id],
        grupo: c.tipo === 'fecha' || c.tipo === 'hora' ? 'cuando' : null,
        min_hoy: c.tipo === 'fecha',
        duracion_min: c.duracion_min,
        payload_label: c.id === 'privado' ? 'Mensaje privado' : canonico ? null : c.etiqueta
      };
    });
  }

  function aplicarTextos(t) {
    if (!t || typeof t !== 'object') return;
    var texto = function (v, max) { return typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : ''; };
    if (texto(t.lema, 120)) plantilla.lema = texto(t.lema, 120);
    if (texto(t.etiqueta, 40)) plantilla.etiqueta = texto(t.etiqueta, 40);
    if (texto(t.boton_reservas, 40) && plantilla.reservas) plantilla.reservas.boton = texto(t.boton_reservas, 40);
    if (texto(t.boton_resenas, 40) && plantilla.resenas) plantilla.resenas.boton = texto(t.boton_resenas, 40);
  }

  function fusionarPlantilla(base, propia) {
    var salida = JSON.parse(JSON.stringify(base));
    Object.keys(propia).forEach(function (k) {
      if (k === 'base') return;
      if ((k === 'reservas' || k === 'resenas') && propia[k] && typeof propia[k] === 'object') salida[k] = Object.assign({}, salida[k], propia[k]);
      else salida[k] = propia[k];
    });
    return salida;
  }

  function aplicarBranding(branding) {
    var raiz = document.documentElement;
    Object.keys(VARIABLES).forEach(function (k) {
      var v = branding && branding[k];
      if (typeof v === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(v)) raiz.style.setProperty(VARIABLES[k], v);
    });
    var fuentes = { fuente_titulo: '--f-titulo', fuente_texto: '--f-texto' };
    Object.keys(fuentes).forEach(function (k) {
      var v = branding && branding[k];
      if (typeof v === 'string' && /^[A-Za-z0-9 -]{1,60}$/.test(v)) raiz.style.setProperty(fuentes[k], '"' + v + '", var(--fb-sans)');
    });
    if (branding && /^#[0-9a-fA-F]{3,8}$/.test(branding.color_fondo || '')) {
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', branding.color_fondo);
    }
  }

  function mostrarErrorGlobal(texto) {
    var p = document.getElementById('error-global');
    p.textContent = texto;
    p.hidden = false;
  }

  function grupoDe(ref) {
    return ref.hidden && ref.parentNode && ref.parentNode.querySelector ? ref.parentNode.querySelector('.control-grupo') : null;
  }

  function errorCampo(form, ref, texto) {
    var id = 'err-' + form.dataset.tipo + '-' + (ref.name || 'valoracion');
    var span = document.getElementById(id);
    if (!texto) {
      if (span) span.remove();
      if (ref.removeAttribute) ref.removeAttribute('aria-describedby');
      if (grupoDe(ref)) grupoDe(ref).removeAttribute('aria-describedby');
      return;
    }
    if (!span) {
      span = document.createElement('span');
      span.id = id;
      span.className = 'error-campo';
      ref.insertAdjacentElement('afterend', span);
    }
    span.textContent = texto;
    ref.setAttribute('aria-describedby', id);
    if (grupoDe(ref)) grupoDe(ref).setAttribute('aria-describedby', id);
  }

  function opcionesDe(campo) {
    var desdeConfig = campo.opciones_config && config.sector && config.sector[campo.opciones_config];
    if (Array.isArray(desdeConfig) && desdeConfig.length) return desdeConfig.map(String);
    return Array.isArray(campo.opciones) ? campo.opciones.map(String) : [];
  }

  function envolver(campo, control, extra) {
    var etiqueta = el('label', { clase: 'campo' + (campo.type === 'select' ? ' es-select' : '') });
    var texto = el('span', { texto: campo.label });
    if (campo.required !== true) texto.appendChild(el('span', { clase: 'opcional', texto: 'opcional' }));
    etiqueta.appendChild(texto);
    etiqueta.appendChild(el('div', { clase: 'caja' + (extra || '') }, [control]));
    return etiqueta;
  }

  function crearControl(campo, tipoForm) {
    var t = campo.type;
    if (t === 'rating') {
      var grupo = el('fieldset', { clase: 'valoracion campo' }, [el('legend', { texto: campo.label })]);
      var fila = el('div', { clase: 'estrellas-fila' });
      var estrellas = el('div', { clase: 'estrellas' });
      var salida = el('output', { clase: 'valoracion-texto', 'aria-live': 'polite', texto: '– / 5' });
      [5, 4, 3, 2, 1].forEach(function (n) {
        var id = tipoForm + '-v' + n;
        var radio = el('input', { type: 'radio', id: id, name: campo.name, value: n, required: campo.required === true });
        radio.addEventListener('change', function () {
          salida.textContent = n + ' / 5';
          salida.setAttribute('data-valor', String(n));
          errorCampo(radio.form, estrellas, '');
        });
        estrellas.appendChild(radio);
        estrellas.appendChild(el('label', { for: id, title: n + ' de 5', 'aria-label': n + ' de 5', texto: campo.simbolo || '★' }));
      });
      fila.appendChild(estrellas);
      fila.appendChild(salida);
      grupo.appendChild(fila);
      return grupo;
    }
    if (t === 'checkbox') {
      var caja = el('input', { type: 'checkbox', name: campo.name, value: 'Si' });
      var bloque = el('span', { clase: 'privado-texto' }, [el('strong', { texto: campo.label })]);
      if (campo.ayuda) bloque.appendChild(el('small', { texto: campo.ayuda }));
      return el('label', { clase: 'privado' }, [caja, bloque]);
    }
    var control;
    if (t === 'textarea') {
      control = el('textarea', { name: campo.name, rows: campo.rows || 3, maxlength: campo.maxlength, placeholder: campo.placeholder, autocapitalize: 'sentences' });
    } else if (t === 'select') {
      var opciones = opcionesDe(campo);
      if (!opciones.length) return null;
      control = el('select', { name: campo.name, required: campo.required === true }, [el('option', { value: '', texto: 'Elige una opción' })]);
      opciones.forEach(function (o) { control.appendChild(el('option', { value: o, texto: o })); });
    } else {
      control = el('input', {
        type: t,
        name: campo.name,
        autocomplete: campo.autocomplete,
        autocapitalize: campo.autocapitalize || (t === 'text' ? 'sentences' : 'off'),
        enterkeyhint: campo.enterkeyhint,
        placeholder: campo.placeholder,
        inputmode: t === 'email' ? 'email' : t === 'tel' ? 'tel' : t === 'number' ? 'numeric' : null,
        spellcheck: t === 'email' ? 'false' : null,
        min: campo.min,
        max: campo.max,
        step: t === 'number' ? 1 : null,
        value: campo.value,
        maxlength: campo.maxlength,
        pattern: campo.patron
      });
    }
    if (campo.required === true) control.setAttribute('required', '');
    if (t === 'date' && campo.min_hoy) {
      control.min = isoDe(new Date());
    }
    control.addEventListener('blur', function () { validarCampo(control.form, control, true); });
    control.addEventListener('input', function () {
      if (control.getAttribute('aria-invalid') === 'true') validarCampo(control.form, control, false);
    });
    return envolver(campo, control, t === 'date' || t === 'time' || t === 'select' ? ' sin-marca' : '');
  }

  function campoExtra(x) {
    return {
      name: x.name,
      label: x.label,
      type: x.type === 'chips' ? 'select' : x.type === 'textarea' ? 'textarea' : 'text',
      required: x.required === true,
      opciones: x.opciones || [],
      maxlength: x.maxlength,
      placeholder: x.placeholder || null,
      extra: true
    };
  }

  function comoDiv(nodo) {
    var d = el('div', { clase: nodo.className });
    while (nodo.firstChild) d.appendChild(nodo.firstChild);
    return d;
  }

  function cargarDias(cont) {
    if (!config.calendar && !config.disponibilidad_url) return;
    var C = window.AutomatikControles;
    var hoy = new Date();
    var fin = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 13);
    var mes = isoDe(hoy).slice(0, 7);
    var otroMes = isoDe(fin).slice(0, 7) !== mes;
    Promise.all([cargarDisponibilidad(isoDe(hoy)), otroMes ? cargarDisponibilidad(isoDe(fin)) : null]).then(function (cals) {
      var lista = C.dias(hoy, 14, cals[0]);
      if (otroMes) {
        var otra = C.dias(hoy, 14, cals[1]);
        lista = lista.map(function (d, i) { return d.iso.slice(0, 7) === mes ? d : otra[i]; });
      }
      C.refrescar(cont, lista);
    });
  }

  function aplicarControl(nodo, campo, control) {
    var C = window.AutomatikControles;
    if (!control || !C || !TIPO_CONTROL[control]) return nodo;
    var rating = campo.type === 'rating';
    var nativo = rating ? nodo.querySelector('.estrellas') : nodo.querySelector('input,select');
    if (!nativo || (rating ? control !== 'valoracion-deslizable' : nativo.type !== TIPO_CONTROL[control])) return nodo;
    if (nodo.tagName === 'LABEL') nodo = comoDiv(nodo);
    if (!rating && campo.label) nativo.setAttribute('aria-label', campo.label);
    var ctx = {};
    if (control === 'chips' || control === 'tarjetas') ctx.opciones = opcionesDe(campo);
    if (control === 'tira-dias') ctx.dias = C.dias(new Date(), 14, null);
    if (control === 'tira-horas') ctx.horas = [];
    var cont = C.capa(control, nativo, campo, ctx);
    if (control === 'tira-dias') cargarDias(cont);
    var ef = window.AutomatikEfectos;
    var tira = cont.querySelector('.control-grupo');
    if (tira && ef && ef.lupa && (control === 'tira-dias' || control === 'tira-horas')) ef.lupa(tira);
    return nodo;
  }

  function pasoActual(form) {
    return Number(form.getAttribute('data-paso-actual') || 0);
  }

  function fijarPaso(form, n) {
    Array.prototype.forEach.call(form.querySelectorAll('.paso'), function (p, i) { p.hidden = i !== n; });
    form.setAttribute('data-paso-actual', String(n));
  }

  function irAPaso(form, n, dir) {
    var cambio = function () {
      fijarPaso(form, n);
      var leyenda = form.querySelectorAll('.paso')[n].querySelector('legend');
      leyenda.setAttribute('tabindex', '-1');
      leyenda.focus();
    };
    form.setAttribute('data-dir', dir);
    transicionar(cambio);
  }

  function avanzar(form) {
    var n = pasoActual(form);
    var paso = form.querySelectorAll('.paso')[n];
    var invalidos = validar(form, form.dataset.tipo, leerValores(form), paso);
    if (invalidos.length) {
      estado(form, MENSAJES.invalido, 'error');
      mostrarCampo(form, invalidos[0]);
      return;
    }
    estado(form, '', '');
    irAPaso(form, n + 1, 'der');
  }

  function mostrarCampo(form, campo) {
    var paso = campo.closest && campo.closest('.paso');
    if (paso) {
      var n = Number(paso.getAttribute('data-paso'));
      if (n !== pasoActual(form)) fijarPaso(form, n);
    }
    var foco = campo;
    if (campo.hidden && campo.parentNode) foco = campo.parentNode.querySelector('[role="radio"][tabindex="0"]') || campo;
    if (foco.focus) foco.focus();
  }

  function textoResumen(barra) {
    if (!barra) return '';
    return Array.prototype.map.call(barra.querySelectorAll('span'), function (s) { return s.textContent; }).join(' · ');
  }

  function etiquetaFecha(iso) {
    var p = String(iso).split('-');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) return iso;
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 12).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/[.,]/g, '');
  }

  function actualizarResumen(form) {
    var barra = form.querySelector('.resumen');
    if (!barra) return;
    var v = leerValores(form);
    barra.textContent = '';
    var extras = (((plantilla[form.getAttribute('data-tipo')] || {}).experiencia || {}).extras || []).map(function (x) { return x.name; });
    ['Fecha', 'Hora', 'Personas', 'Servicio'].concat(extras).forEach(function (n) {
      if (!v[n]) return;
      barra.appendChild(el('span', { 'data-campo': n, texto: n === 'Personas' ? v[n] + (v[n] === '1' ? ' persona' : ' personas') : n === 'Fecha' ? etiquetaFecha(v[n]) : v[n] }));
    });
    barra.hidden = !barra.children.length;
  }

  function transicionar(cambio, nombres) {
    var ef = window.AutomatikEfectos;
    if (ef && typeof ef.transicion === 'function') return ef.transicion(cambio, nombres);
    cambio();
    return Promise.resolve();
  }

  function resumenElegido(form, nativo) {
    var barra = form.querySelector('.resumen');
    var capa = nativo && nativo.closest ? nativo.closest('.control-tira-dias, .control-tira-horas, .control-chips, .control-tarjetas') : null;
    var boton = null;
    if (capa) {
      Array.prototype.forEach.call(capa.querySelectorAll('[role="radio"]'), function (b) {
        if (b.getAttribute('data-valor') === nativo.value) boton = b;
      });
    }
    if (!barra || !boton) {
      actualizarResumen(form);
      return;
    }
    var span = null;
    transicionar(function () {
      boton.style.viewTransitionName = '';
      actualizarResumen(form);
      span = form.querySelector('.resumen [data-campo="' + nativo.name + '"]');
      if (span) span.style.viewTransitionName = 'elegido';
    }, { elegido: boton }).then(function () {
      if (span) span.style.viewTransitionName = '';
    });
  }

  function actualizarHoras(form) {
    var capa = form.querySelector('.control-tira-horas');
    var campoFecha = form.elements.Fecha;
    if (!capa || !campoFecha) return;
    var C = window.AutomatikControles;
    var fecha = campoFecha.value;
    if (!fecha) {
      if (form.elements.Hora) form.elements.Hora.value = '';
      C.refrescar(capa, []);
      return;
    }
    var exp = definicion(form.dataset.tipo).experiencia || {};
    cargarDisponibilidad(fecha).then(function (cal) {
      if (campoFecha.value !== fecha) return;
      C.refrescar(capa, C.horas(fecha, cal, exp.franjas_defecto || [], exp.paso_min || (cal && cal.duracion) || 30, new Date()));
    });
  }

  function reiniciar(form) {
    form.reset();
    limpiarEstados(form);
    Array.prototype.forEach.call(form.elements, function (e) {
      if (e.name && e.closest('[class*="control-"]')) e.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    if (form.querySelector('.paso')) fijarPaso(form, 0);
    actualizarHoras(form);
    actualizarResumen(form);
  }

  function cerrarTicket() {
    var t = document.getElementById('ticket');
    if (!t || t.hidden) return;
    var form = t.__form;
    t.hidden = true;
    t.textContent = '';
    if (form) {
      reiniciar(form);
      estado(form, '', '');
      form.hidden = false;
    }
  }

  function mostrarTicket(form, resumen) {
    var t = document.getElementById('ticket');
    if (!t) return;
    t.textContent = '';
    t.appendChild(el('h2', { clase: 'ticket-nombre', texto: config.nombre || '' }));
    if (resumen) t.appendChild(el('p', { clase: 'ticket-resumen', texto: resumen }));
    t.appendChild(el('p', { clase: 'ticket-mensaje', texto: form.querySelector('.estado').textContent }));
    var otra = el('button', { type: 'button', clase: 'boton otra', texto: form.dataset.tipo === 'resenas' ? 'Otra reseña' : 'Otra reserva' });
    otra.addEventListener('click', cerrarTicket);
    t.appendChild(otra);
    t.__form = form;
    var titulo = t.querySelector('.ticket-nombre');
    titulo.setAttribute('tabindex', '-1');
    var cambio = function () {
      form.hidden = true;
      t.hidden = false;
      titulo.focus();
    };
    var barra = form.querySelector('.resumen');
    var nombres = { negocio: document.getElementById('negocio') };
    if (barra && !barra.hidden && resumen) nombres.resumen = barra;
    var ticketResumen = t.querySelector('.ticket-resumen');
    var original = cambio;
    cambio = function () {
      nombres.negocio.style.viewTransitionName = '';
      titulo.style.viewTransitionName = 'negocio';
      if (nombres.resumen && ticketResumen) {
        nombres.resumen.style.viewTransitionName = '';
        ticketResumen.style.viewTransitionName = 'resumen';
      }
      original();
    };
    transicionar(cambio, nombres).then(function () {
      titulo.style.viewTransitionName = '';
      if (ticketResumen) ticketResumen.style.viewTransitionName = '';
    });
  }

  function crearFormulario(tipo, def) {
    var propios = !!(config.forms && Array.isArray(config.forms[tipo]) && config.forms[tipo].length);
    var exp = def.experiencia || {};
    if (propios) {
      exp = { controles: exp.controles || {} };
      def = Object.assign({}, def, { campos: camposDesdeEsquema(config.forms[tipo]), experiencia: exp });
    }
    plantilla[tipo] = def;
    var controles = exp.controles || {};
    var form = el('form', { id: 'form-' + tipo, 'data-tipo': tipo, novalidate: true });
    form.appendChild(el('div', { clase: 'trampa', 'aria-hidden': 'true' }, [
      el('label', { texto: 'No rellenar' }, [el('input', { type: 'text', name: 'Web', tabindex: '-1', autocomplete: 'off' })])
    ]));
    var indice = 0;
    var nodos = {};
    var orden = [];
    def.campos.concat(propios ? [] : (exp.extras || []).map(campoExtra)).forEach(function (campo) {
      if (campo.name === 'Valoracion' && campo.type === 'rating' && !propios) campo = Object.assign({}, campo, { label: exp.pregunta || campo.label, simbolo: exp.simbolo });
      var nodo = crearControl(campo, tipo);
      if (!nodo) return;
      nodo = aplicarControl(nodo, campo, campo.extra && campo.type === 'select' ? 'chips' : controles[campo.name]);
      nodo.style.setProperty('--i', String(Math.min(indice++, 8)));
      nodos[campo.name] = nodo;
      orden.push({ campo: campo, nodo: nodo });
    });
    var pasos = propios || !Array.isArray(exp.pasos) ? [] : exp.pasos.map(function (p) {
      return { titulo: p.titulo, campos: p.campos.filter(function (n) { return nodos[n]; }) };
    }).filter(function (p) { return p.campos.length; });
    if (pasos.length) {
      var usados = {};
      pasos.forEach(function (p) { p.campos.forEach(function (n) { usados[n] = true; }); });
      orden.forEach(function (o) { if (!usados[o.campo.name]) pasos[pasos.length - 1].campos.push(o.campo.name); });
      if (exp.resumen) form.appendChild(el('div', { clase: 'resumen', hidden: true }));
      pasos.forEach(function (p, i) {
        var fs = el('fieldset', { clase: 'paso', 'data-paso': i, hidden: i !== 0 }, [el('legend', { texto: p.titulo })]);
        p.campos.forEach(function (n) { fs.appendChild(nodos[n]); });
        var nav = el('div', { clase: 'paso-nav' });
        if (i > 0) {
          var atras = el('button', { type: 'button', clase: 'boton secundario atras', texto: 'Atrás' });
          atras.addEventListener('click', function () { irAPaso(form, i - 1, 'izq'); });
          nav.appendChild(atras);
        }
        if (i < pasos.length - 1) {
          var sig = el('button', { type: 'button', clase: 'boton primario siguiente', texto: 'Siguiente' });
          sig.addEventListener('click', function () { avanzar(form); });
          nav.appendChild(sig);
        } else {
          nav.appendChild(el('button', { type: 'submit', clase: 'boton primario', texto: def.boton }));
        }
        fs.appendChild(nav);
        form.appendChild(fs);
      });
      form.setAttribute('data-paso-actual', '0');
      form.addEventListener('input', function (ev) { resumenElegido(form, ev.target); });
      form.addEventListener('change', function () { actualizarResumen(form); });
      actualizarResumen(form);
    } else {
      var fila = null;
      var filaGrupo = '';
      orden.forEach(function (o) {
        if (o.campo.grupo) {
          if (!fila || filaGrupo !== o.campo.grupo) {
            fila = el('div', { clase: 'fila' });
            filaGrupo = o.campo.grupo;
            form.appendChild(fila);
          }
          fila.appendChild(o.nodo);
          return;
        }
        fila = null;
        filaGrupo = '';
        form.appendChild(o.nodo);
      });
      form.appendChild(el('button', { type: 'submit', clase: 'boton primario', texto: def.boton }));
    }
    form.appendChild(el('p', { clase: 'estado', role: 'status', 'aria-live': 'polite' }));
    form.addEventListener('change', function (ev) {
      if (ev.target && ev.target.name === 'Fecha') actualizarHoras(form);
    });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (pasos.length && pasoActual(form) < pasos.length - 1) avanzar(form);
      else enviar(form);
    });
    return form;
  }

  function activarPestana(nombre) {
    cerrarTicket();
    var previa = document.querySelector('.pestana.activa');
    if (previa && previa.dataset.panel !== nombre) document.getElementById('paneles').setAttribute('data-dir', nombre === 'resenas' ? 'der' : 'izq');
    var cambio = function () {
      Array.prototype.forEach.call(document.querySelectorAll('.pestana'), function (t) {
        var activa = t.dataset.panel === nombre;
        t.classList.toggle('activa', activa);
        t.setAttribute('aria-selected', activa ? 'true' : 'false');
        t.setAttribute('tabindex', activa ? '0' : '-1');
        if (activa) document.getElementById('pestanas').setAttribute('data-activa', t.dataset.panel === 'resenas' ? '1' : '0');
      });
      Array.prototype.forEach.call(document.querySelectorAll('.panel'), function (p) {
        var activo = p.id === 'panel-' + nombre;
        p.classList.toggle('activo', activo);
        p.hidden = !activo;
      });
    };
    transicionar(cambio);
  }

  function renderizar() {
    var titulo = document.getElementById('negocio');
    titulo.textContent = config.nombre || '';
    var letras = String(config.nombre || '').trim();
    var cuenta = typeof Array.from === 'function' ? Array.from(letras).length : letras.length;
    titulo.setAttribute('data-largo', cuenta <= 12 ? 'corto' : cuenta <= 24 ? 'medio' : 'largo');
    document.getElementById('lema').textContent = plantilla.lema || '';
    document.getElementById('insignia').textContent = plantilla.etiqueta || 'Reservas y reseñas';
    if (config.nombre) {
      document.title = config.nombre;
      var og = document.querySelector('meta[property="og:title"]');
      if (og) og.setAttribute('content', config.nombre);
    }
    var visibles = config.sections || {};
    if (/^(\.\.\/)?[a-z0-9-]+\/$/.test(config.comercial_url || '') && visibles.firma !== false) {
      document.querySelector('#firma a').setAttribute('href', config.comercial_url);
      document.getElementById('firma').hidden = false;
    }
    var pestanas = document.getElementById('pestanas');
    var paneles = document.getElementById('paneles');
    var tipos = ['reservas', 'resenas'].filter(function (t) { return visibles[t] !== false; });
    if (!tipos.length) tipos = ['reservas'];
    if (tipos.length === 1) pestanas.hidden = true;
    tipos.forEach(function (tipo, i) {
      var def = plantilla[tipo];
      pestanas.appendChild(el('button', {
        type: 'button',
        clase: 'pestana' + (i === 0 ? ' activa' : ''),
        role: 'tab',
        id: 'tab-' + tipo,
        'aria-controls': 'panel-' + tipo,
        'aria-selected': i === 0 ? 'true' : 'false',
        'data-panel': tipo,
        texto: def.etiqueta
      }));
      var panel = el('section', {
        id: 'panel-' + tipo,
        clase: 'panel' + (i === 0 ? ' activo' : ''),
        role: 'tabpanel',
        'aria-labelledby': 'tab-' + tipo,
        hidden: i !== 0
      });
      panel.appendChild(crearFormulario(tipo, def));
      paneles.appendChild(panel);
    });
    Array.prototype.forEach.call(document.querySelectorAll('.pestana'), function (t) {
      t.addEventListener('click', function () { activarPestana(t.dataset.panel); });
      t.addEventListener('keydown', function (ev) {
        if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
        var otra = document.querySelector('.pestana:not([data-panel="' + t.dataset.panel + '"])');
        activarPestana(otra.dataset.panel);
        otra.focus();
      });
    });
    activarPestana(tipos[0]);
    var hash = window.location.hash.replace('#', '');
    if (tipos.indexOf(hash) !== -1) activarPestana(hash);
  }

  function endpoint() {
    var base = config && config.exec_url;
    if (esMarcador(base)) return '';
    var url = new URL(base, window.location.href);
    if (!url.searchParams.get('secret') && !esMarcador(config.secret)) url.searchParams.set('secret', config.secret);
    if (esMarcador(url.searchParams.get('secret'))) return '';
    return url.toString();
  }

  function definicion(tipo) {
    return plantilla[tipo];
  }

  function componerNotas(def, valores) {
    var notas = valores.Notas || '';
    var lineas = [];
    ((def.experiencia && def.experiencia.extras) || []).forEach(function (x) {
      if (valores[x.name]) lineas.push(x.label + ': ' + valores[x.name]);
    });
    if (!lineas.length) return notas;
    return (notas ? notas + '\n' : '') + lineas.join('\n');
  }

  function construirPayload(tipo, valores) {
    var ahora = new Date().toISOString();
    var id = ids[tipo];
    var def = definicion(tipo);
    var fields = [];
    def.campos.forEach(function (campo) {
      if (campo.type === 'select' && !opcionesDe(campo).length) return;
      var v = valores[campo.name];
      var valor;
      if (campo.type === 'checkbox') valor = v === 'Si';
      else if (campo.name === 'Notas') valor = componerNotas(def, valores);
      else if (campo.type === 'number' || campo.type === 'rating') valor = Number(v);
      else valor = v || '';
      if (valor === '' && !campo.required && campo.type !== 'textarea') return;
      var label = campo.payload_label || campo.name;
      fields.push({ key: 'question_' + label.toLowerCase().replace(/\s+/g, '_'), label: label, type: TIPOS_PAYLOAD[campo.type], value: valor });
    });
    return {
      eventId: nuevoId(),
      eventType: 'FORM_RESPONSE',
      createdAt: ahora,
      tenantId: config.tenant_id || '',
      template: config.template || '',
      data: {
        responseId: id,
        submissionId: id,
        respondentId: id,
        formId: (config.form_ids && config.form_ids[tipo]) || '',
        formName: def.form_name || tipo,
        createdAt: ahora,
        fields: fields
      }
    };
  }

  function leerValores(form) {
    var valores = {};
    Array.prototype.forEach.call(form.elements, function (e) {
      if (!e.name) return;
      if (e.type === 'radio' || e.type === 'checkbox') {
        if (e.checked) valores[e.name] = e.value;
        return;
      }
      valores[e.name] = String(e.value || '').trim();
    });
    return valores;
  }

  function evaluarCampo(e) {
    var valor = String(e.value || '').trim();
    var vacio = e.required && !valor;
    var malo = !!valor && typeof e.checkValidity === 'function' && !e.checkValidity();
    return { vacio: vacio, malo: malo, valor: valor };
  }

  function validarCampo(form, e, mostrarVacio) {
    if (!form || !e.name || e.name === 'Web') return true;
    var r = evaluarCampo(e);
    var invalido = (r.vacio && mostrarVacio) || r.malo;
    e.setAttribute('aria-invalid', invalido ? 'true' : 'false');
    errorCampo(form, e, invalido ? (r.vacio ? 'Campo obligatorio' : 'Formato no válido') : '');
    var envoltorio = e.closest('.campo');
    if (envoltorio) envoltorio.setAttribute('data-estado', invalido ? 'error' : r.valor ? 'ok' : '');
    return !(r.vacio || r.malo);
  }

  function validar(form, tipo, valores, ambito) {
    var invalidos = [];
    ambito = ambito || form;
    Array.prototype.forEach.call(ambito.querySelectorAll('input,select,textarea'), function (e) {
      if (!e.name || e.type === 'submit' || e.type === 'radio' || e.type === 'checkbox' || e.name === 'Web') return;
      if (!validarCampo(form, e, true)) invalidos.push(e);
    });
    var estrellas = ambito.querySelector('.estrellas');
    if (estrellas) {
      var requerida = ambito.querySelector('.estrellas input[required]');
      var v = Number(valores.Valoracion);
      var sinValor = !!requerida && !(v >= 1 && v <= 5);
      errorCampo(form, estrellas, sinValor ? 'Elige una valoración' : '');
      if (sinValor) invalidos.push(estrellas);
    }
    return invalidos;
  }

  function minutos(h) {
    var p = String(h || '').split(':');
    return Number(p[0]) * 60 + Number(p[1] || 0);
  }

  function normalizarDisponibilidad(d) {
    return {
      laborables: Array.isArray(d.dias_laborables) ? d.dias_laborables : [1, 2, 3, 4, 5, 6, 7],
      franjas: d.franjas && typeof d.franjas === 'object' ? d.franjas : {},
      cerrados: Array.isArray(d.cerrados) ? d.cerrados : [],
      completas: d.completas && typeof d.completas === 'object' ? d.completas : {},
      duracion: Number(d.duracion_cita_min) || 0
    };
  }

  function cargarDisponibilidad(fecha) {
    if (!config.calendar && !config.disponibilidad_url) return Promise.resolve(null);
    var mes = String(fecha || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(mes)) return Promise.resolve(null);
    if (disponibilidad.meses[mes]) return Promise.resolve(disponibilidad.meses[mes]);
    var estatica = config.calendar ? normalizarDisponibilidad(config.calendar) : null;
    if (!/^https:\/\//.test(config.disponibilidad_url || '') || config.demo === true) return Promise.resolve(estatica);
    return pedirJson(config.disponibilidad_url + '&mes=' + mes)
      .then(function (d) {
        if (!d || !d.ok) return estatica;
        disponibilidad.meses[mes] = normalizarDisponibilidad(d);
        return disponibilidad.meses[mes];
      })
      .catch(function () { return estatica; });
  }

  function duracionElegida(form, base) {
    var dur = base;
    (plantilla.reservas.campos || []).forEach(function (c) {
      var e = form.elements[c.name];
      if (c.duracion_min && e && e.value) dur = c.duracion_min;
    });
    return dur;
  }

  function comprobarDisponibilidad(form, valores, d) {
    if (!d || !valores.Fecha) return '';
    var partes = valores.Fecha.split('-');
    var dia = new Date(Number(partes[0]), Number(partes[1]) - 1, Number(partes[2])).getDay() || 7;
    if (d.cerrados.indexOf(valores.Fecha) !== -1 || d.laborables.indexOf(dia) === -1) return 'cerrado';
    if (!valores.Hora) return '';
    var franjas = d.franjas[String(dia)];
    var inicio = minutos(valores.Hora);
    var fin = inicio + duracionElegida(form, d.duracion);
    if (Array.isArray(franjas) && franjas.length && !franjas.some(function (f) { return inicio >= minutos(f[0]) && fin <= minutos(f[1]); })) return 'fueraHorario';
    if ((d.completas[valores.Fecha] || []).indexOf(valores.Hora) !== -1) return 'completa';
    return '';
  }

  function estado(form, texto, clase) {
    var p = form.querySelector('.estado');
    p.textContent = texto;
    p.className = 'estado' + (clase ? ' ' + clase : '');
    form.setAttribute('data-estado', clase || '');
  }

  function limpiarEstados(form) {
    Array.prototype.forEach.call(form.querySelectorAll('.campo'), function (c) { c.removeAttribute('data-estado'); });
    Array.prototype.forEach.call(form.querySelectorAll('.error-campo'), function (n) { n.remove(); });
    Array.prototype.forEach.call(form.querySelectorAll('[aria-invalid]'), function (n) { n.removeAttribute('aria-invalid'); });
    var salida = form.querySelector('.valoracion-texto');
    if (salida) {
      salida.textContent = '– / 5';
      salida.removeAttribute('data-valor');
    }
  }

  function enviar(form) {
    var tipo = form.dataset.tipo;
    var boton = form.querySelector('button[type="submit"]');
    var valores = leerValores(form);
    if (valores.Web) {
      estado(form, MENSAJES.ok, 'ok');
      reiniciar(form);
      return;
    }
    var invalidos = validar(form, tipo, valores);
    if (invalidos.length) {
      estado(form, MENSAJES.invalido, 'error');
      if (invalidos[0]) mostrarCampo(form, invalidos[0]);
      return;
    }
    if (tipo !== 'reservas') return continuarEnvio(form, tipo, valores);
    boton.disabled = true;
    cargarDisponibilidad(valores.Fecha).then(function (d) {
      boton.disabled = false;
      var motivo = comprobarDisponibilidad(form, valores, d);
      if (!motivo) return continuarEnvio(form, tipo, valores);
      var campo = form.elements[motivo === 'cerrado' ? 'Fecha' : 'Hora'] || form.elements.Fecha;
      if (campo) {
        campo.setAttribute('aria-invalid', 'true');
        errorCampo(form, campo, MENSAJES[motivo]);
        mostrarCampo(form, campo);
      }
      estado(form, MENSAJES[motivo], 'error');
    });
  }

  function continuarEnvio(form, tipo, valores) {
    var boton = form.querySelector('button[type="submit"]');
    if (config.demo === true) {
      estado(form, MENSAJES.demo, 'ok');
      var textoDemo = textoResumen(form.querySelector('.resumen'));
      reiniciar(form);
      mostrarTicket(form, textoDemo);
      return;
    }
    var url = endpoint();
    if (!url) {
      estado(form, MENSAJES.sinConfig, 'error');
      return;
    }
    boton.disabled = true;
    boton.setAttribute('aria-busy', 'true');
    estado(form, 'Enviando…', '');
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(construirPayload(tipo, valores))
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res && res.error === 'no_disponible') {
          disponibilidad.meses = {};
          throw new Error('completa');
        }
        if (!res || !res.ok || res.ignorado) throw new Error('rechazado');
        estado(form, res.duplicado ? MENSAJES.duplicado : MENSAJES.ok, 'ok');
        var textoOk = textoResumen(form.querySelector('.resumen'));
        reiniciar(form);
        ids[tipo] = nuevoId();
        mostrarTicket(form, textoOk);
      })
      .catch(function (err) {
        var completa = err && err.message === 'completa';
        estado(form, completa ? MENSAJES.completa : MENSAJES.red, 'error');
        if (!completa) return;
        var campo = form.elements.Hora || form.elements.Fecha;
        if (campo) {
          campo.setAttribute('aria-invalid', 'true');
          errorCampo(form, campo, MENSAJES.completa);
          mostrarCampo(form, campo);
        }
        actualizarHoras(form);
      })
      .then(function () {
        boton.disabled = false;
        boton.removeAttribute('aria-busy');
      });
  }

  function sufijoVersion() {
    return config && /^[a-f0-9]{6,16}$/.test(config.version || '') ? '?v=' + config.version : '';
  }

  function svgSeguro(texto) {
    var t = String(texto || '').trim();
    return /^<svg/i.test(t) && !/<script/i.test(t) && !/\son[a-z]+\s*=/i.test(t) && !/javascript:/i.test(t) ? t : '';
  }

  function cargarCabecera(nombres) {
    var destino = document.getElementById('ilustracion');
    nombres = nombres.slice();
    if (nombres.indexOf('generico') < 0) nombres.push('generico');
    var intento = function (i) {
      if (!destino || i >= nombres.length) return Promise.resolve();
      return fetch('templates/' + nombres[i] + '/cabecera.svg' + sufijoVersion())
        .then(function (r) {
          if (!r.ok) throw new Error('http ' + r.status);
          return r.text();
        })
        .then(function (texto) {
          var limpio = svgSeguro(texto);
          if (!limpio) throw new Error('svg');
          destino.innerHTML = limpio;
        })
        .catch(function () { return intento(i + 1); });
    };
    return intento(0).catch(function () {});
  }

  function cargarCssPlantilla(nombre, id) {
    return new Promise(function (resolver) {
      var enlace = document.getElementById(id || 'css-plantilla');
      if (!enlace) {
        var previo = document.getElementById('css-plantilla');
        enlace = el('link', { rel: 'stylesheet', id: id });
        if (previo) previo.parentNode.insertBefore(enlace, previo.nextSibling);
        else document.head.appendChild(enlace);
      }
      var fin = function () { resolver(); };
      enlace.addEventListener('load', fin);
      enlace.addEventListener('error', fin);
      setTimeout(fin, 1500);
      enlace.setAttribute('href', 'templates/' + nombre + '/template.css' + sufijoVersion());
    });
  }

  function obtenerConfig() {
    if (!/[?&]vista_previa=1(&|$)/.test(window.location.search) || window.parent === window) return pedirJson(CONFIG_URL);
    return new Promise(function (resolver) {
      window.addEventListener('message', function recibir(ev) {
        if (ev.source !== window.parent || !ev.data || ev.data.tipo !== 'automatik-vista-previa' || typeof ev.data.config !== 'object') return;
        window.removeEventListener('message', recibir);
        resolver(Object.assign({}, ev.data.config, { demo: true, exec_url: '', secret: '', disponibilidad_url: '' }));
      });
      window.parent.postMessage({ tipo: 'automatik-vista-previa-lista' }, '*');
    });
  }

  function iniciar() {
    obtenerConfig()
      .then(function (c) {
        config = c || {};
        var nombre = NOMBRE_PLANTILLA.test(config.template || '') ? config.template : 'generico';
        aplicarBranding(config.branding);
        aplicarTema(config.theme);
        return pedirJson('templates/' + nombre + '/template.json' + sufijoVersion())
          .catch(function () {
            nombre = 'generico';
            return pedirJson('templates/generico/template.json' + sufijoVersion());
          })
          .then(function (propia) {
            var propias = propia.cabecera ? [nombre] : [];
            if (!propia.base || !NOMBRE_PLANTILLA.test(propia.base)) return [propia, nombre, null, propias];
            return pedirJson('templates/' + propia.base + '/template.json' + sufijoVersion()).then(function (base) { return [fusionarPlantilla(base, propia), nombre, propia.base, base.cabecera ? propias.concat(propia.base) : propias]; });
          });
      })
      .then(function (r) {
        plantilla = r[0];
        aplicarTextos(config.texts);
        renderizar();
        cargarCabecera(r[3]);
        if (!r[2]) return cargarCssPlantilla(r[1]);
        return Promise.all([cargarCssPlantilla(r[2]), cargarCssPlantilla(r[1], 'css-sector')]);
      })
      .catch(function () { mostrarErrorGlobal(MENSAJES.sinConfig); })
      .then(function () {
        document.documentElement.setAttribute('data-listo', '');
        if (!(config && config.branding && /^#[0-9a-fA-F]{3,8}$/.test(config.branding.color_fondo || ''))) document.querySelector('meta[name="theme-color"]').setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--c-cielo').trim() || '#F1E7DC');
      });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
