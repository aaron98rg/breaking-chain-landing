(function () {
  'use strict';

  var DIAS = ['', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
  var MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var meses = {};

  function dos(n) { return (n < 10 ? '0' : '') + n; }
  function isoDe(f) { return f.getFullYear() + '-' + dos(f.getMonth() + 1) + '-' + dos(f.getDate()); }
  function semana(f) { return f.getDay() || 7; }
  function minutos(h) {
    var p = String(h || '').split(':');
    return Number(p[0]) * 60 + Number(p[1] || 0);
  }
  function hhmm(m) { return dos(Math.floor(m / 60)) + ':' + dos(m % 60); }
  function fechaDe(iso) {
    var p = iso.split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }

  function normalizar(d) {
    var lab = d.laborables || d.dias_laborables;
    return {
      laborables: Array.isArray(lab) ? lab : [1, 2, 3, 4, 5, 6, 7],
      franjas: d.franjas && typeof d.franjas === 'object' ? d.franjas : {},
      cerrados: Array.isArray(d.cerrados) ? d.cerrados : [],
      completas: d.completas && typeof d.completas === 'object' ? d.completas : {},
      duracion: Number(d.duracion || d.duracion_cita_min) || 0
    };
  }

  function horas(cal, iso, ahora, paso) {
    if (!cal) return null;
    var c = normalizar(cal);
    var franjas = c.franjas[String(semana(fechaDe(iso)))];
    if (!Array.isArray(franjas) || !franjas.length) return null;
    var llenas = c.completas[iso] || [];
    var minimo = ahora && isoDe(ahora) === iso ? ahora.getHours() * 60 + ahora.getMinutes() : -1;
    var salida = [];
    franjas.forEach(function (fr) {
      var fin = minutos(fr[1]);
      for (var m = minutos(fr[0]); m + paso <= fin; m += paso) {
        var h = hhmm(m);
        if (m > minimo && llenas.indexOf(h) === -1) salida.push(h);
      }
    });
    return salida;
  }

  function dias(cal, hoy, n) {
    var c = cal ? normalizar(cal) : null;
    var total = n || 14;
    var salida = [];
    for (var i = 0; i < total; i++) {
      var f = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + i);
      var iso = isoDe(f);
      var disponible = true;
      if (c) {
        disponible = c.cerrados.indexOf(iso) === -1 && c.laborables.indexOf(semana(f)) !== -1;
        if (disponible && i === 0) {
          var hs = horas(c, iso, hoy, c.duracion || 30);
          if (hs && !hs.length) disponible = false;
        }
      }
      salida.push({ iso: iso, dia: DIAS[semana(f)], num: f.getDate(), mes: MESES[f.getMonth()], disponible: disponible });
    }
    return salida;
  }

  function cargar(url, iso) {
    var mes = String(iso || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(mes) || !/^https:\/\//.test(url || '')) return Promise.resolve(null);
    var clave = url + '|' + mes;
    if (meses[clave]) return Promise.resolve(meses[clave]);
    return fetch(url + '&mes=' + mes, { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('http');
        return r.json();
      })
      .then(function (d) {
        if (!d || !d.ok) return null;
        meses[clave] = normalizar(d);
        return meses[clave];
      })
      .catch(function () { return null; });
  }

  function limpiar() { meses = {}; }

  function comprobar(d, valores) {
    if (!d || !valores.Fecha) return '';
    var c = normalizar(d);
    var dia = semana(fechaDe(valores.Fecha));
    if (c.cerrados.indexOf(valores.Fecha) !== -1 || c.laborables.indexOf(dia) === -1) return 'cerrado';
    if (!valores.Hora) return '';
    var franjas = c.franjas[String(dia)];
    var inicio = minutos(valores.Hora);
    var fin = inicio + (Number(valores.duracion) || c.duracion);
    if (Array.isArray(franjas) && franjas.length && !franjas.some(function (f) { return inicio >= minutos(f[0]) && fin <= minutos(f[1]); })) return 'fueraHorario';
    if ((c.completas[valores.Fecha] || []).indexOf(valores.Hora) !== -1) return 'completa';
    return '';
  }

  window.AutomatikAgenda = { isoDe: isoDe, dias: dias, horas: horas, cargar: cargar, limpiar: limpiar, comprobar: comprobar };
})();
