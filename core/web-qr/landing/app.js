(function () {
  'use strict';

  var CONFIG_URL = 'config.json';
  var PLANTILLAS = ['restaurante', 'peluqueria', 'generico'];
  var MENSAJES = {
    ok: '¡Enviado! Gracias.',
    duplicado: 'Ya habíamos recibido este envío.',
    invalido: 'Revisa los campos marcados.',
    red: 'No se pudo enviar. Inténtalo de nuevo.',
    sinConfig: 'La página no está configurada todavía.'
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
    color_fondo: '--nude',
    color_primario: '--mocha',
    color_acento: '--rose',
    color_tinta: '--tinta',
    color_papel: '--papel'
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
    var fuentes = { fuente_titulo: '--fuente-titulo', fuente_texto: '--fuente-texto' };
    Object.keys(fuentes).forEach(function (k) {
      var v = branding && branding[k];
      if (typeof v === 'string' && /^[A-Za-z0-9 ,'-]{1,80}$/.test(v)) raiz.style.setProperty(fuentes[k], v);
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

  function crearControl(campo, tipoForm) {
    var etiqueta;
    var t = campo.type;
    if (t === 'rating') {
      var grupo = el('fieldset', { clase: 'valoracion' }, [el('legend', { texto: campo.label })]);
      var estrellas = el('div', { clase: 'estrellas' });
      [5, 4, 3, 2, 1].forEach(function (n) {
        var id = tipoForm + '-v' + n;
        estrellas.appendChild(el('input', { type: 'radio', id: id, name: campo.name, value: n, required: campo.required === true }));
        estrellas.appendChild(el('label', { for: id, title: n, texto: '★' }));
      });
      grupo.appendChild(estrellas);
      return grupo;
    }
    if (t === 'checkbox') {
      return el('label', { clase: 'casilla' }, [el('input', { type: 'checkbox', name: campo.name, value: 'Si' }), el('span', { texto: campo.label })]);
    }
    var control;
    if (t === 'textarea') {
      control = el('textarea', { name: campo.name, rows: campo.rows || 3, maxlength: campo.maxlength });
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
        inputmode: t === 'email' ? 'email' : t === 'tel' ? 'tel' : t === 'number' ? 'numeric' : null,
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
    return el('label', { texto: campo.label }, [control]);
  }

  function crearFormulario(tipo, def) {
    var form = el('form', { id: 'form-' + tipo, 'data-tipo': tipo, novalidate: true });
    form.appendChild(el('div', { clase: 'trampa', 'aria-hidden': 'true' }, [
      el('label', { texto: 'No rellenar' }, [el('input', { type: 'text', name: 'Web', tabindex: '-1', autocomplete: 'off' })])
    ]));
    var fila = null;
    var filaGrupo = '';
    def.campos.forEach(function (campo) {
      var nodo = crearControl(campo, tipo);
      if (!nodo) return;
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
    Array.prototype.forEach.call(document.querySelectorAll('.pestana'), function (t) {
      var activa = t.dataset.panel === nombre;
      t.classList.toggle('activa', activa);
      t.setAttribute('aria-selected', activa ? 'true' : 'false');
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
    if (config.nombre) {
      document.title = config.nombre;
      var og = document.querySelector('meta[property="og:title"]');
      if (og) og.setAttribute('content', config.nombre);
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
    });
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

  function validar(form, tipo, valores) {
    var invalidos = [];
    Array.prototype.forEach.call(form.elements, function (e) {
      if (!e.name || e.type === 'submit' || e.type === 'radio' || e.type === 'checkbox' || e.name === 'Web') return;
      var vacio = e.required && !valores[e.name];
      var malo = valores[e.name] && typeof e.checkValidity === 'function' && !e.checkValidity();
      var invalido = vacio || malo;
      e.setAttribute('aria-invalid', invalido ? 'true' : 'false');
      errorCampo(form, e, vacio ? 'Campo obligatorio' : malo ? 'Formato no válido' : '');
      if (invalido) invalidos.push(e);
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
  }

  function enviar(form) {
    var tipo = form.dataset.tipo;
    var boton = form.querySelector('button[type="submit"]');
    var valores = leerValores(form);
    if (valores.Web) {
      estado(form, MENSAJES.ok, 'ok');
      form.reset();
      return;
    }
    var invalidos = validar(form, tipo, valores);
    if (invalidos.length) {
      estado(form, MENSAJES.invalido, 'error');
      if (invalidos[0] && invalidos[0].focus) invalidos[0].focus();
      return;
    }
    var url = endpoint();
    if (!url) {
      estado(form, MENSAJES.sinConfig, 'error');
      return;
    }
    boton.disabled = true;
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
        ids[tipo] = nuevoId();
      })
      .catch(function () { estado(form, MENSAJES.red, 'error'); })
      .then(function () { boton.disabled = false; });
  }

  function iniciar() {
    pedirJson(CONFIG_URL)
      .then(function (c) {
        config = c || {};
        var nombre = PLANTILLAS.indexOf(config.template) !== -1 ? config.template : 'generico';
        config.template = nombre;
        aplicarBranding(config.branding);
        return Promise.all([pedirJson('templates/' + nombre + '/template.json'), nombre]);
      })
      .then(function (r) {
        plantilla = r[0];
        document.getElementById('css-plantilla').setAttribute('href', 'templates/' + r[1] + '/template.css');
        renderizar();
      })
      .catch(function () { mostrarErrorGlobal(MENSAJES.sinConfig); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
