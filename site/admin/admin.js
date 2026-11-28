/* Panel de publicación (privado). Crea y edita reviews y notas hablando con /api/admin/*.
   El contenido se escribe en bloques (texto, sección, foto) que se pueden mover; por debajo se guarda como Markdown.
   Las fotos se reducen y se les quitan los datos EXIF en el propio navegador antes de subirlas. Sin dependencias. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var CLAVE = 'sv-admin-clave', BORRADOR = 'sv-admin-borrador';
  var MAX_FOTOS = 14;

  var clave = '';
  try { clave = sessionStorage.getItem(CLAVE) || ''; } catch (e) {}
  var existentes = [];           // entradas que ya hay en el repositorio
  var modo = 'nueva';            // 'nueva' | 'editar'
  var editando = null;           // { tipo, slug } al editar
  var fotos = {};                // nombre → { nombre, nueva, w, h, ext, base, anchos, miniatura, variantes }
  var portada = '';
  var bloques = [];              // { id, tipo: 'texto' | 'seccion' | 'foto', texto, nivel, nombre, pie }
  var siguienteId = 1;
  var traducciones = { en: false, zh: false };   // ¿el texto viene de la traducción automática?

  /* ───────── utilidades ───────── */
  function limpiarNombre(t) {
    return String(t).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }
  function hoy() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function tipo() { return document.querySelector('input[name="tipo"]:checked').value; }
  function decir(el, texto, error) { el.textContent = texto || ''; el.classList.toggle('error', !!error); }
  function el(nombre, clase, texto) { var e = document.createElement(nombre); if (clase) { e.className = clase; } if (texto) { e.textContent = texto; } return e; }
  function boton(texto, clase, accion, etiqueta) {
    var b = el('button', clase, texto);
    b.type = 'button';
    if (etiqueta) { b.setAttribute('aria-label', etiqueta); }
    b.addEventListener('click', accion);
    return b;
  }
  function mensajeError(j) {
    var m = {
      clave: 'La contraseña no es correcta.', config: 'El panel todavía no está configurado en el servidor (faltan variables).',
      origen: 'La petición no viene de esta web.', formato: 'No se ha podido leer lo enviado.', tamano: 'Las fotos pesan demasiado: sube menos fotos de una vez.',
      slug: 'No se ha podido crear una dirección válida para la entrada.', fecha: 'La fecha no es válida.', sin_es: 'Falta el texto en español.',
      campos: 'Faltan campos obligatorios (título, descripción, texto' + ((j && j.idioma) ? ' en ' + j.idioma : '') + ', marca u objetivo).',
      largo: 'El texto es demasiado largo.', foto: 'Alguna foto no es válida.', demasiadas_fotos: 'Demasiadas fotos de una vez: sube menos y vuelve a publicar.',
      existe: 'Ya existe una entrada con esa dirección. Cambia el título o edita la existente.', cover: 'Elige la foto de portada.',
      foto_citada: 'El texto cita una foto que no está subida' + ((j && j.detalle) ? ' (' + j.detalle + ')' : '') + '.',
      sin_traduccion: 'La traducción automática no está activada en el servidor.', traduccion: 'No se ha podido traducir. Inténtalo de nuevo.',
      noexiste: 'Esa entrada no existe.', servidor: 'Ha fallado el servidor' + ((j && j.detalle) ? ': ' + j.detalle : '.')
    };
    return m[j && j.error] || 'Algo ha fallado. Inténtalo de nuevo.';
  }
  function api(ruta, opciones) {
    opciones = opciones || {};
    var cab = { 'x-admin-password': clave };
    if (opciones.cuerpo) { cab['content-type'] = 'application/json'; }
    return fetch('/api/admin/' + ruta, { method: opciones.metodo || 'GET', headers: cab, body: opciones.cuerpo ? JSON.stringify(opciones.cuerpo) : undefined })
      .then(function (r) { return r.json().catch(function () { return { ok: false, error: 'servidor' }; }).then(function (j) { j._estado = r.status; return j; }); });
  }

  /* ───────── Markdown ⇄ bloques ───────── */
  function aMarkdown(lista) {
    var partes = [];
    lista.forEach(function (b) {
      if (b.tipo === 'texto') {
        if (b.texto.trim()) { partes.push(b.texto.replace(/\r/g, '').trim()); }
      } else if (b.tipo === 'seccion') {
        if (b.texto.trim()) { partes.push(new Array(b.nivel + 1).join('#') + ' ' + b.texto.replace(/\s+/g, ' ').trim()); }
      } else if (b.tipo === 'foto' && b.nombre) {
        var pie = (b.pie || '').replace(/[\r\n*]+/g, ' ').trim();
        var alt = (b.alt || pie || 'Foto').replace(/[\r\n\[\]]+/g, ' ').trim();
        partes.push('![' + alt + '](./' + b.nombre + ')' + (pie ? '\n*' + pie + '*' : ''));
      }
    });
    return partes.join('\n\n');
  }
  function aBloques(md) {
    var trozos = String(md || '').replace(/\r/g, '').split(/\n\s*\n/).map(function (t) { return t.trim(); }).filter(Boolean);
    var res = [], i, m;
    for (i = 0; i < trozos.length; i++) {
      var t = trozos[i];
      if ((m = /^(#{2,3})\s+(.+)$/.exec(t)) && t.indexOf('\n') === -1) {
        res.push({ id: siguienteId++, tipo: 'seccion', nivel: m[1].length, texto: m[2] });
      } else if ((m = /^!\[([^\]]*)\]\(\.\/([^)\s]+)\)(?:\n\*(.+)\*)?$/.exec(t))) {
        var pie = m[3] || '';
        var sig = trozos[i + 1];
        if (!pie && sig && /^\*[^*].*\*$/.test(sig) && sig.indexOf('\n') === -1) { pie = sig.slice(1, -1); i++; }
        res.push({ id: siguienteId++, tipo: 'foto', nombre: m[2], pie: pie, alt: m[1] === pie || m[1] === 'Foto' ? '' : m[1] });
      } else {
        var ult = res[res.length - 1];
        if (ult && ult.tipo === 'texto') { ult.texto += '\n\n' + t; } else { res.push({ id: siguienteId++, tipo: 'texto', texto: t }); }
      }
    }
    return res;
  }

  /* ───────── acceso ───────── */
  function mostrarEditor() {
    $('a-acceso').hidden = true;
    $('a-editor').hidden = false;
    if (!$('a-fecha').value) { $('a-fecha').value = hoy(); }
    recuperarBorrador();
  }
  function entrar() {
    decir($('a-estado-acceso'), 'Comprobando…');
    return api('lista').then(function (j) {
      if (!j.ok) { clave = ''; decir($('a-estado-acceso'), mensajeError(j), true); return; }
      try { sessionStorage.setItem(CLAVE, clave); } catch (e) {}
      existentes = j.entradas || [];
      llenarExistentes();
      decir($('a-estado-acceso'), '');
      mostrarEditor();
    }).catch(function () { decir($('a-estado-acceso'), 'No se ha podido conectar.', true); });
  }
  $('a-form-acceso').addEventListener('submit', function (e) {
    e.preventDefault();
    clave = $('a-clave').value;
    if (clave) { entrar(); }
  });
  $('a-salir').addEventListener('click', function () {
    try { sessionStorage.removeItem(CLAVE); } catch (e) {}
    location.reload();
  });
  function llenarExistentes() {
    var sel = $('a-existentes');
    sel.innerHTML = '';
    existentes.forEach(function (e) {
      var o = document.createElement('option');
      o.value = e.tipo + '/' + e.slug;
      o.textContent = (e.tipo === 'review' ? 'Review · ' : 'Nota · ') + e.slug;
      sel.appendChild(o);
    });
  }

  /* ───────── modo: nueva / editar ───────── */
  Array.prototype.forEach.call(document.querySelectorAll('input[name="modo"]'), function (r) {
    r.addEventListener('change', function () {
      modo = r.value;
      $('a-editar-caja').hidden = modo !== 'editar';
      if (modo === 'nueva') { editando = null; bloquearTipo(false); limpiarFormulario(true); }
    });
  });
  function bloquearTipo(si) {
    Array.prototype.forEach.call(document.querySelectorAll('input[name="tipo"]'), function (r) { r.disabled = si; });
  }
  function aplicarTipo() {
    $('a-solo-review').hidden = tipo() !== 'review';
    pintarBloques();
  }
  Array.prototype.forEach.call(document.querySelectorAll('input[name="tipo"]'), function (r) { r.addEventListener('change', aplicarTipo); });

  /* ───────── lectura de una entrada existente ───────── */
  function parsear(md) {
    var m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(String(md).replace(/\r/g, ''));
    var meta = {}, cuerpo = md || '';
    if (m) {
      cuerpo = m[2].replace(/^\n+/, '');
      m[1].split('\n').forEach(function (linea) {
        var k = /^([A-Za-z_]+):\s*(.*)$/.exec(linea);
        if (!k) { return; }
        var v = k[2].trim();
        try {
          if (v.charAt(0) === '[') { v = JSON.parse(v); }
          else if (v.charAt(0) === "'" && v.slice(-1) === "'") { v = v.slice(1, -1).replace(/''/g, "'"); }
          else if (v.charAt(0) === '"' && v.slice(-1) === '"') { v = v.slice(1, -1); }
        } catch (e) {}
        meta[k[1]] = v;
      });
    }
    return { meta: meta, cuerpo: cuerpo.replace(/\s+$/, '') };
  }
  $('a-cargar').addEventListener('click', function () {
    var v = $('a-existentes').value;
    if (!v) { return; }
    var partes = v.split('/');
    decir($('a-estado'), 'Cargando…');
    api('entrada?tipo=' + encodeURIComponent(partes[0]) + '&slug=' + encodeURIComponent(partes[1])).then(function (j) {
      if (!j.ok) { decir($('a-estado'), mensajeError(j), true); return; }
      limpiarFormulario(false);
      editando = { tipo: partes[0], slug: partes[1] };
      var es = parsear(j.es || j.en || j.zh);
      document.querySelector('input[name="tipo"][value="' + partes[0] + '"]').checked = true;
      bloquearTipo(true);
      $('a-solo-review').hidden = partes[0] !== 'review';
      $('a-titulo').value = es.meta.title || '';
      $('a-desc').value = es.meta.description || '';
      $('a-fecha').value = String(es.meta.pubDate || hoy());
      $('a-tags').value = (es.meta.tags || []).join(', ');
      $('a-marca').value = es.meta.marca || '';
      $('a-producto').value = es.meta.producto || '';
      portada = String(es.meta.cover || '').replace(/^\.\//, '');
      var dir = (partes[0] === 'review' ? 'reviews/' : 'blog/') + partes[1];
      Object.keys(j.imagenes || {}).forEach(function (nombre) {
        var d = j.imagenes[nombre];
        fotos[nombre] = { nombre: nombre, nueva: false, w: d.w, h: d.h, ext: d.ext || 'webp', base: d.base, anchos: d.anchos, miniatura: '/img/' + dir + '/' + d.base + '-' + d.anchos[0] + '.' + (d.ext || 'webp') };
      });
      bloques = aBloques(es.cuerpo);
      pintarPortada();
      pintarBloques();
      ['en', 'zh'].forEach(function (l) {
        var md = j[l];
        if (!md) { return; }
        $('a-usa-' + l).checked = true;
        panelIdioma(l);
        var p = parsear(md);
        $('a-' + l + '-titulo').value = p.meta.title || '';
        $('a-' + l + '-desc').value = p.meta.description || '';
        $('a-' + l + '-tags').value = (p.meta.tags || []).join(', ');
        $('a-' + l + '-cuerpo').value = p.cuerpo;
        traducciones[l] = !!p.meta._traducido;
        $('a-' + l + '-revisado').checked = !p.meta._traducido;
      });
      decir($('a-estado'), 'Entrada cargada. Cambia lo que quieras y pulsa Publicar.');
    }).catch(function () { decir($('a-estado'), 'No se ha podido conectar.', true); });
  });

  /* ───────── fotos: reducir en el navegador ───────── */
  function nombreLibre(original) {
    var base = limpiarNombre(original.replace(/\.[^.]+$/, '')).slice(0, 40) || 'foto';
    var nombre = base + '.jpg', n = 2;
    while (fotos[nombre]) { nombre = base + '-' + (n++) + '.jpg'; }
    return nombre;
  }
  function canvasA(bitmap, ancho) {
    var alto = Math.round(bitmap.height * ancho / bitmap.width);
    var c = document.createElement('canvas');
    c.width = ancho; c.height = alto;
    var x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, ancho, alto);            // por si la foto trae transparencia
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(bitmap, 0, 0, ancho, alto);
    return c;
  }
  function aBase64(canvas, calidad) {
    return new Promise(function (ok, mal) {
      canvas.toBlob(function (blob) {
        if (!blob) { mal(new Error('canvas')); return; }
        var lector = new FileReader();
        lector.onload = function () { ok(String(lector.result).split(',')[1]); };
        lector.onerror = function () { mal(lector.error); };
        lector.readAsDataURL(blob);
      }, 'image/jpeg', calidad);
    });
  }
  function procesarFoto(file) {
    var abrir = window.createImageBitmap ? window.createImageBitmap(file, { imageOrientation: 'from-image' }) : Promise.reject(new Error('sin createImageBitmap'));
    return abrir.then(function (bitmap) {
      var w = bitmap.width, h = bitmap.height;
      var anchos = w > 1600 ? [800, 1600] : (w > 800 ? [800, w] : [w]);
      var hechas = anchos.map(function (a) { return aBase64(canvasA(bitmap, a), 0.85).then(function (datos) { return { ancho: a, datos: datos }; }); });
      var mini = aBase64(canvasA(bitmap, Math.min(320, w)), 0.7).then(function (d) { return 'data:image/jpeg;base64,' + d; });
      return Promise.all([Promise.all(hechas), mini]).then(function (r) {
        if (bitmap.close) { bitmap.close(); }
        var nombre = nombreLibre(file.name);
        var f = { nombre: nombre, nueva: true, w: w, h: h, ext: 'jpg', base: nombre.replace(/\.jpg$/, ''), anchos: anchos, variantes: r[0], miniatura: r[1] };
        fotos[nombre] = f;
        return f;
      });
    });
  }
  function nuevasSubidas() { return Object.keys(fotos).filter(function (n) { return fotos[n].nueva; }).length; }
  // Procesa varias fotos seguidas; devuelve las que se han podido leer
  function subirFotos(archivos) {
    archivos = Array.prototype.slice.call(archivos).filter(function (f) { return /^image\//.test(f.type); });
    if (!archivos.length) { return Promise.resolve([]); }
    if (nuevasSubidas() + archivos.length > MAX_FOTOS) {
      decir($('a-estado'), 'Máximo ' + MAX_FOTOS + ' fotos nuevas por publicación. Publica y luego edita la entrada para añadir más.', true);
      return Promise.resolve([]);
    }
    decir($('a-estado'), 'Preparando ' + (archivos.length === 1 ? 'la foto' : 'las fotos') + '…');
    var hechas = [];
    return archivos.reduce(function (cadena, f) {
      return cadena.then(function () {
        return procesarFoto(f).then(function (foto) { hechas.push(foto); },
          function () { decir($('a-estado'), 'No se ha podido leer «' + f.name + '». Prueba con una foto JPG.', true); });
      });
    }, Promise.resolve()).then(function () {
      if (!$('a-estado').classList.contains('error')) { decir($('a-estado'), ''); }
      return hechas;
    });
  }
  function elegirArchivos(multiple, alElegir) {
    var i = document.createElement('input');
    i.type = 'file'; i.accept = 'image/jpeg,image/png,image/webp,image/heic'; i.multiple = !!multiple;
    i.addEventListener('change', function () { if (i.files.length) { alElegir(i.files); } });
    i.click();
  }

  /* ───────── portada ───────── */
  function pintarPortada() {
    var f = fotos[portada];
    var img = $('a-portada-img');
    img.hidden = !f;
    if (f) { img.src = f.miniatura; }
    $('a-portada-quitar').hidden = !f;
    $('a-portada-elegir').textContent = f ? 'Cambiar foto' : 'Elegir foto';
    var sel = $('a-portada-reusar'), otras = Object.keys(fotos).filter(function (n) { return n !== portada; });
    sel.innerHTML = '';
    var vacio = document.createElement('option'); vacio.value = ''; vacio.textContent = '—'; sel.appendChild(vacio);
    otras.forEach(function (n) { var o = document.createElement('option'); o.value = n; o.textContent = n; sel.appendChild(o); });
    $('a-portada-reusar-caja').hidden = !otras.length;
  }
  $('a-portada-elegir').addEventListener('click', function () {
    elegirArchivos(false, function (lista) {
      subirFotos(lista).then(function (hechas) { if (hechas[0]) { portada = hechas[0].nombre; pintarPortada(); guardarBorrador(); } });
    });
  });
  $('a-portada-quitar').addEventListener('click', function () { portada = ''; pintarPortada(); guardarBorrador(); });
  $('a-portada-reusar').addEventListener('change', function (e) { if (e.target.value) { portada = e.target.value; pintarPortada(); guardarBorrador(); } });

  /* ───────── editor de bloques ───────── */
  function hueco(indice) {
    // barra para añadir un bloque nuevo en esta posición
    var d = el('div', 'a-hueco');
    d.setAttribute('role', 'group');
    d.setAttribute('aria-label', 'Añadir un bloque ' + (indice === 0 ? 'al principio' : 'aquí'));
    [['texto', '+ Texto'], ['seccion', '+ Sección'], ['foto', '+ Foto']].forEach(function (x) {
      d.appendChild(boton(x[1], 'a-mini', function () { anadirBloque(x[0], indice); }));
    });
    return d;
  }
  function anadirBloque(t, indice) {
    var b = t === 'texto' ? { id: siguienteId++, tipo: 'texto', texto: '' }
          : t === 'seccion' ? { id: siguienteId++, tipo: 'seccion', nivel: 2, texto: '' }
          : { id: siguienteId++, tipo: 'foto', nombre: '', pie: '' };
    bloques.splice(indice, 0, b);
    pintarBloques(b.id);
    guardarBorrador();
    if (t === 'foto') { var inp = document.querySelector('[data-bloque="' + b.id + '"] .a-elegir'); if (inp) { inp.click(); } }
  }
  function moverBloque(indice, d) {
    var j = indice + d;
    if (j < 0 || j >= bloques.length) { return; }
    var b = bloques.splice(indice, 1)[0];
    bloques.splice(j, 0, b);
    pintarBloques(b.id);
    guardarBorrador();
  }
  function quitarBloque(indice) {
    var b = bloques[indice];
    var vacio = (b.tipo === 'foto' && !b.nombre) || (b.tipo !== 'foto' && !(b.texto || '').trim());
    if (!vacio && !confirm('¿Quitar este bloque?')) { return; }
    bloques.splice(indice, 1);
    pintarBloques();
    guardarBorrador();
  }
  function insertarFormato(ta, f) {
    var a = ta.selectionStart, b = ta.selectionEnd, elegido = ta.value.slice(a, b);
    var nuevo = f(elegido);
    ta.value = ta.value.slice(0, a) + nuevo + ta.value.slice(b);
    var pos = a + nuevo.length;
    ta.focus(); ta.setSelectionRange(pos, pos);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }
  var TABLA = '\n\n| Característica | Especificación |\n| :--- | :--- |\n| **Focal** | |\n| **Apertura** | |\n| **Distancia mínima de enfoque** | |\n| **Diámetro de filtro** | |\n| **Peso** | |\n| **Montura probada** | |\n\n';

  function bloqueTexto(b) {
    var cuerpo = el('div', 'a-b-cuerpo');
    var barra = el('div', 'a-herramientas');
    var ta = el('textarea');
    ta.rows = 5; ta.value = b.texto; ta.setAttribute('aria-label', 'Texto');
    ta.addEventListener('input', function () { b.texto = ta.value; guardarBorrador(); });
    barra.appendChild(boton('Negrita', 'a-mini', function () { insertarFormato(ta, function (s) { return '**' + (s || 'texto') + '**'; }); }));
    barra.appendChild(boton('Lista', 'a-mini', function () { insertarFormato(ta, function (s) { return '\n\n' + (s ? s.split('\n').map(function (l) { return '* ' + l; }).join('\n') : '* Uno\n* Dos') + '\n\n'; }); }));
    if (tipo() === 'review') { barra.appendChild(boton('Ficha técnica', 'a-mini', function () { insertarFormato(ta, function () { return TABLA; }); })); }
    barra.appendChild(boton('Línea', 'a-mini', function () { insertarFormato(ta, function () { return '\n\n---\n\n'; }); }));
    cuerpo.appendChild(barra);
    cuerpo.appendChild(ta);
    return cuerpo;
  }
  function bloqueSeccion(b) {
    var cuerpo = el('div', 'a-b-cuerpo a-c-seccion');
    var inp = el('input'); inp.type = 'text'; inp.value = b.texto; inp.placeholder = 'Título de la sección'; inp.maxLength = 120;
    inp.setAttribute('aria-label', 'Título de la sección');
    inp.addEventListener('input', function () { b.texto = inp.value; guardarBorrador(); });
    var sel = el('select'); sel.setAttribute('aria-label', 'Tamaño del título');
    [[2, 'Sección'], [3, 'Subsección']].forEach(function (x) { var o = el('option', '', x[1]); o.value = x[0]; if (b.nivel === x[0]) { o.selected = true; } sel.appendChild(o); });
    sel.addEventListener('change', function () { b.nivel = +sel.value; guardarBorrador(); });
    cuerpo.appendChild(inp); cuerpo.appendChild(sel);
    return cuerpo;
  }
  function bloqueFoto(b) {
    var cuerpo = el('div', 'a-b-cuerpo a-c-foto');
    var f = b.nombre ? fotos[b.nombre] : null;
    var marco = el('div', 'a-b-marco');
    if (f) {
      var img = el('img'); img.src = f.miniatura; img.alt = ''; img.width = 200; img.height = 150;
      marco.appendChild(img);
    } else {
      marco.appendChild(el('p', 'a-b-vacio', b.nombre ? 'Esta foto hay que volver a subirla.' : 'Todavía no hay foto.'));
    }
    var acc = el('div', 'a-b-acc');
    var cambiar = boton(f ? 'Cambiar foto' : 'Elegir foto', 'a-mini a-elegir', function () {
      elegirArchivos(true, function (lista) {
        subirFotos(lista).then(function (hechas) {
          if (!hechas.length) { return; }
          var indice = bloques.indexOf(b);
          b.nombre = hechas[0].nombre;
          hechas.slice(1).forEach(function (h, k) { bloques.splice(indice + 1 + k, 0, { id: siguienteId++, tipo: 'foto', nombre: h.nombre, pie: '' }); });
          pintarBloques(b.id);
          guardarBorrador();
        });
      });
    });
    acc.appendChild(cambiar);
    var otras = Object.keys(fotos).filter(function (n) { return n !== b.nombre; });
    if (otras.length) {
      var lab = el('label', 'a-reusar', 'Usar otra foto ya subida ');
      var sel = el('select'); sel.appendChild(Object.assign(el('option', '', '—'), { value: '' }));
      otras.forEach(function (n) { sel.appendChild(Object.assign(el('option', '', n), { value: n })); });
      sel.addEventListener('change', function () { if (sel.value) { b.nombre = sel.value; pintarBloques(b.id); guardarBorrador(); } });
      lab.appendChild(sel); acc.appendChild(lab);
    }
    var pie = el('input'); pie.type = 'text'; pie.value = b.pie || ''; pie.placeholder = 'Pie de foto (opcional)'; pie.maxLength = 200;
    pie.setAttribute('aria-label', 'Pie de foto');
    pie.addEventListener('input', function () { b.pie = pie.value; guardarBorrador(); });
    var alt = el('input'); alt.type = 'text'; alt.value = b.alt || ''; alt.placeholder = 'Descripción para quien no ve la foto (opcional)'; alt.maxLength = 200;
    alt.setAttribute('aria-label', 'Descripción de la foto para accesibilidad');
    alt.addEventListener('input', function () { b.alt = alt.value; guardarBorrador(); });
    cuerpo.appendChild(marco);
    var der = el('div', 'a-b-der'); der.appendChild(acc); der.appendChild(pie); der.appendChild(alt);
    cuerpo.appendChild(der);
    return cuerpo;
  }
  var NOMBRES = { texto: 'Texto', seccion: 'Sección', foto: 'Foto' };
  function pintarBloques(enfocar) {
    var cont = $('a-bloques');
    cont.innerHTML = '';
    cont.appendChild(hueco(0));
    bloques.forEach(function (b, i) {
      var caja = el('div', 'a-bloque-ed a-b-' + b.tipo);
      caja.setAttribute('data-bloque', b.id);
      var cab = el('div', 'a-b-cab');
      cab.appendChild(el('span', 'a-b-nombre', NOMBRES[b.tipo]));
      var ctl = el('span', 'a-b-ctl');
      ctl.appendChild(boton('↑', 'a-mini', function () { moverBloque(i, -1); }, 'Subir este bloque'));
      ctl.appendChild(boton('↓', 'a-mini', function () { moverBloque(i, 1); }, 'Bajar este bloque'));
      ctl.appendChild(boton('Quitar', 'a-mini', function () { quitarBloque(i); }, 'Quitar este bloque'));
      cab.appendChild(ctl);
      caja.appendChild(cab);
      caja.appendChild(b.tipo === 'texto' ? bloqueTexto(b) : b.tipo === 'seccion' ? bloqueSeccion(b) : bloqueFoto(b));
      cont.appendChild(caja);
      cont.appendChild(hueco(i + 1));
    });
    if (enfocar) {
      var campo = cont.querySelector('[data-bloque="' + enfocar + '"] textarea, [data-bloque="' + enfocar + '"] input[type="text"]');
      if (campo) { campo.focus(); }
    }
  }

  /* ───────── otros idiomas ───────── */
  function panelIdioma(l) {
    var caja = $('a-idioma-' + l);
    if (caja) { caja.hidden = false; return; }
    var nombre = l === 'en' ? 'Inglés' : 'Chino';
    caja = document.createElement('div');
    caja.className = 'a-idioma'; caja.id = 'a-idioma-' + l;
    caja.innerHTML =
      '<h2>' + nombre + '</h2>' +
      '<div class="a-idioma-acc"><button type="button" class="a-boton a-secundario" id="a-' + l + '-traducir">Traducir con Claude</button>' +
      '<label class="a-opciones"><input type="checkbox" id="a-' + l + '-revisado"> <span>He revisado esta traducción</span></label></div>' +
      '<p class="a-estado" id="a-' + l + '-estado" role="status"></p>' +
      '<div class="a-campo"><label for="a-' + l + '-titulo">Título</label><input id="a-' + l + '-titulo" type="text" maxlength="200" autocomplete="off"></div>' +
      '<div class="a-campo"><label for="a-' + l + '-desc">Descripción</label><textarea id="a-' + l + '-desc" rows="2" maxlength="400"></textarea></div>' +
      '<div class="a-campo"><label for="a-' + l + '-tags">Etiquetas</label><input id="a-' + l + '-tags" type="text" autocomplete="off"></div>' +
      '<div class="a-campo"><label for="a-' + l + '-cuerpo">Texto <span class="a-ayuda">(formato Markdown; si cambias algo del español, vuelve a traducir)</span></label><textarea id="a-' + l + '-cuerpo" rows="14"></textarea></div>';
    $('a-idiomas').appendChild(caja);
    $('a-' + l + '-traducir').addEventListener('click', function () { traducir(l); });
  }
  ['en', 'zh'].forEach(function (l) {
    $('a-usa-' + l).addEventListener('change', function () {
      if ($('a-usa-' + l).checked) { panelIdioma(l); } else if ($('a-idioma-' + l)) { $('a-idioma-' + l).hidden = true; }
    });
  });
  function etiquetas(texto) { return String(texto || '').split(',').map(function (t) { return t.trim(); }).filter(Boolean); }
  function traducir(l) {
    var estado = $('a-' + l + '-estado');
    var md = aMarkdown(bloques);
    if (!$('a-titulo').value.trim() || !md.trim()) { decir(estado, 'Escribe antes el título y el contenido en español.', true); return; }
    var btn = $('a-' + l + '-traducir');
    btn.disabled = true;
    decir(estado, 'Traduciendo… puede tardar un minuto.');
    api('traducir', { metodo: 'POST', cuerpo: { idioma: l, titulo: $('a-titulo').value, descripcion: $('a-desc').value, etiquetas: etiquetas($('a-tags').value), cuerpo: md } })
      .then(function (j) {
        btn.disabled = false;
        if (!j.ok) { decir(estado, mensajeError(j), true); return; }
        $('a-' + l + '-titulo').value = j.titulo;
        $('a-' + l + '-desc').value = j.descripcion;
        $('a-' + l + '-tags').value = (j.etiquetas || []).join(', ');
        $('a-' + l + '-cuerpo').value = j.cuerpo;
        traducciones[l] = true;
        $('a-' + l + '-revisado').checked = false;
        decir(estado, 'Traducido. Léelo, corrige lo que haga falta y marca «He revisado esta traducción».');
        guardarBorrador();
      }).catch(function () { btn.disabled = false; decir(estado, 'No se ha podido conectar.', true); });
  }

  /* ───────── borrador (solo texto; las fotos no se guardan) ───────── */
  var temporizador = null;
  function recoger() {
    var d = {
      tipo: tipo(), titulo: $('a-titulo').value, desc: $('a-desc').value, fecha: $('a-fecha').value, tags: $('a-tags').value, marca: $('a-marca').value, producto: $('a-producto').value,
      bloques: bloques.map(function (b) { return { tipo: b.tipo, texto: b.texto, nivel: b.nivel, nombre: b.nombre, pie: b.pie, alt: b.alt }; })
    };
    ['en', 'zh'].forEach(function (l) {
      if ($('a-usa-' + l).checked && $('a-' + l + '-cuerpo')) {
        d[l] = { titulo: $('a-' + l + '-titulo').value, desc: $('a-' + l + '-desc').value, tags: $('a-' + l + '-tags').value, cuerpo: $('a-' + l + '-cuerpo').value, traducido: traducciones[l], revisado: $('a-' + l + '-revisado').checked };
      }
    });
    return d;
  }
  function guardarBorrador() {
    if (modo !== 'nueva') { return; }
    clearTimeout(temporizador);
    temporizador = setTimeout(function () { try { localStorage.setItem(BORRADOR, JSON.stringify(recoger())); } catch (e) {} }, 600);
  }
  function recuperarBorrador() {
    var d = null;
    try { d = JSON.parse(localStorage.getItem(BORRADOR) || 'null'); } catch (e) {}
    if (!d || !(d.titulo || (d.bloques && d.bloques.length))) { aplicarTipo(); pintarPortada(); return; }
    document.querySelector('input[name="tipo"][value="' + (d.tipo || 'nota') + '"]').checked = true;
    $('a-titulo').value = d.titulo || ''; $('a-desc').value = d.desc || ''; $('a-fecha').value = d.fecha || hoy();
    $('a-tags').value = d.tags || ''; $('a-marca').value = d.marca || ''; $('a-producto').value = d.producto || '';
    bloques = (d.bloques || []).map(function (b) {
      var foto = b.tipo === 'foto';
      return { id: siguienteId++, tipo: b.tipo, texto: b.texto || '', nivel: b.nivel || 2, nombre: foto ? b.nombre : undefined, pie: b.pie || '', alt: b.alt || '' };
    });
    ['en', 'zh'].forEach(function (l) {
      if (!d[l]) { return; }
      $('a-usa-' + l).checked = true; panelIdioma(l);
      $('a-' + l + '-titulo').value = d[l].titulo || ''; $('a-' + l + '-desc').value = d[l].desc || ''; $('a-' + l + '-tags').value = d[l].tags || '';
      $('a-' + l + '-cuerpo').value = d[l].cuerpo || ''; traducciones[l] = !!d[l].traducido; $('a-' + l + '-revisado').checked = !!d[l].revisado;
    });
    aplicarTipo(); pintarPortada();
    decir($('a-estado'), 'He recuperado tu borrador. Las fotos hay que volver a subirlas.');
  }
  $('a-form').addEventListener('input', guardarBorrador);
  $('a-form').addEventListener('change', guardarBorrador);

  function limpiarFormulario(borrarBorrador) {
    $('a-form').reset();
    $('a-fecha').value = hoy();
    fotos = {}; portada = ''; bloques = []; editando = null; traducciones = { en: false, zh: false };
    ['en', 'zh'].forEach(function (l) { var c = $('a-idioma-' + l); if (c) { c.remove(); } });
    pintarPortada(); aplicarTipo(); decir($('a-estado'), ''); $('a-resultado').hidden = true;
    if (borrarBorrador) { try { localStorage.removeItem(BORRADOR); } catch (e) {} }
  }
  $('a-descartar').addEventListener('click', function () {
    if (!confirm('¿Descartar lo que has escrito?')) { return; }
    limpiarFormulario(true);
  });

  /* ───────── publicar ───────── */
  function direccion(t, prod) { return limpiarNombre(t === 'review' ? (prod || $('a-titulo').value) : $('a-titulo').value).slice(0, 60).replace(/-+$/, ''); }
  function citadas(md) { var r = [], m, re = /!\[[^\]]*\]\(\.\/([^)\s]+)\)/g; while ((m = re.exec(md))) { r.push(m[1]); } return r; }
  $('a-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var estado = $('a-estado'), t = tipo();
    $('a-resultado').hidden = true;
    var titulo = $('a-titulo').value.trim(), desc = $('a-desc').value.trim(), cuerpo = aMarkdown(bloques).trim();
    if (!titulo || !desc || !cuerpo || !$('a-fecha').value) { decir(estado, 'Faltan el título, la descripción, la fecha o el contenido.', true); return; }
    if (t === 'review' && (!$('a-marca').value.trim() || !$('a-producto').value.trim())) { decir(estado, 'En una review hacen falta la marca y el objetivo.', true); return; }
    if (t === 'review' && !portada) { decir(estado, 'Elige la foto de portada.', true); return; }
    var sinFoto = bloques.filter(function (b) { return b.tipo === 'foto' && !b.nombre; }).length;
    if (sinFoto && !confirm('Hay ' + sinFoto + ' bloque' + (sinFoto === 1 ? '' : 's') + ' de foto sin foto. Se quedarán fuera. ¿Publicar igualmente?')) { return; }
    var slug = editando ? editando.slug : direccion(t, $('a-producto').value.trim());
    if (!slug) { decir(estado, 'Escribe un título con letras o números.', true); return; }
    if (!editando && existentes.some(function (x) { return x.tipo === t && x.slug === slug; })) {
      var n = 2; while (existentes.some(function (x) { return x.tipo === t && x.slug === slug + '-' + n; })) { n++; }
      slug = slug + '-' + n;
    }
    var comun = { marca: $('a-marca').value.trim(), producto: $('a-producto').value.trim() };
    var idiomas = { es: { titulo: titulo, descripcion: desc, etiquetas: etiquetas($('a-tags').value), cuerpo: cuerpo, marca: comun.marca, producto: comun.producto } };
    var usadas = citadas(cuerpo);
    ['en', 'zh'].forEach(function (l) {
      if (!$('a-usa-' + l).checked || !$('a-' + l + '-cuerpo')) { return; }
      var c = $('a-' + l + '-cuerpo').value.trim();
      if (!c) { return; }
      usadas = usadas.concat(citadas(c));
      idiomas[l] = { titulo: $('a-' + l + '-titulo').value.trim() || titulo, descripcion: $('a-' + l + '-desc').value.trim() || desc, etiquetas: etiquetas($('a-' + l + '-tags').value), cuerpo: c, marca: comun.marca, producto: comun.producto, traducido: traducciones[l] && !$('a-' + l + '-revisado').checked };
    });
    if (portada) { usadas.push(portada); }
    // solo se suben las fotos nuevas que de verdad se usan
    var nuevas = Object.keys(fotos).filter(function (n) { return fotos[n].nueva && usadas.indexOf(n) !== -1; }).map(function (n) { var f = fotos[n]; return { nombre: f.nombre, w: f.w, h: f.h, variantes: f.variantes }; });
    var btn = $('a-publicar');
    btn.disabled = true;
    decir(estado, nuevas.length ? 'Subiendo ' + nuevas.length + ' foto' + (nuevas.length === 1 ? '' : 's') + ' y el texto…' : 'Publicando…');
    api('publicar', { metodo: 'POST', cuerpo: { tipo: t, slug: slug, nuevo: !editando, fecha: $('a-fecha').value, cover: portada, idiomas: idiomas, fotos: nuevas } })
      .then(function (j) {
        btn.disabled = false;
        if (!j.ok) { decir(estado, mensajeError(j), true); return; }
        decir(estado, '');
        existentes.push({ tipo: t, slug: slug, idiomas: Object.keys(idiomas) });
        llenarExistentes();
        limpiarFormulario(true);
        document.querySelector('input[name="modo"][value="nueva"]').checked = true;
        modo = 'nueva'; $('a-editar-caja').hidden = true; bloquearTipo(false);
        var r = $('a-resultado');
        r.innerHTML = '';
        r.appendChild(document.createTextNode('Publicado. La web se actualiza sola y tardará uno o dos minutos en verse en '));
        var a = document.createElement('a'); a.href = j.ruta; a.textContent = j.ruta;
        r.appendChild(a);
        r.appendChild(document.createTextNode('.'));
        r.hidden = false;
        r.scrollIntoView({ block: 'center' });
      }).catch(function () { btn.disabled = false; decir(estado, 'No se ha podido conectar. Tu texto sigue aquí.', true); });
  });

  /* ───────── inicio ───────── */
  aplicarTipo();
  pintarPortada();
  if (clave) { entrar(); }
})();
