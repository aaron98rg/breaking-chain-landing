(function () {
  'use strict';

  var MENSAJES = {
    ok: 'Te escribimos en menos de 24 horas laborables.',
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
  var ESPERA_ENVIO = 15000;
  var ESPERA_DEMO = 8000;
  var PREFIJO = /[?&]test=1(&|$)/.test(window.location.search) ? 'test-' : '';
  var config = null;
  var mascotas = { hero: null, form: null };
  var responseId = nuevoId();
  var M = window.AutomatikMovimiento || null;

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

  function caja(control) {
    return control.closest('[data-campo]');
  }

  function grupoPlan() {
    return document.getElementById('pildoras-plan');
  }

  function pildoras() {
    return Array.prototype.slice.call(grupoPlan().querySelectorAll('[role="radio"]'));
  }

  function errorCampo(control, texto) {
    var id = 'err-' + control.name;
    var nodo = document.getElementById(id);
    var c = caja(control);
    var descrito = control.name === 'Plan' ? grupoPlan() : control;
    var lleno = control.type === 'checkbox' ? control.checked : String(control.value || '').trim();
    control.setAttribute('aria-invalid', texto ? 'true' : 'false');
    if (descrito !== control) descrito.setAttribute('aria-invalid', texto ? 'true' : 'false');
    if (texto) c.setAttribute('data-estado', 'error');
    else if (lleno) c.setAttribute('data-estado', 'ok');
    else c.removeAttribute('data-estado');
    if (!texto) {
      if (nodo) nodo.remove();
      descrito.removeAttribute('aria-describedby');
      if (control.form && control.form.querySelector('.estado').textContent === MENSAJES.invalido && !control.form.querySelector('[aria-invalid="true"]')) estado(control.form, '', '');
      return;
    }
    if (!nodo) {
      nodo = document.createElement('span');
      nodo.id = id;
      nodo.className = 'error-campo';
      c.appendChild(nodo);
    }
    nodo.textContent = texto;
    descrito.setAttribute('aria-describedby', id);
  }

  function mensajeCampo(control) {
    if (control.type === 'checkbox') return control.required && !control.checked ? 'Debes aceptar la política de privacidad' : '';
    if (control.name === 'Plan') return control.value ? '' : 'Elige un plan';
    var valor = String(control.value || '').trim();
    return control.required && !valor ? 'Campo obligatorio' : valor && !control.checkValidity() ? 'Formato no válido' : '';
  }

  function validarCampo(control) {
    var texto = mensajeCampo(control);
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
    Array.prototype.forEach.call(form.querySelectorAll('[aria-invalid]'), function (c) { if (c.name) errorCampo(c, ''); c.removeAttribute('aria-invalid'); });
    Array.prototype.forEach.call(form.querySelectorAll('[data-estado]'), function (c) { c.removeAttribute('data-estado'); });
    sincronizarPlan(form);
  }

  function controles(form) {
    return CAMPOS.map(function (c) { return form.elements[c[0]]; }).concat(form.elements.Privacidad);
  }

  function enfocar(control) {
    if (control.name !== 'Plan') return control.focus();
    var l = pildoras();
    var marcada = l.filter(function (b) { return b.getAttribute('aria-checked') === 'true'; })[0];
    (marcada || l[0]).focus();
  }

  function sacudir() {
    var cuerpo = document.getElementById('form-cuerpo');
    cuerpo.classList.remove('sacude');
    void cuerpo.offsetWidth;
    cuerpo.classList.add('sacude');
    setTimeout(function () { cuerpo.classList.remove('sacude'); }, 400 * (M ? M.factor() : 1));
  }

  function cambiarVista(form, sale, entra) {
    function cambio() {
      sale.hidden = true;
      entra.hidden = false;
    }
    if (!M) {
      cambio();
      return Promise.resolve();
    }
    return M.crossfade(sale, entra, function () { M.altura(form, cambio); });
  }

  function mostrarTicket(form, id, plan, texto) {
    var t = document.getElementById('ticket-contacto');
    t.querySelector('.ticket-resumen').textContent = texto;
    t.querySelector('.ticket-ref').textContent = id.replace(/^test-/, '').slice(0, 6).toUpperCase();
    t.querySelector('.ticket-plan').textContent = plan || 'Sin elegir';
    estado(form, '', '');
    limpiar(form);
    cambiarVista(form, document.getElementById('form-cuerpo'), t).then(function () { t.focus({ preventScroll: true }); });
  }

  function volverAlFormulario(form) {
    var t = document.getElementById('ticket-contacto');
    if (t.hidden) return;
    cambiarVista(form, t, document.getElementById('form-cuerpo')).then(function () { form.elements.Nombre.focus({ preventScroll: true }); });
  }

  function ocupado(boton, si) {
    boton.disabled = si;
    if (si) boton.setAttribute('aria-busy', 'true');
    else boton.removeAttribute('aria-busy');
  }

  function enviar(form) {
    var boton = form.querySelector('button[type="submit"]');
    if (boton.disabled) return;
    if (form.elements.Web.value) {
      mostrarTicket(form, responseId, form.elements.Plan.value, MENSAJES.ok);
      return;
    }
    var invalidos = controles(form).filter(function (c) { return !validarCampo(c); });
    if (invalidos.length) {
      estado(form, MENSAJES.invalido, 'error');
      reaccion('error', 'Falta algún dato.');
      sacudir();
      enfocar(invalidos[0]);
      return;
    }
    var url = endpoint();
    if (!url) {
      estado(form, MENSAJES.sinConfig, 'error');
      reaccion('error');
      return;
    }
    var valores = {};
    CAMPOS.forEach(function (c) { valores[c[0]] = String(form.elements[c[0]].value || '').trim(); });
    ocupado(boton, true);
    estado(form, 'Enviando…', '');
    var corte = typeof AbortController === 'function' ? new AbortController() : null;
    var limite = setTimeout(function () { if (corte) corte.abort(); }, ESPERA_ENVIO);
    fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(construirPayload(valores)), signal: corte ? corte.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (res) {
        if (!res || !res.ok || res.ignorado) throw new Error('rechazado');
        var id = responseId;
        responseId = nuevoId();
        mostrarTicket(form, id, valores.Plan, res.duplicado ? MENSAJES.duplicado : MENSAJES.ok);
        reaccion('ok', 'Recibido.');
      })
      .catch(function () {
        estado(form, MENSAJES.red, 'error');
        reaccion('error');
        sacudir();
      })
      .then(function () {
        clearTimeout(limite);
        ocupado(boton, false);
      });
  }

  function sincronizarPlan(form) {
    var valor = form.elements.Plan.value;
    pildoras().forEach(function (b, i) {
      var si = b.getAttribute('data-valor') === valor;
      b.setAttribute('aria-checked', si ? 'true' : 'false');
      b.tabIndex = si || (!valor && i === 0) ? 0 : -1;
    });
  }

  function elegirPlan(form, nombre) {
    var buscado = String(nombre || '').trim().toLowerCase();
    var opcion = Array.prototype.filter.call(form.elements.Plan.options, function (o) { return o.value && o.value.toLowerCase() === buscado; })[0];
    if (!opcion) return;
    form.elements.Plan.value = opcion.value;
    sincronizarPlan(form);
    errorCampo(form.elements.Plan, '');
  }

  function crearPildoras(form) {
    var grupo = grupoPlan();
    Array.prototype.forEach.call(form.elements.Plan.options, function (o) {
      if (!o.value) return;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'pildora';
      b.setAttribute('role', 'radio');
      b.setAttribute('data-valor', o.value);
      b.textContent = o.value;
      grupo.appendChild(b);
    });
    grupo.addEventListener('click', function (ev) {
      var b = ev.target.closest('[role="radio"]');
      if (b) elegirPlan(form, b.getAttribute('data-valor'));
    });
    grupo.addEventListener('keydown', function (ev) {
      var l = pildoras();
      var i = l.indexOf(ev.target);
      var paso = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key];
      var destino = ev.key === 'Home' ? 0 : ev.key === 'End' ? l.length - 1 : paso ? (i + paso + l.length) % l.length : -1;
      if (i < 0 || destino < 0) return;
      ev.preventDefault();
      elegirPlan(form, l[destino].getAttribute('data-valor'));
      l[destino].focus();
    });
    form.elements.Plan.addEventListener('change', function () { sincronizarPlan(form); });
    sincronizarPlan(form);
    if (M) M.lupa(grupo, '.pildora');
  }

  function elegirPlantilla(selector) {
    var nombre = selector.value;
    var marco = document.getElementById('movil');
    var demo = document.getElementById('demo');
    var ruta = 'vista/?vista_previa=1&plantilla=' + nombre;
    if (!/^[a-z-]+$/.test(nombre) || demo.getAttribute('src') === ruta) return;
    marco.setAttribute('data-cargando', '');
    clearTimeout(elegirPlantilla.espera);
    elegirPlantilla.espera = setTimeout(function () { marco.removeAttribute('data-cargando'); }, ESPERA_DEMO);
    demo.title = 'Vista previa de la plantilla ' + selector.options[selector.selectedIndex].text;
    demo.setAttribute('src', ruta);
  }

  function responderVista(ev) {
    var demo = document.getElementById('demo');
    var nombre = document.getElementById('plantilla').value;
    if (!demo || ev.source !== demo.contentWindow || ev.origin !== window.location.origin || !ev.data || ev.data.tipo !== 'automatik-vista-previa-lista' || !/^[a-z-]+$/.test(nombre)) return;
    demo.contentWindow.postMessage({ tipo: 'automatik-vista-previa', config: { nombre: 'Tu negocio', template: nombre } }, window.location.origin);
  }

  function reaccion(tipo, texto) {
    var m = mascotas.form;
    if (!m) return;
    if (tipo === 'ok') m.celebrar(texto);
    else m.lamentar(texto);
  }

  function crearMascotas() {
    if (!window.Linky) return;
    mascotas.hero = window.Linky.crear(document.getElementById('linky-hero'), {
      interactivo: true,
      bocadillo: document.getElementById('bocadillo-hero'),
      frases: ['Soy Linky. Conecto tu QR con tu agenda.', 'Cada reserva entra sola en tu hoja.', 'Las opiniones privadas te llegan solo a ti.', 'Sin apps: tu cliente solo escanea.', 'Prueba una plantilla más abajo.']
    });
    mascotas.form = window.Linky.crear(document.getElementById('linky-form'), { bocadillo: document.getElementById('bocadillo-form') });
    if (mascotas.hero) setTimeout(function () { mascotas.hero.decir('Hola, soy Linky.', 3200); }, 900);
    var form = document.getElementById('form-contacto');
    form.addEventListener('focusin', function (ev) {
      if (!mascotas.form || !ev.target.getBoundingClientRect) return;
      var r = ev.target.getBoundingClientRect();
      mascotas.form.mirar(r.left + r.width * 0.3, r.top + r.height / 2);
    });
    form.addEventListener('input', function () { if (mascotas.form) mascotas.form.quitar('triste'); });
  }

  function iniciarMovimiento() {
    var finos = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
    if (finos) {
      Array.prototype.forEach.call(document.querySelectorAll('.plan'), function (n) {
        n.addEventListener('pointermove', function (ev) {
          var r = n.getBoundingClientRect();
          n.style.setProperty('--px', (ev.clientX - r.left).toFixed(0) + 'px');
          n.style.setProperty('--py', (ev.clientY - r.top).toFixed(0) + 'px');
        });
      });
      Array.prototype.forEach.call(document.querySelectorAll('.boton.primario:not(.enviar)'), function (b) {
        b.addEventListener('pointermove', function (ev) {
          var r = b.getBoundingClientRect();
          b.style.setProperty('--mx', ((ev.clientX - r.left - r.width / 2) * 0.18).toFixed(1) + 'px');
          b.style.setProperty('--my', ((ev.clientY - r.top - r.height / 2) * 0.3).toFixed(1) + 'px');
        });
        b.addEventListener('pointerleave', function () {
          b.style.removeProperty('--mx');
          b.style.removeProperty('--my');
        });
      });
    }
  }

  function animar() {
    var quieto = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var nodos = Array.prototype.slice.call(document.querySelectorAll('.revela, .escena, .titular, .flujo'));
    nodos.forEach(function (n) {
      var hermanos = Array.prototype.slice.call(n.parentElement.children).filter(function (h) { return h.classList.contains('revela'); });
      n.style.setProperty('--i', String(Math.max(0, hermanos.indexOf(n))));
    });
    if (quieto || !('IntersectionObserver' in window)) {
      nodos.forEach(function (n) { n.classList.add('visible'); });
      return;
    }
    function observador(umbral) {
      var io = new IntersectionObserver(function (entradas) {
        entradas.forEach(function (e) {
          if (!e.isIntersecting) return;
          e.target.classList.add('visible');
          Array.prototype.forEach.call(e.target.querySelectorAll(':scope > .recorte'), function (h) { h.classList.add('visible'); });
          io.unobserve(e.target);
        });
      }, { threshold: umbral, rootMargin: '0px 0px -8% 0px' });
      return io;
    }
    var general = observador(0.15);
    var recortes = observador(0.05);
    nodos.forEach(function (n) {
      if (n.classList.contains('recorte')) recortes.observe(n.parentElement);
      else general.observe(n);
    });
    iniciarMovimiento();
  }

  var FEED = [
    ['Nueva reserva', 'Mesa para 4', 'Sáb · 21:00', 'Guardada en Reservas'],
    ['Opinión privada', 'Sugerencia', 'Hace 1 min', 'Solo la ves tú'],
    ['Cupón generado', 'BC-7F2K', 'Próxima visita', 'Enviado por email'],
    ['Cita confirmada', 'Corte y color', 'Mar · 10:30', 'Aviso enviado'],
    ['Vídeo listo', 'Reel 9:16', '0:24', 'Pendiente de aprobación']
  ];

  function tarjetaFeed(d) {
    var t = document.createElement('div');
    t.className = 'aviso-demo';
    t.innerHTML = '<p class="mono-label"></p><p class="aviso-linea"><strong></strong><span></span></p><p class="aviso-pie"></p>';
    t.querySelector('.mono-label').textContent = d[0];
    t.querySelector('strong').textContent = d[1];
    t.querySelector('.aviso-linea span').textContent = d[2];
    t.querySelector('.aviso-pie').textContent = d[3];
    return t;
  }

  function iniciarFeed() {
    var feed = document.getElementById('feed');
    if (!feed || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    var i = 1;
    setInterval(function () {
      if (document.visibilityState !== 'visible') return;
      var nueva = tarjetaFeed(FEED[i++ % FEED.length]);
      nueva.setAttribute('data-n', '-1');
      feed.appendChild(nueva);
      nueva.getBoundingClientRect();
      Array.prototype.forEach.call(feed.children, function (t) {
        var n = Number(t.getAttribute('data-n')) + 1;
        t.setAttribute('data-n', String(n));
        if (n > 2) setTimeout(function () { t.remove(); }, 600);
      });
    }, 2800);
  }

  function iniciar() {
    crearMascotas();
    iniciarFeed();
    animar();
    var form = document.getElementById('form-contacto');
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      enviar(form);
    });
    crearPildoras(form);
    controles(form).forEach(function (control) {
      if (control.name === 'Plan') return;
      control.addEventListener('blur', function () { if (control.value && control.type !== 'checkbox') validarCampo(control); });
      control.addEventListener(control.type === 'checkbox' ? 'change' : 'input', function () {
        if (control.getAttribute('aria-invalid') === 'true' || !mensajeCampo(control)) validarCampo(control);
        else caja(control).removeAttribute('data-estado');
      });
    });
    var ticket = document.getElementById('ticket-contacto');
    ticket.querySelector('.ticket-otra').addEventListener('click', function () { volverAlFormulario(form); });
    ticket.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') volverAlFormulario(form); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-plan]'), function (a) {
      a.addEventListener('click', function () {
        volverAlFormulario(form);
        elegirPlan(form, a.dataset.plan);
        setTimeout(function () { form.elements.Nombre.focus({ preventScroll: true }); }, 0);
      });
    });
    var planUrl = new URLSearchParams(window.location.search).get('plan');
    if (planUrl) {
      elegirPlan(form, planUrl);
      form.elements.Nombre.focus();
    }
    var selector = document.getElementById('plantilla');
    selector.addEventListener('change', function () { elegirPlantilla(selector); });
    window.addEventListener('message', responderVista);
    document.getElementById('demo').addEventListener('load', function () { document.getElementById('movil').removeAttribute('data-cargando'); });
    fetch('config.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('http'); return r.json(); })
      .then(function (c) { config = c || {}; })
      .catch(function () { config = null; });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
