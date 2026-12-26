/* SelIA · Historias con QR
 * Cada pieza lleva un QR real que abre su historia en cualquier teléfono.
 * Como el sitio no tiene servidor, la historia viaja DENTRO del enlace:
 *   pieza.html?p=p1          piezas de demostración, que ya están en la página
 *   pieza.html#h=1.<datos>   piezas creadas por una artesana
 * Va después de "#", así el navegador no la envía a ningún servidor.
 * La foto no cabe en un QR: se imprime en la etiqueta y se guarda solo en el
 * teléfono donde se creó.
 */
window.MV = window.MV || {};

(function (MV) {
  'use strict';

  // Un QR que apunte a localhost no abre en el teléfono de nadie.
  const PRODUCCION = 'https://selia-amazonia.vercel.app/';
  const MAX = { nombre: 48, autora: 40, comunidad: 40, historia: 280, materiales: 80 };

  const TIPOS = {
    collar: { t: 'Collar', img: 'collar', extra: 'collar-detalle' },
    aretes: { t: 'Aretes o pulsera', img: 'semillas', extra: 'collar-detalle' },
    tejido: { t: 'Tejido', img: 'telar-v', extra: 'tejido' },
    bolso: { t: 'Bolso', img: 'bolso', extra: 'tejido-hebra' },
    canasta: { t: 'Canasta', img: 'canasta', extra: 'cesta' },
    ceramica: { t: 'Cerámica', img: 'cantaro', extra: 'cuenco' },
    otro: { t: 'Otra pieza', img: 'manos', extra: 'manos-2' },
  };
  const CATEGORIA_A_TIPO = {
    Collares: 'collar', 'Pulseras y aretes': 'aretes', Tejidos: 'tejido', 'Cestería': 'canasta', 'Cerámica': 'ceramica',
  };

  /* Plantillas: el diseño de la historia y de la etiqueta. Viajan dentro del QR.
   * El orden queda impreso en las etiquetas: solo agregar al final. */
  const PLANTILLAS = {
    selva: { t: 'Selva', noche: '11, 31, 16', acento: '#90AD2E', fondo: '#F4F7EC', tinta: '#123F1B', sub: '#2F4D35', qr: '#0B2A12', papel: '#E8EDD6', papel2: '#D6E2C2', linea: '#A9C293' },
    huayruro: { t: 'Huayruro', noche: '38, 11, 8', acento: '#F2735A', fondo: '#FBF3EA', tinta: '#2A0F0A', sub: '#6A2E22', qr: '#1F0A07', papel: '#F6E9DD', papel2: '#EED6C4', linea: '#D9AE97' },
    rio: { t: 'Río', noche: '6, 27, 38', acento: '#6CCFD2', fondo: '#EEF5F4', tinta: '#0B2733', sub: '#24505C', qr: '#06202B', papel: '#E2EEEE', papel2: '#CBE0E1', linea: '#9DC3C6' },
    tierra: { t: 'Tierra', noche: '40, 22, 10', acento: '#E3A04F', fondo: '#F7EEE3', tinta: '#3A2212', sub: '#6B4128', qr: '#2A170B', papel: '#F1E4D4', papel2: '#E6D2BA', linea: '#CFAE88' },
  };
  const ORDEN_PLANTILLAS = ['selva', 'huayruro', 'rio', 'tierra'];
  // Las piezas de la demo estrenan una plantilla según lo que son.
  const PLANTILLA_DE_TIPO = { collar: 'huayruro', aretes: 'huayruro', tejido: 'rio', bolso: 'selva', canasta: 'tierra', ceramica: 'tierra', otro: 'selva' };

  const ruta = (img) => 'img/web/' + img + '.webp';
  // Fotos con encuadre horizontal y vertical, para verlas a pantalla completa sin estirarlas.
  const ESCENAS = { canasta: 1, cantaro: 1, bolso: 1, cuenco: 1, collar: 1, semillas: 1, 'telar-v': 0 };
  function escena(img, atributos) {
    if (!(img in ESCENAS)) return `<img src="${ruta(img)}" ${atributos}>`;
    return `<picture><source media="(max-width: 760px)" srcset="${ruta(ESCENAS[img] ? img + '-alta' : img)}"><img src="${ruta(img + '-ancha')}" ${atributos}></picture>`;
  }

  function base() {
    const l = window.location;
    const local = l.protocol === 'file:' || /^(localhost|127\.|0\.0\.0\.0|192\.168\.|10\.|\[::1\])/.test(l.hostname);
    return local ? PRODUCCION : l.origin + l.pathname.replace(/[^/]*$/, '');
  }

  /* --- codificar ---------------------------------------------------------
   * Cuanto más corto el enlace, más grande cada cuadrito del QR y mejor se
   * escanea impreso. Por eso el texto se comprime con un código de Huffman fijo
   * para castellano y se escribe en 0-9A-Z, que el QR guarda más apretado.
   * ¡No cambiar PESOS!: las etiquetas ya impresas dejarían de abrirse. Si hace
   * falta otra tabla, se agrega como formato "2." y se conserva este.
   */
  const FIN = '\u001f'; // separa los campos
  const RARO = '\u0000'; // anuncia un carácter fuera de la tabla, en 16 bits
  const PESOS = [
    [' ', 1700], ['e', 1080], ['a', 1060], ['o', 780], ['s', 640], ['n', 590], ['r', 580], ['l', 500], ['i', 490],
    ['d', 430], ['t', 380], ['u', 360], ['c', 350], ['m', 290], ['p', 210], ['b', 130], ['g', 100], ['h', 100], ['y', 100],
    ['q', 90], ['v', 90], ['.', 90], [',', 90], [FIN, 90], ['\u00f3', 70], ['j', 60], ['f', 55], ['\u00ed', 50], ['\u00e1', 45], ['z', 40],
    ['\u00e9', 40], ['\u00f1', 30], ['x', 12], ['k', 14], ['w', 12], ['\u00fa', 14], ['\u00fc', 3],
  ].concat(Array.from('ACDEHLMPRSTY', (c) => [c, 14]), Array.from('BFGIJKNOQUVWXZ', (c) => [c, 6]),
    Array.from('0123456789', (c) => [c, 14]), Array.from('\u00c1\u00c9\u00cd\u00d3\u00da\u00d1:;-()!\u00a1?\u00bf"\'/%\n', (c) => [c, 3]), [[RARO, 3]]);

  const ARBOL = (function construir() {
    // Empates por orden de llegada: el árbol sale igual en todos los navegadores.
    let nodos = PESOS.map(([c, p], i) => ({ c, p, i }));
    let n = nodos.length;
    while (nodos.length > 1) {
      nodos.sort((a, b) => a.p - b.p || a.i - b.i);
      const [a, b] = nodos;
      nodos = nodos.slice(2).concat({ p: a.p + b.p, i: n, 0: a, 1: b });
      n += 1;
    }
    return nodos[0];
  }());
  const CODIGOS = {};
  (function recorrer(nodo, bits) {
    if (nodo.c !== undefined) { CODIGOS[nodo.c] = bits; return; }
    recorrer(nodo[0], bits + '0'); recorrer(nodo[1], bits + '1');
  }(ARBOL, ''));

  function control(t) { // detecta enlaces cortados o mal copiados
    let s = 7;
    for (let i = 0; i < t.length; i += 1) s = (s * 31 + t.charCodeAt(i)) % 4093;
    return s;
  }

  function comprimir(texto) {
    let bits = '1' + control(texto).toString(2).padStart(12, '0');
    for (let i = 0; i < texto.length; i += 1) {
      const c = texto[i];
      bits += c !== RARO && CODIGOS[c] !== undefined ? CODIGOS[c] : CODIGOS[RARO] + texto.charCodeAt(i).toString(2).padStart(16, '0');
    }
    return BigInt('0b' + bits).toString(36).toUpperCase();
  }

  function descomprimir(t) {
    let n = BigInt(0);
    const b36 = BigInt(36);
    for (let i = 0; i < t.length; i += 1) n = n * b36 + BigInt(parseInt(t[i], 36));
    const bits = n.toString(2).slice(1);
    let salida = ''; let nodo = ARBOL; let i = 12;
    while (i < bits.length) {
      nodo = nodo[bits[i]]; i += 1;
      if (nodo.c === undefined) continue;
      if (nodo.c === RARO) { salida += String.fromCharCode(parseInt(bits.slice(i, i + 16), 2)); i += 16; } else salida += nodo.c;
      nodo = ARBOL;
    }
    if (nodo !== ARBOL || i !== bits.length || control(salida) !== parseInt(bits.slice(0, 12), 2)) throw new Error('enlace incompleto');
    return salida;
  }

  // Por caracteres completos: cortar un emoji por la mitad rompe la codificación.
  const corta = (t, n) => Array.from(String(t == null ? '' : t).replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim()).slice(0, n).join('').trim();
  const numero = (v, max) => { const n = Number(v); return Number.isFinite(n) && n > 0 && n <= max ? Math.round(n * 100) / 100 : 0; };

  function normalizar(h) {
    return {
      tipo: Object.prototype.hasOwnProperty.call(TIPOS, h.tipo) ? h.tipo : 'otro',
      nombre: corta(h.nombre, MAX.nombre), autora: corta(h.autora, MAX.autora),
      comunidad: corta(h.comunidad, MAX.comunidad), historia: corta(h.historia, MAX.historia),
      materiales: corta(h.materiales, MAX.materiales),
      horas: numero(h.horas, 2000), precio: numero(h.precio, 100000),
      plantilla: Object.prototype.hasOwnProperty.call(PLANTILLAS, h.plantilla) ? h.plantilla : 'selva',
    };
  }

  const CLAVES = Object.keys(TIPOS); // el orden queda impreso en los QR: solo agregar al final

  function codificar(h) {
    const n = normalizar(h);
    // La plantilla va al final y solo si no es la de siempre: los QR de antes no cambian.
    const p = ORDEN_PLANTILLAS.indexOf(n.plantilla);
    const campos = [CLAVES.indexOf(n.tipo), n.nombre, n.autora, n.comunidad, n.historia, n.materiales, n.horas || '', n.precio || '', p > 0 ? p : ''];
    return '1.' + comprimir(campos.join(FIN).replace(/\u001f+$/, ''));
  }

  /** Devuelve la historia, o null si el enlace está roto o incompleto. */
  function decodificar(t) {
    try {
      const m = /^1\.([0-9A-Za-z]{1,2000})$/.exec(t || '');
      if (!m) return null;
      const a = descomprimir(m[1]).split(FIN);
      const h = normalizar({ tipo: CLAVES[a[0]], nombre: a[1], autora: a[2], comunidad: a[3], historia: a[4], materiales: a[5], horas: a[6], precio: a[7], plantilla: ORDEN_PLANTILLAS[a[8]] });
      return h.nombre && h.autora ? h : null;
    } catch (e) { return null; }
  }

  const enlaceHistoria = (h) => base() + 'pieza.html#h=' + codificar(h);
  /** Pieza creada por WhatsApp: el código trae la foto del servidor y, si algún
   * día el servidor no responde, la historia sigue completa en el propio QR. */
  const enlaceGuardada = (id, h) => base() + 'pieza.html?w=' + id + '#h=' + codificar(h);

  /** Historia de un producto del catálogo (semilla o publicado en la demo). */
  function deProducto(p, a) {
    return {
      tipo: p.tipo || CATEGORIA_A_TIPO[p.categoria] || 'otro',
      nombre: p.nombre, autora: a.nombre, comunidad: a.comunidad, historia: p.historia,
      materiales: (p.materiales || []).join(', '), horas: p.horas, precio: p.precio,
      plantilla: p.plantilla || PLANTILLA_DE_TIPO[p.tipo || CATEGORIA_A_TIPO[p.categoria]] || 'selva',
    };
  }
  function enlaceProducto(p, a) {
    return /^p\d+$/.test(p.id) ? base() + 'pieza.html?p=' + p.id : enlaceHistoria(deProducto(p, a));
  }

  /* --- QR ------------------------------------------------------------------ */
  function matriz(texto) {
    // Más corrección mientras el dibujo siga siendo cómodo de escanear.
    let q = null;
    const partes = /^(.*#h=1\.)([0-9A-Z]+)$/.exec(texto) || [null, texto, ''];
    ['M', 'L'].some((nivel) => {
      q = window.qrcode(0, nivel);
      q.addData(partes[1], 'Byte');
      if (partes[2]) q.addData(partes[2], 'Alphanumeric');
      q.make();
      return q.getModuleCount() <= 65;
    });
    const n = q.getModuleCount();
    return Array.from({ length: n }, (_, y) => Array.from({ length: n }, (__, x) => q.isDark(y, x)));
  }

  function qrSvg(texto, etiqueta) {
    const m = matriz(texto);
    const n = m.length + 8; // margen blanco de 4 módulos, lo exige el estándar
    let d = '';
    m.forEach((fila, y) => {
      for (let x = 0; x < fila.length; x += 1) {
        if (!fila[x]) continue;
        let w = 1;
        while (fila[x + w]) w += 1;
        d += `M${x + 4} ${y + 4}h${w}v1h-${w}z`;
        x += w;
      }
    });
    const et = String(etiqueta || 'Código QR con la historia de la pieza').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    return `<svg class="qr-real" viewBox="0 0 ${n} ${n}" role="img" aria-label="${et}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#0B2A12"/></svg>`;
  }

  /* --- etiqueta para imprimir ---------------------------------------------- */
  function cargar(src) {
    return new Promise((ok, mal) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => mal(new Error('No se pudo abrir ' + String(src).slice(0, 60)));
      i.src = src;
    });
  }

  function cubrir(c, img, x, y, w, h) {
    const e = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const sw = w / e; const sh = h / e;
    c.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
  }

  function lineas(c, texto, ancho, max) {
    const salida = []; let l = '';
    texto.split(/\s+/).forEach((p) => {
      let palabra = p;
      while (c.measureText(palabra).width > ancho) { // una palabra más ancha que la etiqueta
        let k = palabra.length;
        while (k > 1 && c.measureText(palabra.slice(0, k)).width > ancho) k -= 1;
        if (l) { salida.push(l); l = ''; }
        salida.push(palabra.slice(0, k)); palabra = palabra.slice(k);
      }
      const prueba = l ? l + ' ' + palabra : palabra;
      if (c.measureText(prueba).width > ancho) { salida.push(l); l = palabra; } else l = prueba;
    });
    if (l) salida.push(l);
    if (salida.length > max) { salida.length = max; salida[max - 1] = salida[max - 1].replace(/.$/, '…'); }
    return salida;
  }

  /** Franja bajo la foto, con el motivo de cada plantilla. */
  function adorno(c, plantilla, y, W, P) {
    const alto = 44;
    c.save();
    c.fillStyle = P.tinta; c.fillRect(0, y, W, alto);
    if (plantilla === 'huayruro') { // semillas rojas y negras
      for (let x = 30, i = 0; x < W; x += 60, i += 1) {
        c.beginPath(); c.ellipse(x, y + alto / 2, 17, 13, 0, 0, 7); c.fillStyle = i % 2 ? '#141010' : '#C62B1E'; c.fill();
        if (!(i % 2)) { c.beginPath(); c.arc(x - 9, y + alto / 2, 5, 0, 7); c.fillStyle = '#141010'; c.fill(); }
      }
    } else if (plantilla === 'rio') { // dos ondas
      c.strokeStyle = P.acento; c.lineWidth = 6;
      [14, 30].forEach((dy) => { c.beginPath(); for (let x = 0; x <= W; x += 8) c.lineTo(x, y + dy + Math.sin(x / 34 + dy) * 5); c.stroke(); });
    } else if (plantilla === 'tierra') { // dientes de la cerámica
      c.fillStyle = P.acento;
      for (let x = 0; x < W; x += 56) { c.beginPath(); c.moveTo(x, y + alto - 6); c.lineTo(x + 28, y + 8); c.lineTo(x + 56, y + alto - 6); c.closePath(); c.fill(); }
    } else { // rombos del tejido
      for (let x = 0, i = 0; x < W + 40; x += 48, i += 1) {
        c.beginPath(); c.moveTo(x, y + 6); c.lineTo(x + 18, y + alto / 2); c.lineTo(x, y + alto - 6); c.lineTo(x - 18, y + alto / 2); c.closePath();
        c.fillStyle = i % 2 ? P.fondo : P.acento; c.fill();
      }
    }
    c.restore();
  }

  /** Etiqueta de 60 × 100 mm a 508 ppp. Devuelve un canvas. */
  async function etiqueta(h, enlace, foto) {
    const W = 1200, H = 2000;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const c = cv.getContext('2d');
    if (document.fonts && document.fonts.load) {
      try { await Promise.all([document.fonts.load('700 90px "Bricolage Grotesque"'), document.fonts.load('500 44px Inter')]); } catch (e) { /* usa la de respaldo */ }
    }
    const [img, logo] = await Promise.all([
      cargar(foto || ruta(TIPOS[h.tipo].img)), cargar('img/Logo_vector.svg').catch(() => null),
    ]);
    const P = PLANTILLAS[h.plantilla] || PLANTILLAS.selva;
    c.fillStyle = P.fondo; c.fillRect(0, 0, W, H);
    cubrir(c, img, 0, 0, W, 640);
    adorno(c, h.plantilla, 640, W, P);
    // ojal por donde pasa el hilo
    c.beginPath(); c.arc(W / 2, 92, 46, 0, 7); c.fillStyle = P.fondo; c.fill();
    c.beginPath(); c.arc(W / 2, 92, 24, 0, 7); c.fillStyle = P.tinta; c.fill();

    c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = P.tinta;
    c.font = '700 84px "Bricolage Grotesque", "Segoe UI", sans-serif';
    let y = 776;
    lineas(c, h.nombre, W - 130, 2).forEach((l) => { c.fillText(l, W / 2, y); y += 88; });
    c.font = '500 44px Inter, "Segoe UI", sans-serif'; c.fillStyle = P.sub;
    lineas(c, 'De las manos de ' + h.autora + (h.comunidad ? ' · ' + h.comunidad : ''), W - 150, 2).forEach((l) => { c.fillText(l, W / 2, y); y += 56; });

    const m = matriz(enlace);
    const n = m.length + 8;
    const mod = Math.floor(860 / n);
    const lado = mod * n;
    const ox = Math.round((W - lado) / 2);
    const oy = Math.round(Math.max(y - 20, (y - 30 + H - 110 - lado) / 2));
    c.fillStyle = '#fff'; c.fillRect(ox, oy, lado, lado);
    c.fillStyle = P.qr;
    m.forEach((f, j) => f.forEach((v, i) => { if (v) c.fillRect(ox + (i + 4) * mod, oy + (j + 4) * mod, mod, mod); }));

    c.fillStyle = P.tinta; c.font = '600 42px Inter, "Segoe UI", sans-serif';
    c.textAlign = 'left';
    const pie = 'Escanea y conoce su historia';
    const an = c.measureText(pie).width + (logo ? 76 : 0);
    let px = (W - an) / 2;
    if (logo) { c.drawImage(logo, px, H - 92, 56, 59); px += 76; }
    c.fillText(pie, px, H - 48);
    return cv;
  }

  const archivo = (nombre) => 'etiqueta-' + (nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'pieza') + '.png';

  function aBlob(cv) {
    return new Promise((ok, mal) => {
      try { cv.toBlob((b) => (b ? ok(b) : mal(new Error('No se pudo crear la imagen'))), 'image/png'); } catch (e) { mal(e); }
    });
  }

  async function descargar(h, enlace, foto) {
    const url = URL.createObjectURL(await aBlob(await etiqueta(h, enlace, foto)));
    const a = document.createElement('a');
    a.href = url; a.download = archivo(h.nombre);
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  /** Imprime una o varias etiquetas: [{ h, enlace, foto }]. */
  async function imprimir(lista) {
    const urls = [];
    for (const x of lista) urls.push(URL.createObjectURL(await aBlob(await etiqueta(x.h, x.enlace, x.foto))));
    const previo = document.getElementById('marco-impresion');
    if (previo) previo.remove();
    const f = document.createElement('iframe');
    f.id = 'marco-impresion'; f.title = 'Etiquetas para imprimir'; f.setAttribute('aria-hidden', 'true');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none';
    document.body.appendChild(f);
    const d = f.contentDocument;
    d.open();
    d.write(`<!doctype html><title>Etiquetas SelIA</title><style>@page{margin:10mm}body{margin:0;display:flex;flex-wrap:wrap;gap:4mm}img{width:60mm;height:100mm;outline:.2mm dashed #999;break-inside:avoid}</style>${urls.map((u) => `<img src="${u}" alt="">`).join('')}`);
    d.close();
    await Promise.all(Array.from(d.images).map((i) => (i.complete ? null : new Promise((r) => { i.onload = r; i.onerror = r; }))));
    f.contentWindow.focus();
    f.contentWindow.print();
    setTimeout(() => urls.forEach((u) => URL.revokeObjectURL(u)), 60000);
  }

  /** Reduce una foto del teléfono para que quepa en el almacenamiento local. */
  async function reducirFoto(archivoFoto, lado) {
    const url = URL.createObjectURL(archivoFoto);
    try {
      const i = await cargar(url);
      const e = Math.min(1, (lado || 900) / Math.max(i.naturalWidth, i.naturalHeight));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(i.naturalWidth * e)); cv.height = Math.max(1, Math.round(i.naturalHeight * e));
      cv.getContext('2d').drawImage(i, 0, 0, cv.width, cv.height);
      return cv.toDataURL('image/jpeg', .8);
    } finally { URL.revokeObjectURL(url); }
  }

  function enlaceWhatsApp(h, enlace) {
    return 'https://wa.me/?text=' + encodeURIComponent(`${h.nombre}, de las manos de ${h.autora}. Conoce su historia: ${enlace}`);
  }

  /* --- historias guardadas en este teléfono -------------------------------- */
  const CLAVE = 'senia.historias.v1';
  function misHistorias() {
    try { const l = JSON.parse(localStorage.getItem(CLAVE) || '[]'); return Array.isArray(l) ? l.filter((x) => x && x.id && x.h) : []; } catch (e) { return []; }
  }
  /** true si se guardó. Si no hay espacio, intenta sin la foto. */
  function guardarHistoria(reg) {
    const resto = misHistorias().filter((x) => x.id !== reg.id);
    for (const r of [reg, Object.assign({}, reg, { foto: null })]) {
      try { localStorage.setItem(CLAVE, JSON.stringify([r].concat(resto).slice(0, 30))); return true; } catch (e) { /* sin espacio */ }
    }
    return false;
  }
  function borrarHistoria(id) {
    try { localStorage.setItem(CLAVE, JSON.stringify(misHistorias().filter((x) => x.id !== id))); } catch (e) { /* modo privado */ }
  }

  MV.historia = {
    TIPOS, MAX, PLANTILLAS, ORDEN_PLANTILLAS, ruta, escena, base, normalizar, codificar, decodificar, enlaceHistoria, enlaceGuardada, enlaceProducto, deProducto,
    matriz, qrSvg, etiqueta, descargar, imprimir, reducirFoto, enlaceWhatsApp,
    misHistorias, guardarHistoria, borrarHistoria,
  };
}(window.MV));
