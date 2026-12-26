/* SelIA · Mercado con las piezas publicadas por WhatsApp.
 * Los textos los escriben otras personas: se ponen con textContent, nunca como HTML. */
(function () {
  'use strict';

  MV.tema.montarBoton(document.getElementById('menu-tema'), 'boton-tema');
  const H = MV.historia;
  const lista = document.getElementById('lista');
  const estado = document.getElementById('estado');

  function nodo(et, clase, texto) {
    const n = document.createElement(et);
    if (clase) n.className = clase;
    if (texto) n.textContent = texto;
    return n;
  }

  function tarjeta(x) {
    const h = H.normalizar(x.h);
    const li = nodo('li');
    const a = nodo('a'); a.href = 'pieza.html?w=' + encodeURIComponent(x.id) + '#h=' + H.codificar(h);
    const img = nodo('img'); img.loading = 'lazy'; img.alt = x.foto ? 'Foto de ' + h.nombre : '';
    img.src = x.foto ? 'api/pieza?id=' + encodeURIComponent(x.id) + '&foto=1' : H.ruta(H.TIPOS[h.tipo].img);
    img.addEventListener('error', () => { img.src = H.ruta(H.TIPOS[h.tipo].img); }, { once: true });
    a.append(img, nodo('b', '', h.nombre), nodo('span', '', h.autora + (h.comunidad ? ' · ' + h.comunidad : '')));
    if (h.precio) a.append(nodo('strong', '', 'S/' + (h.precio % 1 ? h.precio.toFixed(2) : h.precio)));
    li.append(a);
    return li;
  }

  fetch('api/piezas').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((d) => {
    estado.hidden = true;
    d.piezas.forEach((x) => lista.append(tarjeta(x)));
    document.getElementById('vacia').hidden = d.piezas.length > 0;
  }).catch(() => {
    estado.textContent = 'No pudimos cargar las piezas. Revisa tu conexión y vuelve a abrir la página.';
  });
}());
