/* SelIA · Muestra el botón de WhatsApp solo si el número está conectado de verdad.
 *   [data-wsp]      se ve con conexión; su valor es el mensaje ya escrito
 *   [data-sin-wsp]  se ve sin conexión
 */
(function () {
  'use strict';
  if (!/^http/.test(location.protocol)) return;
  fetch('api/estado').then((r) => (r.ok ? r.json() : null)).then((e) => {
    if (!e || !e.whatsapp || !/^\d{8,15}$/.test(e.numero)) return;
    document.querySelectorAll('[data-wsp]').forEach((a) => {
      if (a.tagName === 'A') a.href = 'https://wa.me/' + e.numero + '?text=' + encodeURIComponent(a.dataset.wsp || 'Hola');
      a.hidden = false;
    });
    document.querySelectorAll('[data-sin-wsp]').forEach((x) => { x.hidden = true; });
  }).catch(() => { /* sin servidor: la web funciona igual */ });
}());
