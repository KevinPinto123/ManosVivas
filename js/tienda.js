/* SelIA · Mercado: portada, pieza, perfil de artesana, favoritos y bolsa.
 *
 * Flujo de compra (sin pasarela de pagos):
 *   1. La persona elige una o varias piezas, de una o varias artesanas.
 *   2. Las pide por WhatsApp al número de SelIA, con el código y el precio
 *      publicado de cada una. Nunca se muestra el número de una artesana.
 *   3. SelIA avisa a cada artesana; ella confirma y acuerdan pago y envío.
 *   4. La venta queda anotada en las cuentas de la artesana.
 * Así la página sigue siendo el lugar donde se descubre, se compara y se pide,
 * y el precio queda registrado: nadie cobra distinto a lo publicado.
 *
 * Todo texto de una pieza o artesana se pinta con textContent (ver el()).
 */
(function () {
  'use strict';

  const C = MV.catalogo;
  const H = MV.historia;
  const quieto = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pagina = document.body.dataset.pagina;
  const $ = (s, r) => (r || document).querySelector(s);

  /* --- DOM seguro ------------------------------------------------------------ */
  function el(tag, props, ...hijos) {
    const n = document.createElement(tag);
    Object.entries(props || {}).forEach(([k, v]) => {
      if (v == null || v === false) return;
      if (k === 'class') n.className = v;
      else if (k === 'svg') n.innerHTML = v; // solo íconos fijos de este archivo
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k in n && k !== 'list') n[k] = v;
      else n.setAttribute(k, v === true ? '' : v);
    });
    hijos.flat().forEach((h) => { if (h != null && h !== false) n.append(h.nodeType ? h : String(h)); });
    return n;
  }

  const IC = {
    corazon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-7.5-10.3A4.3 4.3 0 0112 7.6a4.3 4.3 0 017.5 2.6c0 5.7-7.5 10.3-7.5 10.3z" fill="var(--relleno, none)" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>',
    bolsa: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l-1.1 12.1a1 1 0 01-1 .9H7.1a1 1 0 01-1-.9z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M9 10V7a3 3 0 016 0v3" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
    lupa: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M15.5 15.5L20 20" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5a8.5 8.5 0 00-7.4 12.7L3.5 20.5l4.4-1.1A8.5 8.5 0 1012 3.5z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M8.6 9.2c.3 2.6 3 5.4 5.9 5.9l1.1-1.3-1.8-1-.8.8c-1-.4-2-1.4-2.4-2.4l.8-.8-1-1.8z" fill="currentColor"/></svg>',
    mas: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
    menos: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
    cerrar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
    flecha: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    qr: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M14 14h2v2h-2zM18 14h2v2h-2zM16 16h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z" fill="currentColor"/></svg>',
  };

  /* --- lo que se recuerda en este navegador ---------------------------------- */
  const guardado = {
    leer(k, def) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? def : v; } catch (e) { return def; } },
    poner(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* modo privado */ } },
  };
  const K = { bolsa: 'selia.bolsa.v1', favs: 'selia.favoritos.v1', vistos: 'selia.vistos.v1', pedidos: 'selia.pedidos.v1', ciudad: 'selia.ciudad.v1' };

  // Solo quedan piezas que todavía existen en el catálogo.
  const bolsa = () => guardado.leer(K.bolsa, []).filter((x) => C.pieza(x.id) && x.n > 0);
  const favs = () => guardado.leer(K.favs, []).filter((id) => C.pieza(id));
  const esFav = (id) => favs().includes(id);

  function cambiarFav(id) {
    const f = favs(); const i = f.indexOf(id);
    if (i >= 0) f.splice(i, 1); else f.unshift(id);
    guardado.poner(K.favs, f);
    contadores();
    document.querySelectorAll(`[data-fav="${CSS.escape(id)}"]`).forEach(pintarFav);
    aviso(i >= 0 ? 'Quitada de tus favoritos' : 'Guardada en tus favoritos');
    if (pagina === 'inicio') seccionesPersonales();
  }
  function pintarFav(b) {
    const on = esFav(b.dataset.fav);
    b.classList.toggle('es-fav', on);
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', on ? 'Quitar de favoritos' : 'Guardar en favoritos');
  }

  function agregar(id, n) {
    const b = bolsa(); const x = b.find((y) => y.id === id);
    if (x) x.n = Math.min(20, x.n + (n || 1)); else b.push({ id, n: n || 1 });
    guardado.poner(K.bolsa, b);
    contadores(); pintarBolsa();
    const p = C.pieza(id);
    aviso(`${p.nombre} está en tu bolsa`, { t: 'Ver bolsa', fn: abrirBolsa });
  }
  function cantidad(id, n) {
    const b = bolsa().map((x) => (x.id === id ? { ...x, n: Math.max(0, Math.min(20, n)) } : x)).filter((x) => x.n > 0);
    guardado.poner(K.bolsa, b);
    contadores(); pintarBolsa();
  }

  function vi(id) {
    const v = guardado.leer(K.vistos, []).filter((x) => x !== id);
    v.unshift(id); guardado.poner(K.vistos, v.slice(0, 12));
  }

  /* --- pedido por WhatsApp --------------------------------------------------- */
  function mensaje(items) {
    const ciudad = guardado.leer(K.ciudad, '');
    const lineas = items.map((x, i) => {
      const p = C.pieza(x.id);
      const precio = p.precio ? `${x.n} x ${C.soles(p.precio)}` : `${x.n} (precio por confirmar)`;
      return `${i + 1}. ${p.nombre} · #${p.codigo}\n   ${p.autora}${p.comunidad ? ' (' + p.comunidad + ')' : ''} · ${precio}`;
    });
    const total = items.reduce((s, x) => s + (C.pieza(x.id).precio || 0) * x.n, 0);
    return 'Hola SelIA, quiero hacer este pedido:\n\n' + lineas.join('\n') +
      (total ? `\n\nTotal publicado: ${C.soles(total)}` : '') +
      (ciudad ? `\nEnvío a: ${ciudad}` : '') + '\n\nVi las piezas en ' + location.host;
  }
  function enlacePedido(items) {
    return C.numero ? 'https://wa.me/' + C.numero + '?text=' + encodeURIComponent(mensaje(items)) : null;
  }
  function anotarPedido(items) {
    const lista = guardado.leer(K.pedidos, []);
    lista.unshift({
      ts: Date.now(),
      items: items.map((x) => { const p = C.pieza(x.id); return { id: x.id, n: x.n, nombre: p.nombre, autora: p.autora, precio: p.precio }; }),
    });
    guardado.poner(K.pedidos, lista.slice(0, 20));
  }
  /** Botón que abre WhatsApp con el pedido. Sin número conectado queda explicado. */
  function botonPedir(items, texto, alPedir) {
    const href = enlacePedido(items);
    if (!href) {
      return el('div', { class: 'pedir-pronto' },
        el('button', { class: 'btn btn--selva', type: 'button', disabled: true, svg: IC.chat + '<span>' + texto + '</span>' }),
        el('p', {}, 'Los pedidos por WhatsApp se activan en los próximos días. Guarda la pieza en tu bolsa y te la tenemos lista.'));
    }
    return el('a', {
      class: 'btn btn--selva', href, target: '_blank', rel: 'noopener', svg: IC.chat + '<span>' + texto + '</span>',
      onclick: (e) => { e.currentTarget.href = enlacePedido(items); anotarPedido(items); if (alPedir) alPedir(); }, // la ciudad pudo cambiar
    });
  }

  /* --- avisos ---------------------------------------------------------------- */
  let reloj = null;
  function aviso(texto, accion) {
    let t = $('#aviso');
    if (!t) { t = el('div', { id: 'aviso', class: 'aviso', role: 'status' }); document.body.append(t); }
    t.replaceChildren(el('span', {}, texto));
    if (accion) t.append(el('button', { type: 'button', onclick: () => { t.classList.remove('ver'); accion.fn(); } }, accion.t));
    t.classList.add('ver');
    clearTimeout(reloj); reloj = setTimeout(() => t.classList.remove('ver'), 3200);
  }

  /* --- tarjeta de pieza ------------------------------------------------------ */
  function foto(p, clase, grande) {
    const i = el('img', { class: clase, src: grande ? p.img : p.mini, alt: p.nombre, loading: grande ? 'eager' : 'lazy', decoding: 'async' });
    if (p.respaldo) i.addEventListener('error', () => { i.src = p.respaldo; }, { once: true });
    return i;
  }
  function botonFav(p, clase) {
    const b = el('button', { class: 'fav ' + (clase || ''), type: 'button', 'data-fav': p.id, svg: IC.corazon, onclick: (e) => { e.preventDefault(); e.stopPropagation(); cambiarFav(p.id); } });
    pintarFav(b);
    return b;
  }
  function tarjeta(p) {
    const url = 'producto.html?id=' + encodeURIComponent(p.id);
    return el('li', { class: 'tarjeta' },
      el('a', { class: 'tarjeta__foto', href: url, tabIndex: -1, 'aria-hidden': 'true' }, foto(p)),
      botonFav(p),
      el('div', { class: 'tarjeta__info' },
        el('a', { class: 'tarjeta__nombre', href: url }, p.nombre),
        el('span', { class: 'tarjeta__autora' }, p.autora + (p.comunidad ? ' · ' + p.comunidad : '')),
        el('div', { class: 'tarjeta__pie' },
          el('strong', {}, p.precio ? C.soles(p.precio) : 'Consultar'),
          el('button', { class: 'agregar', type: 'button', 'aria-label': 'Agregar ' + p.nombre + ' a la bolsa', svg: IC.mas, onclick: () => agregar(p.id) }))));
  }
  const rejilla = (lista, clase) => el('ul', { class: 'rejilla ' + (clase || '') }, lista.map(tarjeta));

  /* --- cabecera: buscador, favoritos y bolsa --------------------------------- */
  function contadores() {
    const n = bolsa().reduce((s, x) => s + x.n, 0);
    document.querySelectorAll('[data-cuenta="bolsa"]').forEach((c) => { c.textContent = n; c.hidden = !n; });
    const f = favs().length;
    document.querySelectorAll('[data-cuenta="favs"]').forEach((c) => { c.textContent = f; c.hidden = !f; });
  }
  function cabecera() {
    document.querySelectorAll('form.buscador').forEach((f) => {
      const q = new URLSearchParams(location.search).get('q');
      if (q && f.q) f.q.value = q;
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const v = f.q.value.trim();
        if (pagina === 'inicio') { filtro.q = v; filtro.cat = ''; explorar(true); } else location.href = 'index.html?q=' + encodeURIComponent(v) + '#explorar';
      });
    });
    const tema = $('#menu-tema');
    if (tema && MV.tema) MV.tema.montarBoton(tema, 'boton-tema');
    $('#abrir-bolsa').addEventListener('click', abrirBolsa);
    const af = $('#abrir-favs');
    if (af) af.addEventListener('click', () => { if (pagina === 'inicio') $('#favoritos').scrollIntoView({ behavior: 'smooth' }); else location.href = 'index.html#favoritos'; });
    contadores();
  }

  /* --- bolsa ----------------------------------------------------------------- */
  const panel = $('#bolsa');
  function abrirBolsa() { pintarBolsa(); if (!panel.open) panel.showModal(); }
  if (panel) {
    panel.addEventListener('click', (e) => { if (e.target === panel) panel.close(); });
    $('#cerrar-bolsa').addEventListener('click', () => panel.close());
  }
  function pintarBolsa() {
    const cuerpo = $('#bolsa-cuerpo');
    if (!cuerpo) return;
    const items = bolsa();
    const pedidos = guardado.leer(K.pedidos, []);
    if (!items.length) {
      cuerpo.replaceChildren(el('div', { class: 'bolsa__vacia' },
        el('p', {}, 'Tu bolsa está vacía.'),
        el('a', { class: 'btn btn--linea', href: 'index.html#explorar', onclick: () => panel.close() }, 'Explorar piezas')));
    } else {
      // Agrupadas por artesana: así se ve que el pedido llega a cada una.
      const grupos = {};
      items.forEach((x) => { const p = C.pieza(x.id); (grupos[p.autora] = grupos[p.autora] || []).push({ x, p }); });
      const total = items.reduce((s, x) => s + (C.pieza(x.id).precio || 0) * x.n, 0);
      const ciudad = el('input', { id: 'ciudad', type: 'text', maxLength: 40, placeholder: 'Ej.: Lima, Arequipa', autocomplete: 'address-level2', value: guardado.leer(K.ciudad, ''), oninput: (e) => guardado.poner(K.ciudad, e.target.value.trim().slice(0, 40)) });
      cuerpo.replaceChildren(
        ...Object.entries(grupos).map(([autora, l]) => el('section', { class: 'bolsa__grupo' },
          el('h3', {}, 'De ' + autora),
          l.map(({ x, p }) => el('div', { class: 'linea' },
            foto(p, 'linea__foto'),
            el('div', { class: 'linea__info' },
              el('a', { href: 'producto.html?id=' + encodeURIComponent(p.id) }, p.nombre),
              el('span', {}, p.precio ? C.soles(p.precio) : 'Precio por confirmar')),
            el('div', { class: 'contador', role: 'group', 'aria-label': 'Cantidad de ' + p.nombre },
              el('button', { type: 'button', 'aria-label': 'Una menos', svg: IC.menos, onclick: () => cantidad(p.id, x.n - 1) }),
              el('output', {}, String(x.n)),
              el('button', { type: 'button', 'aria-label': 'Una más', svg: IC.mas, onclick: () => cantidad(p.id, x.n + 1) })))))),
        el('label', { class: 'bolsa__ciudad', for: 'ciudad' }, '¿A qué ciudad lo envían? (opcional)'), ciudad,
        el('div', { class: 'bolsa__total' }, el('span', {}, 'Total publicado'), el('strong', {}, C.soles(total))),
        botonPedir(items, 'Pedir por WhatsApp', () => { guardado.poner(K.bolsa, []); contadores(); setTimeout(pintarBolsa, 400); }),
        el('p', { class: 'bolsa__nota' }, 'Tu pedido llega a SelIA con el precio que publicó cada artesana. Ella te confirma y acuerdan el pago y el envío directamente. SelIA no cobra comisión.'));
    }
    if (pedidos.length) {
      cuerpo.append(el('details', { class: 'bolsa__historial' },
        el('summary', {}, `Pedidos que enviaste (${pedidos.length})`),
        el('ul', {}, pedidos.slice(0, 8).map((o) => el('li', {},
          el('time', {}, new Date(o.ts).toLocaleDateString('es-PE', { day: 'numeric', month: 'short' })),
          el('span', {}, o.items.map((i) => `${i.n > 1 ? i.n + ' × ' : ''}${i.nombre}`).join(', ')))))));
    }
  }

  /* --- etiqueta con QR, en pequeño (el QR es real y abre la historia) ---------- */
  function miniEtiqueta(p, tag) {
    const h = p.h || {};
    return el(tag || 'a', { class: 'etq', 'data-plantilla': h.plantilla || 'selva', href: tag ? null : p.enlace, 'aria-label': tag ? null : 'Historia de ' + p.nombre },
      el('span', { class: 'etq__ojal', 'aria-hidden': 'true' }),
      foto(p, 'etq__foto'),
      el('i', { class: 'etq__adorno', 'aria-hidden': 'true' }),
      el('span', { class: 'etq__in' },
        el('b', {}, p.nombre),
        el('span', {}, 'De las manos de ' + p.autora),
        el('span', { class: 'etq__qr', svg: H.qrSvg(p.enlace, 'QR de ' + p.nombre) }),
        el('small', {}, 'Escanea y conoce su historia')));
  }

  /** Las secciones aparecen al llegar a ellas. Sin JavaScript se ven igual. */
  function revelar() {
    if (quieto || !('IntersectionObserver' in window)) return;
    const obs = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('visto'); obs.unobserve(e.target);
      if (e.target.id === 'agente') conversar();
    }), { threshold: .12, rootMargin: '0px 0px -40px 0px' });
    document.querySelectorAll('.seccion:not([hidden]), .historia-banda, .agente, .garantias').forEach((x) => { x.classList.add('revela'); obs.observe(x); });
  }
  /** Los mensajes del ejemplo de WhatsApp llegan uno por uno. */
  function conversar() {
    Array.from(document.querySelectorAll('#chat li')).forEach((m, i) => { m.classList.add('espera'); setTimeout(() => m.classList.remove('espera'), 300 + i * 850); });
  }

  /* --- portada: explorar, categorías, artesanas ------------------------------ */
  const filtro = { q: '', cat: '', orden: 'destacadas' };
  function explorar(desplazar) {
    const lista = C.buscar(filtro.q, filtro.cat);
    if (filtro.orden === 'menor') lista.sort((a, b) => (a.precio || 1e9) - (b.precio || 1e9));
    if (filtro.orden === 'mayor') lista.sort((a, b) => (b.precio || 0) - (a.precio || 0));
    document.querySelectorAll('.chips button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cat === filtro.cat)));
    const t = filtro.q ? `${lista.length} ${lista.length === 1 ? 'pieza' : 'piezas'} para «${filtro.q}»` : `${lista.length} ${lista.length === 1 ? 'pieza' : 'piezas'}${filtro.cat ? ' en ' + filtro.cat : ''}`;
    $('#resultado').textContent = t;
    $('#limpiar').hidden = !(filtro.q || filtro.cat);
    const caja = $('#piezas');
    caja.replaceChildren(lista.length ? rejilla(lista) : el('div', { class: 'nada' },
      el('p', {}, 'No encontramos piezas con esa búsqueda.'),
      el('button', { class: 'btn btn--linea', type: 'button', onclick: limpiar }, 'Ver todas las piezas')));
    document.querySelectorAll('form.buscador').forEach((f) => { f.q.value = filtro.q; });
    const url = new URL(location.href);
    url.searchParams.delete('q'); url.searchParams.delete('cat');
    if (filtro.q) url.searchParams.set('q', filtro.q);
    if (filtro.cat) url.searchParams.set('cat', filtro.cat);
    history.replaceState(null, '', url.pathname + url.search + (desplazar ? '#explorar' : url.hash));
    if (desplazar) $('#explorar').scrollIntoView({ behavior: 'smooth' });
  }
  function limpiar() { filtro.q = ''; filtro.cat = ''; explorar(false); }

  function seccionesPersonales() {
    const f = favs().map(C.pieza);
    $('#favoritos').hidden = !f.length;
    $('#favoritos-lista').replaceChildren(rejilla(f, 'rejilla--fila'));
    const v = guardado.leer(K.vistos, []).map(C.pieza).filter(Boolean).filter((p) => !esFav(p.id)).slice(0, 8);
    $('#vistos').hidden = v.length < 2;
    $('#vistos-lista').replaceChildren(rejilla(v, 'rejilla--fila'));
  }

  function avatar(a, clase) {
    return el('span', { class: 'avatar ' + (clase || ''), style: '--tono:' + a.color, 'aria-hidden': 'true' }, a.inicial);
  }
  function tarjetaArtesana(a) {
    const suyas = C.deArtesana(a.id);
    const portada = suyas[0];
    return el('li', {}, el('a', { class: 'artesana', href: 'artesana.html?id=' + a.id },
      portada ? foto(portada, 'artesana__foto') : null,
      el('div', { class: 'artesana__info' },
        avatar(a),
        el('b', {}, a.nombre),
        el('span', {}, `${a.pueblo} · ${a.comunidad}`),
        el('small', {}, `${a.tecnicaT.nombre} · ${suyas.length} ${suyas.length === 1 ? 'pieza' : 'piezas'}`))));
  }

  function inicio() {
    const q = new URLSearchParams(location.search);
    filtro.q = q.get('q') || '';
    filtro.cat = C.CATEGORIAS.some((c) => c.id === q.get('cat')) ? q.get('cat') : '';

    $('#categorias').replaceChildren(...C.CATEGORIAS.map((c) => el('li', {}, el('button', {
      class: 'categoria', type: 'button', onclick: () => { filtro.cat = c.id; filtro.q = ''; explorar(true); },
    }, el('img', { src: 'img/web/t/' + c.img + '.webp', alt: '', loading: 'lazy' }), el('span', {}, c.t), el('small', {}, ((n) => `${n} ${n === 1 ? 'pieza' : 'piezas'}`)(C.buscar('', c.id).length))))));

    const chips = $('#chips');
    chips.replaceChildren(...[{ id: '', t: 'Todas' }].concat(C.CATEGORIAS).map((c) => el('button', {
      type: 'button', 'data-cat': c.id, onclick: () => { filtro.cat = c.id; explorar(false); },
    }, c.t)));
    $('#orden').addEventListener('change', (e) => { filtro.orden = e.target.value; explorar(false); });
    $('#limpiar').addEventListener('click', limpiar);

    $('#lista-artesanas').replaceChildren(...C.artesanas.map(tarjetaArtesana));

    const pueblos = new Set(C.artesanas.map((a) => a.pueblo)).size;
    $('#cifras').replaceChildren(
      el('li', {}, el('b', {}, String(C.artesanas.length)), 'artesanas'),
      el('li', {}, el('b', {}, String(C.piezas.length)), 'piezas'),
      el('li', {}, el('b', {}, String(pueblos)), pueblos === 1 ? 'pueblo amazónico' : 'pueblos amazónicos'));

    const estrella = C.pieza('p1') || C.piezas[0];
    const be = $('#banner-etq');
    be.href = estrella.enlace;
    be.prepend(miniEtiqueta(estrella, 'span'));
    $('#ver-historia').href = estrella.enlace;

    // Un ejemplo de cada diseño, con piezas que lo usan.
    const usadas = new Set();
    const abanico = H.ORDEN_PLANTILLAS.map((k) => C.piezas.find((p) => p.h && p.h.plantilla === k && !usadas.has(p.id))).filter(Boolean);
    abanico.forEach((p) => usadas.add(p.id));
    $('#abanico').replaceChildren(...abanico.map((p) => el('li', {}, miniEtiqueta(p), el('span', { class: 'abanico__t' }, H.PLANTILLAS[p.h.plantilla].t))));

    const escribir = $('#escribir-selia');
    if (C.numero) { escribir.href = 'https://wa.me/' + C.numero + '?text=' + encodeURIComponent(escribir.dataset.texto); escribir.target = '_blank'; escribir.rel = 'noopener'; } else escribir.textContent = 'Ver cómo funciona';
    $('#chat-qr').innerHTML = H.qrSvg(estrella.enlace, '');
    revelar();
    $('#nota-muestra').hidden = false;
    explorar(false);
    seccionesPersonales();
    if (location.hash === '#explorar' || location.hash === '#favoritos') requestAnimationFrame(() => { const d = $(location.hash); if (d && !d.hidden) d.scrollIntoView(); });
  }

  /* --- página de una pieza --------------------------------------------------- */
  function producto() {
    const id = new URLSearchParams(location.search).get('id') || '';
    const p = C.pieza(id);
    const raiz = $('#producto');
    if (!p) {
      document.title = 'Pieza no encontrada · SelIA';
      raiz.replaceChildren(el('div', { class: 'nada nada--pagina' },
        el('h1', {}, 'Esta pieza ya no está publicada.'),
        el('a', { class: 'btn btn--selva', href: 'index.html#explorar' }, 'Ver otras piezas')));
      return;
    }
    vi(p.id);
    document.title = p.nombre + ' · SelIA';
    const a = C.artesana(p.artesanaId);
    const corto = a ? a.corto : String(p.autora).split(' ')[0];
    const datos = [
      ['Hecha por', p.autora],
      p.comunidad && ['Comunidad', p.comunidad],
      p.materiales.length && ['Materiales', p.materiales.join(', ')],
      p.horas && ['Trabajo', `${p.horas} ${p.horas === 1 ? 'hora' : 'horas'} a mano`],
      ['Código', '#' + p.codigo],
    ].filter(Boolean);

    raiz.replaceChildren(
      el('nav', { class: 'migas', 'aria-label': 'Estás en' },
        el('a', { href: 'index.html' }, 'Mercado'), ' / ',
        el('a', { href: 'index.html?cat=' + encodeURIComponent(p.categoria) + '#explorar' }, p.categoria), ' / ',
        el('span', { 'aria-current': 'page' }, p.nombre)),
      el('div', { class: 'ficha' },
        el('div', { class: 'ficha__foto' }, foto(p, '', true), botonFav(p, 'fav--grande'), p.muestra ? el('span', { class: 'sello' }, 'Pieza de muestra') : null),
        el('div', { class: 'ficha__info' },
          el('p', { class: 'ficha__cat' }, p.categoria),
          el('h1', {}, p.nombre),
          el('p', { class: 'ficha__precio' }, p.precio ? C.soles(p.precio) : 'Precio a consultar'),
          el('p', { class: 'ficha__justo' }, p.precio ? `Precio fijado por ${corto}. Es el mismo para todos y viaja en tu pedido.` : `${corto} te dirá el precio por WhatsApp.`),
          a ? el('a', { class: 'quien', href: 'artesana.html?id=' + a.id }, avatar(a), el('span', {}, el('b', {}, a.nombre), el('small', {}, `${a.pueblo} · ${a.comunidad} · ver todas sus piezas`))) : el('p', { class: 'quien quien--simple' }, el('b', {}, p.autora), p.comunidad ? ' · ' + p.comunidad : ''),
          el('div', { class: 'ficha__botones' },
            botonPedir([{ id: p.id, n: 1 }], 'Pedir por WhatsApp'),
            el('button', { class: 'btn btn--linea', type: 'button', svg: IC.bolsa + '<span>Agregar a la bolsa</span>', onclick: () => agregar(p.id) })),
          p.descripcion ? el('p', { class: 'ficha__desc' }, p.descripcion) : null,
          el('dl', { class: 'ficha__datos' }, datos.map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))),
          p.historia ? el('figure', { class: 'ficha__historia' },
            el('blockquote', {}, '“' + p.historia + '”'),
            el('figcaption', {}, el('a', { href: p.enlace, svg: IC.qr + '<span>Ver la historia completa, la misma del QR de la pieza</span>' }))) : null,
          el('ol', { class: 'como' },
            el('li', {}, el('b', {}, 'Pides por WhatsApp'), el('span', {}, 'a SelIA, con el código y el precio de la pieza.')),
            el('li', {}, el('b', {}, `${corto} confirma`), el('span', {}, 'si la tiene lista o cuánto tarda en hacerla.')),
            el('li', {}, el('b', {}, 'Acuerdan pago y envío'), el('span', {}, 'directamente: Yape, Plin, transferencia o en persona.'))))),
    );

    raiz.append(seccionEtiqueta(p));

    const mas = (a ? C.deArtesana(a.id) : []).filter((x) => x.id !== p.id);
    if (mas.length) raiz.append(el('section', { class: 'tira' }, el('div', { class: 'tira__cab' }, el('h2', {}, `Más de ${corto}`), el('a', { href: 'artesana.html?id=' + a.id }, 'Ver su perfil')), rejilla(mas.slice(0, 4), 'rejilla--fila')));
    const parecidas = C.buscar('', p.categoria).filter((x) => x.id !== p.id && x.artesanaId !== p.artesanaId);
    if (parecidas.length) raiz.append(el('section', { class: 'tira' }, el('div', { class: 'tira__cab' }, el('h2', {}, `Más ${p.categoria.toLowerCase()}`), el('a', { href: 'index.html?cat=' + encodeURIComponent(p.categoria) + '#explorar' }, 'Ver todas')), rejilla(parecidas.slice(0, 4), 'rejilla--fila')));
  }

  /** La etiqueta imprimible de la pieza: la misma que va colgada en ella. */
  function seccionEtiqueta(p) {
    const aviso = el('p', { class: 'etiqueta-real__aviso', role: 'status' });
    const fotoEtq = p.muestra ? p.img : p.foto;
    const bajar = el('button', { class: 'btn btn--linea', type: 'button', onclick: async () => {
      bajar.disabled = true; aviso.textContent = 'Preparando la etiqueta…';
      try { await H.descargar(p.h, p.enlace, fotoEtq); aviso.textContent = 'Lista. Imprímela a 6 × 10 cm.'; } catch (e) { aviso.textContent = 'No se pudo crear la etiqueta. Inténtalo otra vez.'; }
      bajar.disabled = false;
    } }, 'Descargar la etiqueta');
    return el('section', { class: 'etiqueta-real' },
      el('div', { class: 'etiqueta-real__img' }, miniEtiqueta(p)),
      el('div', {},
        el('p', { class: 'ficha__cat' }, 'Trazabilidad'),
        el('h2', {}, 'Esta es su etiqueta.'),
        el('p', {}, `Va colgada en la pieza. Escanea el QR con la cámara de tu celular: abre la historia que contó ${String(p.autora).split(' ')[0]}, con su comunidad, el material y las horas de trabajo.`),
        el('div', { class: 'acciones' }, el('a', { class: 'btn btn--selva', href: p.enlace }, 'Abrir la historia'), bajar),
        aviso));
  }

  /* --- perfil de una artesana ------------------------------------------------ */
  function artesana() {
    const a = C.artesana(new URLSearchParams(location.search).get('id') || '');
    const raiz = $('#artesana');
    if (!a) {
      raiz.replaceChildren(el('div', { class: 'nada nada--pagina' }, el('h1', {}, 'No encontramos a esta artesana.'), el('a', { class: 'btn btn--selva', href: 'index.html#artesanas' }, 'Ver todas las artesanas')));
      return;
    }
    document.title = a.nombre + ' · SelIA';
    const suyas = C.deArtesana(a.id);
    const desde = new Date().getFullYear() - a.desde;
    raiz.replaceChildren(
      el('section', { class: 'perfil' },
        suyas[0] ? el('div', { class: 'perfil__fondo' }, el('img', { src: suyas[0].img, alt: '' })) : null,
        el('div', { class: 'perfil__in' },
          avatar(a, 'avatar--grande'),
          el('div', {},
            el('p', { class: 'perfil__pueblo' }, `${a.pueblo} · ${a.comunidad}, ${a.lugar.distrito}`),
            el('h1', {}, a.nombre),
            el('p', { class: 'perfil__hist' }, a.historia),
            el('ul', { class: 'perfil__datos' },
              el('li', {}, el('b', {}, String(suyas.length)), el('span', {}, suyas.length === 1 ? 'pieza' : 'piezas')),
              el('li', {}, el('b', {}, String(desde)), el('span', {}, 'años tejiendo su oficio')),
              el('li', {}, el('b', {}, a.idioma.split(/[ ,]/)[0]), el('span', {}, 'su idioma'))))),
        el('span', { class: 'sello sello--perfil' }, 'Artesana de muestra')),
      el('section', { class: 'oficio' },
        el('div', {}, el('h2', {}, a.tecnicaT.nombre), el('p', {}, a.tecnicaT.nota)),
        el('div', {}, el('h3', {}, 'Cuida el bosque'), el('p', {}, a.tecnicaT.bioeconomia)),
        el('div', {}, el('h3', {}, 'Cómo llegan sus piezas'), el('p', {}, `${a.comunidad}: ${a.lugar.acceso}. Por eso pedir con tiempo ayuda.`))),
      el('section', { class: 'tira' }, el('div', { class: 'tira__cab' }, el('h2', {}, `Piezas de ${a.corto}`)), rejilla(suyas)),
    );
  }

  /* --- arranque -------------------------------------------------------------- */
  C.cargar().then(() => {
    cabecera();
    if (pagina === 'inicio') inicio();
    if (pagina === 'producto') producto();
    if (pagina === 'artesana') artesana();
    document.body.classList.add('cargado');
  });
}());
