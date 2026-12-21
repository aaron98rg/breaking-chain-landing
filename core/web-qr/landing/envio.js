(function () {
  'use strict';

  var TIPOS = {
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

  function esMarcador(valor) {
    return !valor || /^(REEMPLAZAR|CHANGE_ME|TU_|<)/i.test(String(valor));
  }

  function nuevoId() {
    var prefijo = /[?&]test=1(&|$)/.test(window.location.search) ? 'test-' : '';
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return prefijo + window.crypto.randomUUID();
    return prefijo + 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function url(config) {
    var base = config && config.exec_url;
    if (esMarcador(base)) return '';
    var u = new URL(base, window.location.href);
    if (!u.searchParams.get('secret') && !esMarcador(config.secret)) u.searchParams.set('secret', config.secret);
    if (esMarcador(u.searchParams.get('secret'))) return '';
    return u.toString();
  }

  function opciones(config, campo) {
    var desdeConfig = campo.opciones_config && config.sector && config.sector[campo.opciones_config];
    if (Array.isArray(desdeConfig) && desdeConfig.length) return desdeConfig;
    return Array.isArray(campo.opciones) ? campo.opciones : [];
  }

  function payload(config, tipo, def, valores, id) {
    var ahora = new Date().toISOString();
    var fields = [];
    def.campos.forEach(function (campo) {
      if (campo.type === 'select' && !opciones(config, campo).length) return;
      var v = valores[campo.name];
      var valor;
      if (campo.type === 'checkbox') valor = v === 'Si';
      else if (campo.type === 'number' || campo.type === 'rating') valor = Number(v);
      else valor = v || '';
      if (valor === '' && !campo.required && campo.type !== 'textarea') return;
      var label = campo.payload_label || campo.name;
      fields.push({ key: 'question_' + label.toLowerCase().replace(/\s+/g, '_'), label: label, type: TIPOS[campo.type], value: valor });
    });
    return {
      eventId: nuevoId(),
      eventType: 'FORM_RESPONSE',
      createdAt: ahora,
      tenantId: config.tenant_id || '',
      template: config.tenant_template || config.template || '',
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

  function enviar(destino, cuerpo, ms) {
    var control = typeof AbortController === 'function' ? new AbortController() : null;
    var temporizador;
    var limite = new Promise(function (_, rechazar) {
      temporizador = setTimeout(function () {
        if (control) control.abort();
        rechazar(new Error('tiempo'));
      }, ms);
    });
    var peticion = fetch(destino, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(cuerpo),
      signal: control ? control.signal : undefined
    })
      .then(function (r) {
        if (!r.ok) throw new Error('http');
        return r.json();
      })
      .then(function (res) {
        if (res && res.error === 'no_disponible') throw new Error('completa');
        if (!res || res.ok !== true || res.ignorado) throw new Error('rechazado');
        return res;
      });
    return Promise.race([peticion, limite]).then(
      function (res) { clearTimeout(temporizador); return res; },
      function (err) { clearTimeout(temporizador); throw err; }
    );
  }

  window.AutomatikEnvio = { nuevoId: nuevoId, esMarcador: esMarcador, url: url, payload: payload, enviar: enviar };
})();
