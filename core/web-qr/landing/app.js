(function () {
  'use strict';

  var CONFIG_URL = 'config.json';
  var PLANTILLAS = ['restaurante', 'peluqueria', 'generico'];
  var MENSAJES = {
    ok: '¡Enviado! Gracias.',
    duplicado: 'Ya habíamos recibido este envío.',
    invalido: 'Revisa los campos marcados.',
    red: 'No se pudo enviar. Inténtalo de nuevo.',
    sinConfig: 'La página no está configurada todavía.',
    demo: 'Demo: en tu página, este envío llegaría a tu hoja y a tu email.'
  };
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

  function pedirJson(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json();
    });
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

  function errorCampo(form, ref, texto) {
    var id = 'err-' + form.dataset.tipo + '-' + (ref.name || 'valoracion');
    var span = document.getElementById(id);
    if (!texto) {
      if (span) span.remove();
      if (ref.removeAttribute) ref.removeAttribute('aria-describedby');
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
        estrellas.appendChild(el('label', { for: id, title: n + ' de 5', 'aria-label': n + ' de 5', texto: '★' }));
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
        value: campo.value
      });
    }
    if (campo.required === true) control.setAttribute('required', '');
    if (t === 'date' && campo.min_hoy) {
      var h = new Date();
      control.min = h.getFullYear() + '-' + String(h.getMonth() + 1).padStart(2, '0') + '-' + String(h.getDate()).padStart(2, '0');
    }
    control.addEventListener('blur', function () { validarCampo(control.form, control, true); });
    control.addEventListener('input', function () {
      if (control.getAttribute('aria-invalid') === 'true') validarCampo(control.form, control, false);
    });
    return envolver(campo, control, t === 'date' || t === 'time' || t === 'select' ? ' sin-marca' : '');
  }

  function crearFormulario(tipo, def) {
    var form = el('form', { id: 'form-' + tipo, 'data-tipo': tipo, novalidate: true });
    form.appendChild(el('div', { clase: 'trampa', 'aria-hidden': 'true' }, [
      el('label', { texto: 'No rellenar' }, [el('input', { type: 'text', name: 'Web', tabindex: '-1', autocomplete: 'off' })])
    ]));
    var fila = null;
    var filaGrupo = '';
    var indice = 0;
    def.campos.forEach(function (campo) {
      var nodo = crearControl(campo, tipo);
      if (!nodo) return;
      nodo.style.setProperty('--i', String(Math.min(indice++, 8)));
      if (campo.grupo) {
        if (!fila || filaGrupo !== campo.grupo) {
          fila = el('div', { clase: 'fila' });
          filaGrupo = campo.grupo;
          form.appendChild(fila);
        }
        fila.appendChild(nodo);
        return;
      }
      fila = null;
      filaGrupo = '';
      form.appendChild(nodo);
    });
    form.appendChild(el('button', { type: 'submit', clase: 'boton primario', texto: def.boton }));
    form.appendChild(el('p', { clase: 'estado', role: 'status', 'aria-live': 'polite' }));
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      enviar(form);
    });
    return form;
  }

  function activarPestana(nombre) {
    var previa = document.querySelector('.pestana.activa');
    if (previa && previa.dataset.panel !== nombre) document.getElementById('paneles').setAttribute('data-dir', nombre === 'resenas' ? 'der' : 'izq');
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
  }

  function renderizar() {
    document.getElementById('negocio').textContent = config.nombre || '';
    document.getElementById('lema').textContent = plantilla.lema || '';
    document.getElementById('insignia').textContent = plantilla.etiqueta || 'Reservas y reseñas';
    if (config.nombre) {
      document.title = config.nombre;
      var og = document.querySelector('meta[property="og:title"]');
      if (og) og.setAttribute('content', config.nombre);
    }
    if (/^(\.\.\/)?[a-z0-9-]+\/$/.test(config.comercial_url || '')) {
      document.querySelector('#firma a').setAttribute('href', config.comercial_url);
      document.getElementById('firma').hidden = false;
    }
    var pestanas = document.getElementById('pestanas');
    var paneles = document.getElementById('paneles');
    ['reservas', 'resenas'].forEach(function (tipo, i) {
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
    activarPestana('reservas');
    var hash = window.location.hash.replace('#', '');
    if (hash === 'resenas' || hash === 'reservas') activarPestana(hash);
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

  function validar(form, tipo, valores) {
    var invalidos = [];
    Array.prototype.forEach.call(form.elements, function (e) {
      if (!e.name || e.type === 'submit' || e.type === 'radio' || e.type === 'checkbox' || e.name === 'Web') return;
      if (!validarCampo(form, e, true)) invalidos.push(e);
    });
    var estrellas = form.querySelector('.estrellas');
    if (estrellas) {
      var requerida = form.querySelector('.estrellas input[required]');
      var v = Number(valores.Valoracion);
      var sinValor = !!requerida && !(v >= 1 && v <= 5);
      errorCampo(form, estrellas, sinValor ? 'Elige una valoración' : '');
      if (sinValor) invalidos.push(estrellas);
    }
    return invalidos;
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
      form.reset();
      limpiarEstados(form);
      return;
    }
    var invalidos = validar(form, tipo, valores);
    if (invalidos.length) {
      estado(form, MENSAJES.invalido, 'error');
      if (invalidos[0] && invalidos[0].focus) invalidos[0].focus();
      return;
    }
    if (config.demo === true) {
      estado(form, MENSAJES.demo, 'ok');
      form.reset();
      limpiarEstados(form);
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
        if (!res || !res.ok || res.ignorado) throw new Error('rechazado');
        estado(form, res.duplicado ? MENSAJES.duplicado : MENSAJES.ok, 'ok');
        form.reset();
        limpiarEstados(form);
        ids[tipo] = nuevoId();
      })
      .catch(function () { estado(form, MENSAJES.red, 'error'); })
      .then(function () {
        boton.disabled = false;
        boton.removeAttribute('aria-busy');
      });
  }

  function sufijoVersion() {
    return config && /^[a-f0-9]{6,16}$/.test(config.version || '') ? '?v=' + config.version : '';
  }

  function cargarCssPlantilla(nombre) {
    return new Promise(function (resolver) {
      var enlace = document.getElementById('css-plantilla');
      var fin = function () { resolver(); };
      enlace.addEventListener('load', fin);
      enlace.addEventListener('error', fin);
      setTimeout(fin, 1500);
      enlace.setAttribute('href', 'templates/' + nombre + '/template.css' + sufijoVersion());
    });
  }

  function iniciar() {
    pedirJson(CONFIG_URL)
      .then(function (c) {
        config = c || {};
        var nombre = PLANTILLAS.indexOf(config.template) !== -1 ? config.template : 'generico';
        config.template = nombre;
        aplicarBranding(config.branding);
        return Promise.all([pedirJson('templates/' + nombre + '/template.json' + sufijoVersion()), nombre]);
      })
      .then(function (r) {
        plantilla = r[0];
        renderizar();
        return cargarCssPlantilla(r[1]);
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
