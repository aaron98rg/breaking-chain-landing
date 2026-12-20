(function () {
  'use strict';

  var CONFIG_URL = 'config.json';
  var MENSAJES = {
    ok: '¡Enviado! Gracias.',
    duplicado: 'Ya habíamos recibido este envío.',
    invalido: 'Revisa los campos marcados.',
    red: 'No se pudo enviar. Inténtalo de nuevo.',
    sinConfig: 'La página no está configurada todavía.'
  };

  var config = null;
  var PREFIJO = /[?&]test=1(&|$)/.test(window.location.search) ? 'test-' : '';
  var ids = { reservas: nuevoId(), resenas: nuevoId() };

  function nuevoId() {
    var base;
    if (window.crypto && typeof window.crypto.randomUUID === 'function') base = window.crypto.randomUUID();
    else base = 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
    return PREFIJO + base;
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

  function esMarcador(valor) {
    return !valor || /^(REEMPLAZAR|CHANGE_ME|TU_|<)/i.test(String(valor));
  }

  function cargarConfig() {
    return fetch(CONFIG_URL, { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : {}; })
      .catch(function () { return {}; })
      .then(function (c) {
        config = c || {};
        if (config.nombre) {
          document.getElementById('negocio').textContent = config.nombre;
          document.title = config.nombre;
        }
      });
  }

  function endpoint() {
    var base = config && config.exec_url;
    if (esMarcador(base)) return '';
    var url = new URL(base, window.location.href);
    if (!url.searchParams.get('secret') && !esMarcador(config.secret)) url.searchParams.set('secret', config.secret);
    if (esMarcador(url.searchParams.get('secret'))) return '';
    return url.toString();
  }

  function campo(label, tipo, valor) {
    return { key: 'question_' + label.toLowerCase(), label: label, type: tipo, value: valor };
  }

  function formId(tipo) {
    return (config && config.form_ids && config.form_ids[tipo]) || '';
  }

  function construirPayload(tipo, valores) {
    var ahora = new Date().toISOString();
    var id = ids[tipo];
    var fields;
    if (tipo === 'reservas') {
      fields = [
        campo('Nombre', 'INPUT_TEXT', valores.Nombre),
        campo('Email', 'INPUT_EMAIL', valores.Email),
        campo('Telefono', 'INPUT_PHONE_NUMBER', valores.Telefono),
        campo('Fecha', 'INPUT_DATE', valores.Fecha),
        campo('Hora', 'INPUT_TIME', valores.Hora),
        campo('Personas', 'INPUT_NUMBER', Number(valores.Personas))
      ];
    } else {
      fields = [
        campo('Nombre', 'INPUT_TEXT', valores.Nombre),
        campo('Email', 'INPUT_EMAIL', valores.Email),
        campo('Valoracion', 'RATING', Number(valores.Valoracion)),
        campo('Comentario', 'TEXTAREA', valores.Comentario || ''),
        campo('Mensaje privado', 'CHECKBOX', valores.Privado === 'Si')
      ];
    }
    return {
      eventId: nuevoId(),
      eventType: 'FORM_RESPONSE',
      createdAt: ahora,
      data: {
        responseId: id,
        submissionId: id,
        respondentId: id,
        formId: formId(tipo),
        formName: tipo === 'reservas' ? 'Reservas' : 'Reseñas',
        createdAt: ahora,
        fields: fields
      }
    };
  }

  function leerValores(form) {
    var valores = {};
    Array.prototype.forEach.call(form.elements, function (el) {
      if (!el.name) return;
      if (el.type === 'radio' || el.type === 'checkbox') {
        if (el.checked) valores[el.name] = el.value;
        return;
      }
      valores[el.name] = String(el.value || '').trim();
    });
    return valores;
  }

  function validar(form, tipo, valores) {
    var invalidos = [];
    Array.prototype.forEach.call(form.elements, function (el) {
      if (!el.name || el.type === 'submit' || el.type === 'radio' || el.type === 'checkbox') return;
      var vacio = el.required && !valores[el.name];
      var malo = valores[el.name] && typeof el.checkValidity === 'function' && !el.checkValidity();
      var invalido = vacio || malo;
      el.setAttribute('aria-invalid', invalido ? 'true' : 'false');
      errorCampo(form, el, vacio ? 'Campo obligatorio' : malo ? 'Formato no válido' : '');
      if (invalido) invalidos.push(el);
    });
    if (tipo === 'resenas') {
      var v = Number(valores.Valoracion);
      var estrellas = form.querySelector('.estrellas');
      var sinValor = !(v >= 1 && v <= 5);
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

  function iniciar() {
    var hoy = new Date();
    var iso = hoy.getFullYear() + '-' + String(hoy.getMonth() + 1).padStart(2, '0') + '-' + String(hoy.getDate()).padStart(2, '0');
    var fecha = document.querySelector('#form-reservas [name="Fecha"]');
    if (fecha) fecha.min = iso;

    Array.prototype.forEach.call(document.querySelectorAll('.pestana'), function (t) {
      t.addEventListener('click', function () { activarPestana(t.dataset.panel); });
    });
    Array.prototype.forEach.call(document.querySelectorAll('form'), function (f) {
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        enviar(f);
      });
    });
    var hash = window.location.hash.replace('#', '');
    if (hash === 'resenas' || hash === 'reservas') activarPestana(hash);
    cargarConfig();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
