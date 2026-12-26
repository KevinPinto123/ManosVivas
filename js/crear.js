/* SelIA · Crear el QR de una pieza en cuatro pantallas.
 * Una pregunta por pantalla, imágenes en vez de listas y dictado por voz si el
 * navegador lo permite. No hay registro ni servidor.
 */
(function () {
  'use strict';

  const H = MV.historia;
  const $ = (id) => document.getElementById(id);
  const FINAL = 4;
  let paso = 1;
  let foto = null;
  let tipo = 'collar';
  let plantilla = 'selva';
  let idActual = null;
  let nombreTocado = false;

  MV.tema.montarBoton($('menu-tema'), 'boton-tema');

  /* --- paso 1: tipo y foto ---------------------------------------------------- */
  $('tipos').innerHTML = Object.keys(H.TIPOS).map((k) =>
    `<label class="tipo"><input type="radio" name="tipo" value="${k}" ${k === tipo ? 'checked' : ''}><img src="${H.ruta(H.TIPOS[k].img)}" alt=""><span>${H.TIPOS[k].t}</span></label>`).join('');
  $('tipos').addEventListener('change', (e) => { tipo = e.target.value; nombrePropuesto(); pintar(); });

  $('foto').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    $('error-foto').textContent = '';
    $('foto-t').textContent = 'Abriendo la foto…';
    try {
      foto = await H.reducirFoto(f, 700);
      $('foto-t').textContent = 'Cambiar mi foto';
    } catch (err) {
      $('foto-t').textContent = foto ? 'Cambiar mi foto' : 'Poner mi foto';
      $('error-foto').textContent = 'No se pudo abrir esa foto. Prueba con otra en JPG o PNG.';
    }
    pintar();
  });

  function nombrePropuesto() {
    if (!nombreTocado) $('nombre').value = tipo === 'otro' ? '' : H.TIPOS[tipo].t.replace('Aretes o pulsera', 'Aretes') + (['bolso', 'canasta', 'tejido'].includes(tipo) ? (tipo === 'canasta' ? ' tejida a mano' : tipo === 'bolso' ? ' tejido a mano' : ' a mano') : tipo === 'ceramica' ? ' hecha a mano' : tipo === 'aretes' ? ' hechos a mano' : ' hecho a mano');
  }
  $('nombre').addEventListener('input', () => { nombreTocado = $('nombre').value.trim() !== ''; });

  /* --- paso 3: ideas y dictado -------------------------------------------------- */
  const IDEAS = ['Aprendí mirando a ', 'El material lo recojo en ', 'La hago cuando ', 'Me gusta porque '];
  $('ideas').innerHTML = IDEAS.map((t) => `<button type="button">${t.trim()}…</button>`).join('');
  $('ideas').addEventListener('click', (e) => {
    const i = Array.from($('ideas').children).indexOf(e.target.closest('button'));
    if (i < 0) return;
    agregarTexto(IDEAS[i]);
    $('historia').focus();
  });

  function agregarTexto(t) {
    const c = $('historia');
    const previo = c.value.replace(/\s+$/, '');
    const union = !previo ? '' : /[.!?…]$/.test(previo) ? ' ' : '. ';
    c.value = (previo + union + t).slice(0, H.MAX.historia);
    contar(); pintar();
  }
  function contar() { $('cuenta').textContent = `${$('historia').value.length} de ${H.MAX.historia}`; }

  const Reco = window.SpeechRecognition || window.webkitSpeechRecognition;
  let reco = null;
  if (Reco) {
    $('micro').hidden = false;
    $('micro').addEventListener('click', () => {
      if (reco) { reco.stop(); return; }
      $('error-3').textContent = '';
      const r = new Reco();
      r.lang = 'es-PE'; r.continuous = true; r.interimResults = false;
      r.onresult = (e) => {
        for (let i = e.resultIndex; i < e.results.length; i += 1) {
          const t = e.results[i][0].transcript.trim();
          if (e.results[i].isFinal && t) agregarTexto(t.charAt(0).toUpperCase() + t.slice(1));
        }
      };
      r.onerror = (e) => {
        if (e.error === 'aborted') return;
        $('error-3').textContent = ({
          'not-allowed': 'El micrófono está bloqueado. Dale permiso en el navegador o escribe la historia.',
          'no-speech': 'No te escuché. Acércate al teléfono e inténtalo otra vez.',
          network: 'El dictado necesita internet. Puedes escribir la historia.',
        })[e.error] || 'El dictado no funcionó. Puedes escribir la historia.';
      };
      r.onend = () => { reco = null; $('micro').classList.remove('activo'); $('micro-t').textContent = 'Toca y habla'; };
      try { r.start(); } catch (err) { $('error-3').textContent = 'El dictado no funcionó. Puedes escribir la historia.'; return; }
      reco = r;
      $('micro').classList.add('activo'); $('micro-t').textContent = 'Te escucho. Toca para terminar';
    });
  }
  const callar = () => { if (reco) reco.stop(); };

  /* --- vista previa ---------------------------------------------------------------- */
  function actual() {
    return H.normalizar({
      tipo, nombre: $('nombre').value, autora: $('autora').value, comunidad: $('comunidad').value,
      historia: $('historia').value, materiales: $('materiales').value, horas: $('horas').value, precio: $('precio').value, plantilla,
    });
  }
  function pintar() {
    const h = actual();
    $('m-img').src = foto || H.ruta(H.TIPOS[tipo].img);
    $('m-nombre').textContent = h.nombre || 'Tu pieza';
    $('m-autora').textContent = h.autora ? 'De las manos de ' + h.autora + (h.comunidad ? ' · ' + h.comunidad : '') : 'De tus manos';
    $('m-qr').innerHTML = H.qrSvg(H.enlaceHistoria(h));
    $('tarjeta').dataset.plantilla = plantilla;
    if (paso === FINAL) { // el diseño cambia el enlace: los botones lo siguen
      $('whatsapp').href = H.enlaceWhatsApp(h, H.enlaceHistoria(h));
      $('ver').href = 'pieza.html#h=' + H.codificar(h);
    }
  }

  /* --- plantillas -------------------------------------------------------------------- */
  $('plantillas').innerHTML = H.ORDEN_PLANTILLAS.map((k) => {
    const P = H.PLANTILLAS[k];
    return `<label class="plantilla"><input type="radio" name="plantilla" value="${k}" ${k === plantilla ? 'checked' : ''}><i style="--a:${P.acento};--b:${P.tinta};--c:${P.fondo}"></i><span>${P.t}</span></label>`;
  }).join('');
  $('plantillas').addEventListener('change', (e) => {
    plantilla = e.target.value;
    pintar();
    if (paso === FINAL && idActual) H.guardarHistoria({ id: idActual, h: actual(), foto, ts: new Date().toISOString() });
    if (paso === FINAL) pintarMias();
  });

  /* --- ejemplo: llena todo y muestra el resultado --------------------------------------- */
  $('ejemplo').addEventListener('click', () => {
    tipo = 'collar'; plantilla = 'huayruro'; nombreTocado = true;
    document.querySelector('input[name="tipo"][value="collar"]').checked = true;
    document.querySelector('input[name="plantilla"][value="huayruro"]').checked = true;
    Object.entries({
      autora: 'Rosa Chamik', comunidad: 'Urakusa', nombre: 'Collar de huayruro',
      historia: 'Salgo con mis hijas después de las lluvias a recoger el huayruro que ya cayó. Lo perforo una por una y lo ensarto con hilo encerado.',
      materiales: 'Semillas de huayruro y achira', horas: '2', precio: '45',
    }).forEach(([k, v]) => { $(k).value = v; });
    contar(); terminar();
    $('nota-fin').textContent = 'Este es un ejemplo. Cambia el diseño aquí al lado, ábrelo o escanéalo con tu celular. Para el tuyo, toca «Crear otra pieza».';
  });
  $('forma').addEventListener('input', () => { contar(); pintar(); });

  /* --- navegación --------------------------------------------------------------------- */
  function ir(n, sinFoco) {
    callar();
    paso = n;
    document.querySelectorAll('.paso').forEach((s) => { s.hidden = Number(s.dataset.paso) !== n; });
    $('avance').setAttribute('aria-valuenow', n);
    Array.from($('avance').children).forEach((b, i) => b.classList.toggle('hecho', i < n));
    $('atras').hidden = n === 1;
    $('navega').hidden = n === FINAL;
    $('seguir').textContent = n === 3 ? 'Crear el QR' : 'Seguir';
    document.body.dataset.paso = n;
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (!sinFoco) document.querySelector(`.paso[data-paso="${n}"] h1`).focus({ preventScroll: true });
  }

  function falta(id, caja, texto) {
    $(caja).textContent = texto;
    $(id).setAttribute('aria-invalid', 'true');
    $(id).focus();
    return true;
  }
  function hayError() {
    ['autora', 'nombre', 'historia'].forEach((i) => $(i).removeAttribute('aria-invalid'));
    ['error-2', 'error-3', 'error-4'].forEach((i) => { $(i).textContent = ''; });
    const h = actual();
    if (paso === 2 && !h.autora) return falta('autora', 'error-2', 'Escribe tu nombre para que sepan quién la hizo.');
    if (paso === 2 && !h.nombre) return falta('nombre', 'error-2', 'Ponle un nombre a la pieza.');
    if (paso === 3 && h.historia.length < 10) return falta('historia', 'error-3', 'Cuenta algo de la pieza, aunque sea una frase.');
    return false;
  }

  $('forma').addEventListener('submit', (e) => {
    e.preventDefault();
    if (paso >= FINAL || hayError()) return;
    if (paso === 3) terminar(); else ir(paso + 1);
  });
  $('atras').addEventListener('click', () => ir(Math.max(1, paso - 1)));

  function terminar() {
    const h = actual();
    idActual = idActual || 'h' + Date.now().toString(36);
    const guardada = H.guardarHistoria({ id: idActual, h, foto, ts: new Date().toISOString() });
    $('nota-fin').textContent = (foto ? 'Tu foto sale en la etiqueta impresa. Quien escanee verá una imagen de ejemplo y tu historia completa.' : 'Quien escanee verá una imagen de ejemplo y tu historia completa.') +
      (guardada ? '' : ' Este navegador no deja guardar la pieza: descarga la etiqueta antes de salir.');
    const enlace = H.enlaceHistoria(h);
    $('whatsapp').href = H.enlaceWhatsApp(h, enlace);
    $('ver').href = 'pieza.html#h=' + H.codificar(h);
    pintar(); pintarMias(); ir(FINAL);
    $('tarjeta').classList.remove('nace'); void $('tarjeta').offsetWidth; $('tarjeta').classList.add('nace');
  }

  async function ocupado(b, texto, fn) {
    const antes = b.textContent;
    b.disabled = true; b.textContent = texto; $('error-4').textContent = '';
    try { await fn(); } catch (e) {
      console.error('[SelIA] etiqueta', e);
      $('error-4').textContent = 'No se pudo crear la etiqueta. Recarga la página e inténtalo otra vez: tu pieza quedó guardada abajo.';
    } finally { b.disabled = false; b.textContent = antes; }
  }
  $('descargar').addEventListener('click', (e) => ocupado(e.currentTarget, 'Preparando…', () => { const h = actual(); return H.descargar(h, H.enlaceHistoria(h), foto); }));
  $('imprimir').addEventListener('click', (e) => ocupado(e.currentTarget, 'Preparando…', () => { const h = actual(); return H.imprimir([{ h, enlace: H.enlaceHistoria(h), foto }]); }));
  $('imprimir-todas').addEventListener('click', (e) => ocupado(e.currentTarget, 'Preparando…', () => H.imprimir(H.misHistorias().map((x) => ({ h: x.h, enlace: H.enlaceHistoria(x.h), foto: x.foto })))));

  $('otra').addEventListener('click', () => {
    // El nombre y la comunidad se quedan: la siguiente pieza es de la misma persona.
    ['nombre', 'historia', 'materiales', 'horas', 'precio'].forEach((i) => { $(i).value = ''; });
    foto = null; idActual = null; nombreTocado = false;
    $('foto-t').textContent = 'Poner mi foto';
    nombrePropuesto(); contar(); pintar(); ir(1);
  });

  /* --- mis piezas ------------------------------------------------------------------------- */
  function pintarMias() {
    const l = H.misHistorias();
    $('mias').hidden = !l.length;
    const ul = $('mias-lista');
    ul.textContent = '';
    l.forEach((x) => {
      const h = H.normalizar(x.h);
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = 'pieza.html#h=' + H.codificar(h);
      const img = document.createElement('img');
      img.src = x.foto || H.ruta(H.TIPOS[h.tipo].img); img.alt = ''; img.loading = 'lazy';
      const b = document.createElement('b'); b.textContent = h.nombre;
      a.append(img, b);
      const q = document.createElement('button');
      q.type = 'button'; q.className = 'enlace'; q.textContent = 'Quitar'; q.setAttribute('aria-label', 'Quitar ' + h.nombre + ' de mi lista');
      let seguro = false;
      q.addEventListener('click', () => {
        if (!seguro) { seguro = true; q.textContent = 'Toca otra vez para quitar'; setTimeout(() => { seguro = false; q.textContent = 'Quitar'; }, 4000); return; }
        H.borrarHistoria(x.id); if (idActual === x.id) idActual = null; pintarMias();
      });
      li.append(a, q);
      ul.append(li);
    });
  }

  nombrePropuesto(); contar(); pintar(); pintarMias(); ir(1, true);
}());
