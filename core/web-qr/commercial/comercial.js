(function () {
  'use strict';

  var MENSAJES = {
    ok: '¡Recibido! Te escribimos en menos de 24 horas laborables.',
    duplicado: 'Ya teníamos tu mensaje. Te escribimos pronto.',
    invalido: 'Revisa los campos marcados.',
    red: 'No se pudo enviar. Inténtalo de nuevo.',
    sinConfig: 'El formulario no está disponible ahora mismo. Escríbenos más tarde.'
  };
  var CAMPOS = [
    ['Nombre', 'INPUT_TEXT'],
    ['Email', 'INPUT_EMAIL'],
    ['Telefono', 'INPUT_PHONE_NUMBER'],
    ['Negocio', 'INPUT_TEXT'],
    ['Plan', 'DROPDOWN'],
    ['Mensaje', 'TEXTAREA']
  ];
  var NOMBRES = { restaurante: 'Restaurante', peluqueria: 'Peluquería', generico: 'Comercio' };
  var PREFIJO = /[?&]test=1(&|$)/.test(window.location.search) ? 'test-' : '';
  var config = null;
  var responseId = nuevoId();

  function nuevoId() {
    var base = window.crypto && typeof window.crypto.randomUUID === 'function'
      ? window.crypto.randomUUID()
      : 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
    return PREFIJO + base;
  }

  function endpoint() {
    if (!config || !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(config.exec_url || '') || !config.secret) return '';
    var url = new URL(config.exec_url);
    url.searchParams.set('secret', config.secret);
    return url.toString();
  }

  function construirPayload(valores) {
    var ahora = new Date().toISOString();
    var fields = [];
    CAMPOS.forEach(function (c) {
      var v = valores[c[0]] || '';
      if (!v && c[0] !== 'Mensaje') return;
      fields.push({ key: 'question_' + c[0].toLowerCase(), label: c[0], type: c[1], value: v });
    });
    return {
      eventId: nuevoId(),
      eventType: 'FORM_RESPONSE',
      createdAt: ahora,
      tenantId: config.tenant_id || 'automatik',
      template: 'comercial',
      data: {
        responseId: responseId,
        submissionId: responseId,
        respondentId: responseId,
        formId: config.form_id || '',
        formName: 'Contacto Automatik',
        createdAt: ahora,
        fields: fields
      }
    };
  }

  function errorCampo(control, texto) {
    var id = 'err-' + control.name;
    var nodo = document.getElementById(id);
    control.setAttribute('aria-invalid', texto ? 'true' : 'false');
    if (!texto) {
      if (nodo) nodo.remove();
      control.removeAttribute('aria-describedby');
      return;
    }
    if (!nodo) {
      nodo = document.createElement('span');
      nodo.id = id;
      nodo.className = 'error-campo';
      control.insertAdjacentElement('afterend', nodo);
    }
    nodo.textContent = texto;
    control.setAttribute('aria-describedby', id);
  }

  function validarCampo(control) {
    var valor = String(control.value || '').trim();
    var texto = control.required && !valor ? 'Campo obligatorio' : valor && !control.checkValidity() ? 'Formato no válido' : '';
    errorCampo(control, texto);
    return !texto;
  }

  function estado(form, texto, clase) {
    var p = form.querySelector('.estado');
    p.textContent = texto;
    p.className = 'estado' + (clase ? ' ' + clase : '');
  }

  function limpiar(form) {
    form.reset();
    Array.prototype.forEach.call(form.querySelectorAll('[aria-invalid]'), function (c) { errorCampo(c, ''); c.removeAttribute('aria-invalid'); });
  }

  function enviar(form) {
    var boton = form.querySelector('button[type="submit"]');
    if (form.elements.Web.value) {
      estado(form, MENSAJES.ok, 'ok');
      limpiar(form);
      return;
    }
    var invalidos = CAMPOS.map(function (c) { return form.elements[c[0]]; }).filter(function (c) { return !validarCampo(c); });
    if (invalidos.length) {
      estado(form, MENSAJES.invalido, 'error');
      invalidos[0].focus();
      return;
    }
    var url = endpoint();
    if (!url) {
      estado(form, MENSAJES.sinConfig, 'error');
      return;
    }
    var valores = {};
    CAMPOS.forEach(function (c) { valores[c[0]] = String(form.elements[c[0]].value || '').trim(); });
    boton.disabled = true;
    boton.setAttribute('aria-busy', 'true');
    estado(form, 'Enviando…', '');
    fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(construirPayload(valores)) })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (!res || !res.ok || res.ignorado) throw new Error('rechazado');
        estado(form, res.duplicado ? MENSAJES.duplicado : MENSAJES.ok, 'ok');
        limpiar(form);
        responseId = nuevoId();
      })
      .catch(function () { estado(form, MENSAJES.red, 'error'); })
      .then(function () {
        boton.disabled = false;
        boton.removeAttribute('aria-busy');
      });
  }

  function elegirPlantilla(boton, enfocar) {
    var nombre = boton.dataset.plantilla;
    var marco = document.getElementById('movil');
    var demo = document.getElementById('demo');
    Array.prototype.forEach.call(document.querySelectorAll('.selector [role="tab"]'), function (b) {
      var activo = b === boton;
      b.setAttribute('aria-selected', activo ? 'true' : 'false');
      b.setAttribute('tabindex', activo ? '0' : '-1');
    });
    if (enfocar) boton.focus();
    if (demo.getAttribute('src') === 'demo/' + nombre + '/') return;
    marco.setAttribute('data-cargando', '');
    demo.title = 'Vista previa de la plantilla ' + NOMBRES[nombre];
    demo.setAttribute('src', 'demo/' + nombre + '/');
  }

  function animar() {
    var quieto = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var nodos = Array.prototype.slice.call(document.querySelectorAll('.revela, .escena'));
    nodos.forEach(function (n) {
      var hermanos = Array.prototype.slice.call(n.parentElement.children).filter(function (h) { return h.classList.contains('revela'); });
      n.style.setProperty('--i', String(Math.max(0, hermanos.indexOf(n))));
    });
    if (quieto || !('IntersectionObserver' in window)) {
      nodos.forEach(function (n) { n.classList.add('visible'); });
      return;
    } else {
      var io = new IntersectionObserver(function (entradas) {
        entradas.forEach(function (e) {
          if (!e.isIntersecting) return;
          e.target.classList.add('visible');
          io.unobserve(e.target);
        });
      }, { threshold: 0.15, rootMargin: '0px 0px -8% 0px' });
      nodos.forEach(function (n) { io.observe(n); });
    }
    var linky = document.getElementById('linky');
    if (!linky) return;
    var parpadear = function () {
      linky.setAttribute('data-parpadeo', '');
      setTimeout(function () { linky.removeAttribute('data-parpadeo'); }, 160);
      setTimeout(parpadear, 2800 + Math.random() * 3200);
    };
    setTimeout(parpadear, 1800);
    var pupilas = linky.querySelector('.l-pupilas');
    var pendiente = false;
    window.addEventListener('pointermove', function (ev) {
      if (pendiente || ev.pointerType === 'touch') return;
      pendiente = true;
      window.requestAnimationFrame(function () {
        pendiente = false;
        var r = linky.getBoundingClientRect();
        var dx = (ev.clientX - (r.left + r.width / 2)) / window.innerWidth;
        var dy = (ev.clientY - (r.top + r.height / 2)) / window.innerHeight;
        pupilas.style.transform = 'translate(' + (Math.max(-1, Math.min(1, dx * 2)) * 5).toFixed(1) + 'px,' + (Math.max(-1, Math.min(1, dy * 2)) * 4).toFixed(1) + 'px)';
      });
    }, { passive: true });
    Array.prototype.forEach.call(document.querySelectorAll('.cta .boton, .barra .boton'), function (b) {
      b.addEventListener('pointerenter', function () { linky.setAttribute('data-contento', ''); });
      b.addEventListener('pointerleave', function () { linky.removeAttribute('data-contento'); });
    });
  }

  function iniciar() {
    animar();
    var form = document.getElementById('form-contacto');
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      enviar(form);
    });
    CAMPOS.forEach(function (c) {
      var control = form.elements[c[0]];
      control.addEventListener('blur', function () { if (control.value) validarCampo(control); });
      control.addEventListener('input', function () { if (control.getAttribute('aria-invalid') === 'true') validarCampo(control); });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-plan]'), function (a) {
      a.addEventListener('click', function () {
        form.elements.Plan.value = a.dataset.plan;
        errorCampo(form.elements.Plan, '');
      });
    });
    var pestanas = Array.prototype.slice.call(document.querySelectorAll('.selector [role="tab"]'));
    pestanas.forEach(function (b, i) {
      b.addEventListener('click', function () { elegirPlantilla(b, false); });
      b.addEventListener('keydown', function (ev) {
        if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
        ev.preventDefault();
        elegirPlantilla(pestanas[(i + (ev.key === 'ArrowRight' ? 1 : pestanas.length - 1)) % pestanas.length], true);
      });
    });
    document.getElementById('demo').addEventListener('load', function () { document.getElementById('movil').removeAttribute('data-cargando'); });
    fetch('config.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('http'); return r.json(); })
      .then(function (c) { config = c || {}; })
      .catch(function () { config = null; });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
